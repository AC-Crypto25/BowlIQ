/** Shapes crossing the /api/coach boundary. The input has numbers, enums and nulls only. */
import { z } from "zod";
import { METRIC_KEYS, REASONS, UNITS } from "../pose/metrics";

const confidence = z.enum(["low", "medium", "high"]);
const line = z.string().trim().min(1).max(600);

export const coachReportSchema = z.strictObject({
  summary: z.string().trim().min(1).max(900),
  strengths: z.array(z.strictObject({ title: line, evidence: line })).max(2),
  priorities: z
    .array(
      z.strictObject({
        title: line,
        evidence: line,
        whyItMatters: line,
        cue: line,
        drill: line,
        confidence,
      }),
    )
    .max(3),
  cannotTell: z.array(line).max(20),
});
export type CoachReport = z.infer<typeof coachReportSchema>;

const finite = z.number().finite();
const metric = z.strictObject({
  value: finite.nullable(),
  unit: z.enum(UNITS),
  reason: z.enum(REASONS).nullable(),
});

export const coachInputSchema = z.strictObject({
  style: z.enum(["pace", "spin"]),
  arm: z.enum(["left", "right"]),
  view: z.enum(["side", "behind"]),
  speed: z
    .strictObject({ kmh: finite, lowKmh: finite, highKmh: finite, confidence })
    .nullable(),
  length: z.strictObject({ metres: finite, zone: z.enum(["yorker", "full", "good", "short"]) }).nullable(),
  turnCm: finite.nullable(),
  metrics: z.strictObject(
    Object.fromEntries(METRIC_KEYS.map((key) => [key, metric])) as Record<(typeof METRIC_KEYS)[number], typeof metric>,
  ),
});
export type CoachInput = z.infer<typeof coachInputSchema>;

export const FRAME_FIELDS = ["bfc", "ffc", "release", "followThrough"] as const;
export type FrameField = (typeof FRAME_FIELDS)[number];
