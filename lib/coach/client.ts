import type { CoachInput, CoachReport } from "./schema";
import { coachReportSchema } from "./schema";
import type { Still } from "./frames";

const MESSAGES: Record<string, string> = {
  disabled: "The AI coach is switched off.",
  "limit-ip": "You have used today's AI reports. Try again tomorrow.",
  "limit-site": "The site has used all of today's AI reports. Try again tomorrow.",
  "too-large": "The pictures were too large to send.",
  timeout: "The AI coach took too long to answer.",
};

export async function requestCoach(input: CoachInput, stills: Still[]): Promise<CoachReport> {
  const form = new FormData();
  form.set("metrics", JSON.stringify(input));
  for (const still of stills) form.set(still.field, new File([still.blob], `${still.field}.jpg`, { type: "image/jpeg" }));
  let response: Response;
  try {
    response = await fetch("/api/coach", { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error("The AI coach could not be reached.");
  }
  const body = (await response.json().catch(() => null)) as { report?: unknown; error?: string } | null;
  const report = coachReportSchema.safeParse(body?.report);
  if (!response.ok || !report.success) throw new Error(MESSAGES[body?.error ?? ""] ?? "The AI coach could not produce a report.");
  return report.data;
}
