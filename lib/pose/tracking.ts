/** Following one chosen person through frames that may contain several. */
import type { Point } from "../types";
import { type Landmark, MIN_VISIBILITY } from "./types";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function boundingBox(landmarks: Landmark[]): Box | null {
  const pts = landmarks.filter((p) => p.v >= MIN_VISIBILITY);
  if (pts.length < 6) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function centre(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Grow a box for cropping (room for a raised arm and movement) and keep it inside the image. */
export function expandBox(box: Box, imageWidth: number, imageHeight: number): Box {
  const side = Math.max(box.height * 1.7, box.width * 1.7, 64);
  const c = centre(box);
  const width = Math.min(side, imageWidth), height = Math.min(side, imageHeight);
  const x = Math.max(0, Math.min(imageWidth - width, c.x - width / 2));
  const y = Math.max(0, Math.min(imageHeight - height, c.y - height / 2));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

/** The candidate closest to the previous box, if it is close enough to be the same person. */
export function matchPerson(candidates: Landmark[][], previous: Box): number | null {
  const target = centre(previous);
  let best: number | null = null;
  let score = Infinity;
  candidates.forEach((landmarks, i) => {
    const box = boundingBox(landmarks);
    if (!box) return;
    const c = centre(box);
    const moved = Math.hypot(c.x - target.x, c.y - target.y) / Math.max(1, previous.height);
    const resized = Math.abs(Math.log(box.height / Math.max(1, previous.height)));
    const value = moved + resized;
    if (moved < 1.2 && resized < 0.7 && value < score) {
      score = value;
      best = i;
    }
  });
  return best;
}

/**
 * Link per-sample detections into one track, starting from the person chosen on sample
 * `seed` and walking outwards in both directions. Gaps keep the last known box.
 */
export function linkTrack(samples: Landmark[][][], seed: number, seedPerson: number): (number | null)[] {
  const chosen: (number | null)[] = samples.map(() => null);
  const seedBox = boundingBox(samples[seed]?.[seedPerson] ?? []);
  if (!seedBox) return chosen;
  chosen[seed] = seedPerson;
  for (const step of [1, -1]) {
    let previous = seedBox;
    for (let i = seed + step; i >= 0 && i < samples.length; i += step) {
      const match = matchPerson(samples[i], previous);
      if (match === null) continue;
      chosen[i] = match;
      previous = boundingBox(samples[i][match])!;
    }
  }
  return chosen;
}
