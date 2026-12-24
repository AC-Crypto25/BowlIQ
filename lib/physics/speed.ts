import { PITCH, SPEED } from "../config";

export const MPH_PER_MS = 2.236936;

export function defaultDistance(pitchLengthM: number): number {
  return pitchLengthM - PITCH.distanceOffsetM;
}

export interface SpeedInput {
  distanceM: number;
  /** Real elapsed time between release and arrival. */
  elapsedS: number;
  /** Number of frame intervals between release and arrival (F2 - F1). */
  frames: number;
  distanceErrorM: number;
}

export interface SpeedResult {
  ms: number;
  kmh: number;
  mph: number;
  lowKmh: number;
  highKmh: number;
  frameTimeS: number;
  /** False when outside the plausible range: ask the user to check the frames. */
  plausible: boolean;
}

export type SpeedOutcome = { ok: true; result: SpeedResult } | { ok: false; reason: string };

/** Average speed with a range that allows one frame of timing error and a distance error. */
export function calculateSpeed({ distanceM, elapsedS, frames, distanceErrorM }: SpeedInput): SpeedOutcome {
  if (!Number.isFinite(frames) || frames < SPEED.minFrames) {
    return { ok: false, reason: `The two frames must be at least ${SPEED.minFrames} frames apart.` };
  }
  if (!(elapsedS > 0) || !(distanceM > distanceErrorM)) {
    return { ok: false, reason: "The time or distance is not valid." };
  }
  const frameTimeS = elapsedS / frames;
  const ms = distanceM / elapsedS;
  const kmh = ms * 3.6;
  return {
    ok: true,
    result: {
      ms,
      kmh,
      mph: ms * MPH_PER_MS,
      lowKmh: ((distanceM - distanceErrorM) / (elapsedS + frameTimeS)) * 3.6,
      highKmh: ((distanceM + distanceErrorM) / (elapsedS - frameTimeS)) * 3.6,
      frameTimeS,
      plausible: kmh >= SPEED.plausibleMinKmh && kmh <= SPEED.plausibleMaxKmh,
    },
  };
}
