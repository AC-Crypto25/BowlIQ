/**
 * POST /api/coach. Checks run in a fixed order: feature flag, origin, size, schema,
 * limits, then the model. Request bodies and images are never logged.
 */
import { z } from "zod";
import { COACH_LIMITS } from "../config";
import { type CoachConfig } from "./config";
import type { Limiter } from "./limits";
import { SYSTEM_PROMPT, userPrompt } from "./prompt";
import { coachInputSchema, type CoachReport, coachReportSchema, FRAME_FIELDS, type FrameField } from "./schema";

export interface ModelRequest {
  system: string;
  text: string;
  images: { mimeType: "image/jpeg"; data: string }[];
  schema: unknown;
  signal: AbortSignal;
}

export interface HandlerDeps {
  config: CoachConfig | null;
  limiter: Limiter;
  /** Returns the model's raw text. */
  generate: (request: ModelRequest, config: CoachConfig) => Promise<string>;
  timeoutMs?: number;
}

export type CoachErrorCode =
  | "disabled"
  | "origin"
  | "too-large"
  | "bad-request"
  | "limit-ip"
  | "limit-site"
  | "timeout"
  | "bad-output"
  | "unavailable";

function fail(code: CoachErrorCode, status: number): Response {
  return Response.json({ error: code }, { status, headers: { "cache-control": "no-store" } });
}

/** Read at most `max` bytes, so a lying Content-Length cannot fill memory. */
async function readCapped(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return !!origin && new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function parse(body: Uint8Array<ArrayBuffer>, contentType: string) {
  if (!contentType.startsWith("multipart/form-data")) return null;
  try {
    const form = await new Response(body, { headers: { "content-type": contentType } }).formData();
    const keys = [...form.keys()];
    if (keys.some((k) => k !== "metrics" && !(FRAME_FIELDS as readonly string[]).includes(k))) return null;
    if (new Set(keys).size !== keys.length) return null;
    const raw = form.get("metrics");
    if (typeof raw !== "string") return null;
    const input = coachInputSchema.safeParse(JSON.parse(raw));
    if (!input.success) return null;
    const frames: { field: FrameField; data: string }[] = [];
    for (const field of FRAME_FIELDS) {
      const file = form.get(field);
      if (file === null) continue;
      if (typeof file === "string" || file.type !== "image/jpeg" || file.size > COACH_LIMITS.maxFrameBytes) return null;
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
      frames.push({ field, data: bytes.toString("base64") });
    }
    if (frames.length > COACH_LIMITS.maxFrames) return null;
    return { input: input.data, frames };
  } catch {
    return null;
  }
}

/** Gemini accepts only part of JSON Schema. Zod still enforces the dropped limits on the reply. */
export function modelSchema(): unknown {
  return JSON.parse(
    JSON.stringify(z.toJSONSchema(coachReportSchema), (key, value) =>
      key === "$schema" || key === "minLength" || key === "maxLength" ? undefined : value,
    ),
  );
}

export function parseReport(text: string): CoachReport | null {
  try {
    const parsed = coachReportSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function handleCoach(request: Request, deps: HandlerDeps): Promise<Response> {
  const { config } = deps;
  if (!config) return fail("disabled", 404);
  if (!sameOrigin(request)) return fail("origin", 403);
  const body = await readCapped(request, COACH_LIMITS.maxRequestBytes);
  if (!body) return fail("too-large", 413);
  const parsed = await parse(body, request.headers.get("content-type") ?? "");
  if (!parsed) return fail("bad-request", 400);

  const ip =
    request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  try {
    const verdict = await deps.limiter.take(ip);
    if (verdict !== "ok") return fail(verdict === "ip" ? "limit-ip" : "limit-site", 429);
  } catch {
    return fail("unavailable", 503);
  }

  // One 25 s budget covers the first try and the single retry.
  const signal = AbortSignal.timeout(deps.timeoutMs ?? COACH_LIMITS.timeoutMs);
  const timedOut = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("timeout"))));
  timedOut.catch(() => {});
  const modelRequest: ModelRequest = {
    system: SYSTEM_PROMPT,
    text: userPrompt(parsed.input, parsed.frames.map((f) => f.field)),
    images: parsed.frames.map((f) => ({ mimeType: "image/jpeg" as const, data: f.data })),
    schema: modelSchema(),
    signal,
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    let text: string;
    try {
      text = await Promise.race([deps.generate(modelRequest, config), timedOut]);
    } catch (error) {
      if (signal.aborted) return fail("timeout", 504);
      // The message can name the model or quota, never the request.
      console.error("coach: model call failed", error instanceof Error ? error.name : "unknown");
      return fail("unavailable", 502);
    }
    const report = parseReport(text);
    if (report) return Response.json({ report }, { headers: { "cache-control": "no-store" } });
  }
  return fail("bad-output", 502);
}
