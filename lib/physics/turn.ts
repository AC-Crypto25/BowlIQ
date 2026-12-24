/** Rough spin turn from a behind-the-bowler view, worked out in plan view. */
import { PITCH } from "../config";
import type { Point } from "../types";
import { type BehindCalibration, toGround } from "./pitch";

export interface TurnResult {
  /** Signed, rounded to 5 cm. Positive is to the bowler's right. */
  cm: number;
  direction: "left" | "right" | "none";
}

/** The point on a crease line directly below (or above) an airborne ball in the image. */
function dropToCrease(ball: Point, left: Point, right: Point): Point {
  const t = (ball.x - left.x) / (right.x - left.x);
  return { x: ball.x, y: left.y + t * (right.y - left.y) };
}

export function estimateTurn(
  cal: BehindCalibration,
  release: Point,
  bounce: Point,
  arrival: Point,
): TurnResult | null {
  const sRelease = PITCH.poppingCreaseM;
  const sArrival = cal.pitchLengthM - PITCH.poppingCreaseM;
  const wRelease = toGround(cal, dropToCrease(release, cal.marks.bowlerLeft, cal.marks.bowlerRight)).w;
  const wArrival = toGround(cal, dropToCrease(arrival, cal.marks.batterLeft, cal.marks.batterRight)).w;
  const b = toGround(cal, bounce);
  if (b.s - sRelease < 2 || b.s > cal.pitchLengthM) return null;
  const extended = wRelease + ((b.w - wRelease) * (sArrival - sRelease)) / (b.s - sRelease);
  const raw = (wArrival - extended) * 100;
  if (!Number.isFinite(raw) || Math.abs(raw) > 250) return null;
  const cm = Math.round(raw / 5) * 5 || 0;
  return { cm, direction: Math.abs(raw) < 10 ? "none" : raw > 0 ? "right" : "left" };
}
