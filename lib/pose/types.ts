import type { Point } from "../types";

export interface Landmark extends Point {
  /** MediaPipe visibility, 0..1. */
  v: number;
}

export interface PoseFrame {
  /** Index into VideoInfo.timestamps. */
  frame: number;
  /** Real (not playback) time in seconds. */
  t: number;
  /** 33 landmarks in source pixels, or null when nobody was found. */
  landmarks: Landmark[] | null;
}

export const MIN_VISIBILITY = 0.5;

export const LM = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftPinky: 17,
  rightPinky: 18,
  leftIndex: 19,
  rightIndex: 20,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

/** The landmark, or null when it is not visible enough to use. */
export function seen(frame: PoseFrame | undefined, index: number): Landmark | null {
  const p = frame?.landmarks?.[index];
  return p && p.v >= MIN_VISIBILITY ? p : null;
}

export function mid(a: Point | null, b: Point | null): Point | null {
  return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Landmark indices for the bowling side, non-bowling side and feet. */
export function sides(arm: "left" | "right") {
  const right = arm === "right";
  return {
    wrist: right ? LM.rightWrist : LM.leftWrist,
    shoulder: right ? LM.rightShoulder : LM.leftShoulder,
    index: right ? LM.rightIndex : LM.leftIndex,
    pinky: right ? LM.rightPinky : LM.leftPinky,
    offWrist: right ? LM.leftWrist : LM.rightWrist,
    offShoulder: right ? LM.leftShoulder : LM.rightShoulder,
    frontHip: right ? LM.leftHip : LM.rightHip,
    frontKnee: right ? LM.leftKnee : LM.rightKnee,
    frontAnkle: right ? LM.leftAnkle : LM.rightAnkle,
    backAnkle: right ? LM.rightAnkle : LM.leftAnkle,
  };
}

/** Where the ball is held: between the knuckles, or the wrist if the hand is not seen. */
export function handPoint(frame: PoseFrame | undefined, arm: "left" | "right"): Point | null {
  const s = sides(arm);
  return mid(seen(frame, s.index), seen(frame, s.pinky)) ?? seen(frame, s.wrist);
}

export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** Standing height in pixels, summed from body segments so that bending does not shrink it. */
export function bodyHeightPx(frames: PoseFrame[]): number | null {
  const heights: number[] = [];
  for (const f of frames) {
    const shoulders = mid(seen(f, LM.leftShoulder), seen(f, LM.rightShoulder));
    const hips = mid(seen(f, LM.leftHip), seen(f, LM.rightHip));
    const nose = seen(f, LM.nose);
    if (!shoulders || !hips) continue;
    const legs = [
      [LM.leftHip, LM.leftKnee, LM.leftAnkle],
      [LM.rightHip, LM.rightKnee, LM.rightAnkle],
    ].flatMap(([h, k, a]) => {
      const hip = seen(f, h), knee = seen(f, k), ankle = seen(f, a);
      return hip && knee && ankle ? [distance(hip, knee) + distance(knee, ankle)] : [];
    });
    if (!legs.length) continue;
    const torso = distance(shoulders, hips);
    const head = nose ? distance(nose, shoulders) * 1.6 : torso * 0.55;
    // Ankle to ground adds about 4%.
    heights.push((Math.max(...legs) + torso + head) * 1.04);
  }
  return percentile(heights, 0.85);
}
