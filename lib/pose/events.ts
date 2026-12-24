/** Back-foot contact, front-foot contact and release, found from the dense pose frames. */
import type { Arm, Point } from "../types";
import { distance, LM, mid, type PoseFrame, seen, sides } from "./types";

export interface DeliveryEvents {
  /** Positions within the dense PoseFrame array, or null when not found. */
  bfc: number | null;
  ffc: number | null;
  release: number | null;
  /** Every foot contact up to back-foot contact, for run-up rhythm. */
  contacts: number[];
}

const PLANTED_SPEED = 0.9; // body heights per second
const MIN_CONTACT_S = 0.035;

function speedAt(frames: PoseFrame[], i: number, landmark: number, unit: number): number | null {
  const a = seen(frames[Math.max(0, i - 1)], landmark);
  const b = seen(frames[Math.min(frames.length - 1, i + 1)], landmark);
  const dt = frames[Math.min(frames.length - 1, i + 1)].t - frames[Math.max(0, i - 1)].t;
  return a && b && dt > 0 ? distance(a, b) / unit / dt : null;
}

/** How high the bowling wrist is above its shoulder, in torso lengths. */
export function wristHeight(frame: PoseFrame, arm: Arm): number | null {
  const s = sides(arm);
  const wrist = seen(frame, s.wrist);
  const shoulder = seen(frame, s.shoulder);
  const shoulders = mid(seen(frame, LM.leftShoulder), seen(frame, LM.rightShoulder));
  const hips = mid(seen(frame, LM.leftHip), seen(frame, LM.rightHip));
  if (!wrist || !shoulder || !shoulders || !hips) return null;
  return (shoulder.y - wrist.y) / Math.max(1, distance(shoulders, hips));
}

/** Release estimated from the pose alone: the wrist high above the shoulder and moving fast. */
export function findRelease(frames: PoseFrame[], arm: Arm, unit: number): number | null {
  const wrist = sides(arm).wrist;
  let best: number | null = null;
  let bestScore = -Infinity;
  frames.forEach((f, i) => {
    const h = wristHeight(f, arm);
    if (h === null || h < 0.3) return;
    const score = h + 0.25 * Math.min(8, speedAt(frames, i, wrist, unit) ?? 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Positions at which an ankle becomes planted. */
export function footContacts(frames: PoseFrame[], ankle: number, unit: number): number[] {
  const planted = frames.map((f, i) => {
    const p: Point | null = seen(f, ankle);
    const hips = mid(seen(f, LM.leftHip), seen(f, LM.rightHip));
    const speed = speedAt(frames, i, ankle, unit);
    // The leg must reach well below the hips, which rules out a slow foot held up in the air.
    return !!p && !!hips && speed !== null && speed < PLANTED_SPEED && p.y - hips.y > 0.3 * unit;
  });
  const starts: number[] = [];
  for (let i = 0; i < planted.length; i++) {
    if (!planted[i] || planted[i - 1]) continue;
    let end = i;
    while (planted[end + 1]) end++;
    if (frames[end].t - frames[i].t >= MIN_CONTACT_S) starts.push(i);
  }
  return starts;
}

/** `known` fixes the release position, for example to the frame the user chose. */
export function findEvents(frames: PoseFrame[], arm: Arm, unit: number, known?: number | null): DeliveryEvents {
  const release = known ?? findRelease(frames, arm, unit);
  if (release === null) return { bfc: null, ffc: null, release: null, contacts: [] };
  const s = sides(arm);
  const tRel = frames[release].t;
  const front = footContacts(frames, s.frontAnkle, unit);
  const back = footContacts(frames, s.backAnkle, unit);
  const ffc =
    front.filter((i) => frames[i].t <= tRel + 0.02 && frames[i].t >= tRel - 0.5).at(-1) ?? null;
  const limit = ffc === null ? tRel : frames[ffc].t - 0.02;
  const bfc = back.filter((i) => frames[i].t <= limit && frames[i].t >= limit - 0.7).at(-1) ?? null;
  const contacts =
    bfc === null
      ? []
      : [...front, ...back]
          .filter((i) => i <= bfc)
          .sort((a, b) => a - b)
          // Both feet settling at almost the same moment counts once.
          .filter((i, k, all) => k === 0 || frames[i].t - frames[all[k - 1]].t > 0.08);
  return { bfc, ffc, release, contacts };
}
