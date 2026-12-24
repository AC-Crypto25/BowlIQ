import { LENGTH_ZONES, PITCH, type LengthZone } from "../config";
import type { Style } from "../types";

export const ZONE_LABELS: Record<LengthZone, string> = {
  yorker: "Yorker",
  full: "Full",
  good: "Good length",
  short: "Short",
};

export function lengthZone(lengthM: number, style: Style, pitchLengthM: number): LengthZone {
  const scale = pitchLengthM < PITCH.defaultLengthM ? pitchLengthM / PITCH.defaultLengthM : 1;
  const t = LENGTH_ZONES[style];
  if (lengthM < t.yorker * scale) return "yorker";
  if (lengthM < t.full * scale) return "full";
  if (lengthM <= t.good * scale) return "good";
  return "short";
}

/** Distance of the bounce from the batter's stumps, or null if it is not on the pitch. */
export function bounceLength(
  bounceS: number,
  style: Style,
  pitchLengthM: number,
): { lengthM: number; zone: LengthZone } | null {
  const lengthM = pitchLengthM - bounceS;
  if (!Number.isFinite(lengthM) || lengthM < -0.5 || lengthM > pitchLengthM) return null;
  const clamped = Math.round(Math.max(0, lengthM) * 10) / 10;
  return { lengthM: clamped, zone: lengthZone(clamped, style, pitchLengthM) };
}
