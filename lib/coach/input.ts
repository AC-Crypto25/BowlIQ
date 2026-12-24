import type { Metrics } from "../pose/metrics";
import { METRIC_KEYS } from "../pose/metrics";
import type { LengthZone } from "../config";
import type { Confidence, Setup } from "../types";
import type { CoachInput } from "./schema";

export function buildCoachInput(args: {
  setup: Setup;
  speed: { kmh: number; lowKmh: number; highKmh: number; confidence: Confidence } | null;
  length: { lengthM: number; zone: LengthZone } | null;
  turnCm: number | null;
  metrics: Metrics;
}): CoachInput {
  const one = (n: number) => Math.round(n * 10) / 10;
  const { setup, speed, length, turnCm, metrics } = args;
  return {
    style: setup.style,
    arm: setup.arm,
    view: setup.view,
    speed: speed && {
      kmh: one(speed.kmh),
      lowKmh: one(speed.lowKmh),
      highKmh: one(speed.highKmh),
      confidence: speed.confidence,
    },
    length: length && { metres: length.lengthM, zone: length.zone },
    turnCm,
    metrics: Object.fromEntries(
      METRIC_KEYS.map((key) => [
        key,
        { value: metrics[key].value, unit: metrics[key].unit, reason: metrics[key].reason ?? null },
      ]),
    ) as CoachInput["metrics"],
  };
}
