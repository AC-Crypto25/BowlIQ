/**
 * Pitch calibration. `s` is metres from the bowler's stumps towards the batter and
 * `w` is metres sideways from the middle of the pitch (positive to the bowler's right).
 */
import { PITCH } from "../config";
import type { Point } from "../types";
import { leastSquares, solve } from "./linalg";

export const SIDE_MARKS = ["bowlerStumps", "bowlerCrease", "batterCrease", "batterStumps"] as const;
export type SideMarkName = (typeof SIDE_MARKS)[number];
export type SideMarks = Partial<Record<SideMarkName, Point>>;

export const BEHIND_MARKS = ["bowlerLeft", "bowlerRight", "batterLeft", "batterRight"] as const;
export type BehindMarkName = (typeof BEHIND_MARKS)[number];
export type BehindMarks = Partial<Record<BehindMarkName, Point>>;

export function sideMarkS(name: SideMarkName, pitchLengthM: number): number {
  return {
    bowlerStumps: 0,
    bowlerCrease: PITCH.poppingCreaseM,
    batterCrease: pitchLengthM - PITCH.poppingCreaseM,
    batterStumps: pitchLengthM,
  }[name];
}

export interface SideCalibration {
  kind: "side";
  /** s = (a*v + b) / (c*v + 1) with v = u / width */
  a: number;
  b: number;
  c: number;
  width: number;
  errorM: number;
  /** True with only two points (straight-line fit). */
  reducedConfidence: boolean;
  pitchLengthM: number;
}

export interface BehindCalibration {
  kind: "behind";
  /** Row-major homography from image pixels to ground (w, s). */
  toGroundH: number[];
  toImageH: number[];
  marks: Record<BehindMarkName, Point>;
  widthM: number;
  errorM: number;
  pitchLengthM: number;
}

export type Calibration = SideCalibration | BehindCalibration;
export type CalibrationResult<T> = { ok: true; calibration: T } | { ok: false; reason: string };

const MAX_ERROR_M = 0.3;

export function calibrateSide(
  marks: SideMarks,
  pitchLengthM: number,
  imageWidth: number,
): CalibrationResult<SideCalibration> {
  const pts = SIDE_MARKS.filter((name) => marks[name]).map((name) => ({
    v: marks[name]!.x / imageWidth,
    s: sideMarkS(name, pitchLengthM),
  }));
  if (pts.length < 2) return { ok: false, reason: "Mark at least two points." };

  // Listed in order of s, so image x must rise or fall all the way.
  const steps = pts.slice(1).map((p, i) => p.v - pts[i].v);
  if (steps.some((d) => Math.abs(d) < 0.008)) return { ok: false, reason: "Two marks are almost on top of each other." };
  if (!(steps.every((d) => d > 0) || steps.every((d) => d < 0))) {
    return { ok: false, reason: "The marks are out of order along the pitch." };
  }

  let a: number, b: number, c: number;
  if (pts.length === 2) {
    a = (pts[1].s - pts[0].s) / (pts[1].v - pts[0].v);
    b = pts[0].s - a * pts[0].v;
    c = 0;
  } else {
    // s (c v + 1) = a v + b  =>  a v + b - c v s = s
    const A = pts.map((p) => [p.v, 1, -p.v * p.s]);
    const rhs = pts.map((p) => p.s);
    const fit = pts.length === 3 ? solve(A, rhs) : leastSquares(A, rhs);
    if (!fit) return { ok: false, reason: "These marks cannot be fitted." };
    [a, b, c] = fit;
    // The vanishing point must not fall between the marks.
    const denominators = pts.map((p) => c * p.v + 1);
    if (!(denominators.every((d) => d > 1e-3) || denominators.every((d) => d < -1e-3))) {
      return { ok: false, reason: "These marks cannot be fitted." };
    }
  }
  const errorM = pts.reduce((sum, p) => sum + Math.abs((a * p.v + b) / (c * p.v + 1) - p.s), 0) / pts.length;
  if (errorM > MAX_ERROR_M) return { ok: false, reason: "The marks disagree by more than 0.3 m. Please place them again." };
  return {
    ok: true,
    calibration: { kind: "side", a, b, c, width: imageWidth, errorM, reducedConfidence: pts.length === 2, pitchLengthM },
  };
}

export function sideS(cal: SideCalibration, u: number): number {
  const v = u / cal.width;
  return (cal.a * v + cal.b) / (cal.c * v + 1);
}

/** Image x of a given distance along the pitch. */
export function sideU(cal: SideCalibration, s: number): number {
  return ((s - cal.b) / (cal.a - cal.c * s)) * cal.width;
}

export function applyHomography(H: number[], x: number, y: number): [number, number] {
  const d = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d];
}

function homography(from: [number, number][], to: [number, number][]): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  from.forEach(([x, y], i) => {
    const [X, Y] = to[i];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  });
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

export function calibrateBehind(
  marks: BehindMarks,
  pitchLengthM: number,
  widthM: number = PITCH.widthM,
): CalibrationResult<BehindCalibration> {
  if (BEHIND_MARKS.some((name) => !marks[name])) return { ok: false, reason: "Mark all four crease corners." };
  const m = marks as Record<BehindMarkName, Point>;
  const nearWidth = m.bowlerRight.x - m.bowlerLeft.x;
  const farWidth = m.batterRight.x - m.batterLeft.x;
  if (nearWidth <= 0 || farWidth <= 0) return { ok: false, reason: "Left and right marks are the wrong way round." };
  if (nearWidth < 8 || farWidth < 8) return { ok: false, reason: "Two marks are almost on top of each other." };
  const nearY = (m.bowlerLeft.y + m.bowlerRight.y) / 2;
  const farY = (m.batterLeft.y + m.batterRight.y) / 2;
  if (nearY - farY < 8 || farWidth >= nearWidth) {
    return { ok: false, reason: "The marks are out of order: the batter's crease should look higher and narrower." };
  }

  const sNear = PITCH.poppingCreaseM;
  const sFar = pitchLengthM - PITCH.poppingCreaseM;
  const image: [number, number][] = BEHIND_MARKS.map((n) => [m[n].x, m[n].y]);
  const ground: [number, number][] = [
    [-widthM / 2, sNear],
    [widthM / 2, sNear],
    [-widthM / 2, sFar],
    [widthM / 2, sFar],
  ];
  // Solve in a centred, scaled image frame for conditioning, then compose.
  const scale = 1 / Math.max(nearWidth, nearY - farY);
  const cx = image.reduce((s, p) => s + p[0], 0) / 4;
  const cy = image.reduce((s, p) => s + p[1], 0) / 4;
  const normalised = image.map(([x, y]) => [(x - cx) * scale, (y - cy) * scale] as [number, number]);
  const forward = homography(normalised, ground);
  const backward = homography(ground, normalised);
  if (!forward || !backward) return { ok: false, reason: "These marks cannot be fitted." };

  // forward * T, where T maps pixels to the normalised frame.
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = forward;
  const toGroundH = [
    h0 * scale, h1 * scale, h2 - (h0 * cx + h1 * cy) * scale,
    h3 * scale, h4 * scale, h5 - (h3 * cx + h4 * cy) * scale,
    h6 * scale, h7 * scale, h8 - (h6 * cx + h7 * cy) * scale,
  ];
  // T^-1 * backward
  const [g0, g1, g2, g3, g4, g5, g6, g7, g8] = backward;
  const toImageH = [
    g0 / scale + cx * g6, g1 / scale + cx * g7, g2 / scale + cx * g8,
    g3 / scale + cy * g6, g4 / scale + cy * g7, g5 / scale + cy * g8,
    g6, g7, g8,
  ];
  const errorM =
    image.reduce((sum, [x, y], i) => {
      const [w, s] = applyHomography(toGroundH, x, y);
      return sum + Math.hypot(w - ground[i][0], s - ground[i][1]);
    }, 0) / 4;
  if (errorM > MAX_ERROR_M) return { ok: false, reason: "The marks disagree by more than 0.3 m. Please place them again." };
  return { ok: true, calibration: { kind: "behind", toGroundH, toImageH, marks: m, widthM, errorM, pitchLengthM } };
}

/** Ground position of an image point. Only valid for points that are on the ground. */
export function toGround(cal: BehindCalibration, p: Point): { w: number; s: number } {
  const [w, s] = applyHomography(cal.toGroundH, p.x, p.y);
  return { w, s };
}

export function toImage(cal: BehindCalibration, w: number, s: number): Point {
  const [x, y] = applyHomography(cal.toImageH, w, s);
  return { x, y };
}

/** Distance along the pitch of a point on the ground, in either view. */
export function groundS(cal: Calibration, p: Point): number {
  return cal.kind === "side" ? sideS(cal, p.x) : toGround(cal, p).s;
}

export type DistanceResult =
  | { distanceM: number; source: "marked"; errorM: number }
  | { distanceM: number; source: "default"; errorM: number; note?: string };

/**
 * Release-to-arrival distance. Only a side-on calibration can place a ball that is in
 * the air (by its image x, assuming a level camera); the behind-view ground homography
 * cannot, so that view keeps the default.
 */
export function measureDistance(
  cal: Calibration | null,
  release: Point | null,
  arrival: Point | null,
  fallbackM: number,
  errors: { defaultM: number; markedM: number },
): DistanceResult {
  const fallback = (note?: string): DistanceResult => ({
    distanceM: fallbackM,
    source: "default",
    errorM: errors.defaultM,
    note,
  });
  if (!cal) return fallback();
  if (cal.kind === "behind") {
    return fallback("From behind, the ball in the air cannot be placed on the marked pitch, so the default distance is used.");
  }
  if (!release || !arrival) return fallback("The ball position was not available in both frames.");
  const d = Math.abs(sideS(cal, arrival.x) - sideS(cal, release.x));
  if (!(d >= cal.pitchLengthM * 0.6 && d <= cal.pitchLengthM + 1.5)) {
    return fallback(`The marked distance came out as ${d.toFixed(1)} m, which is not believable. Check the marks and frames.`);
  }
  // A two-point fit cannot check itself, so it does not earn the tighter error.
  return { distanceM: d, source: "marked", errorM: cal.reducedConfidence ? errors.defaultM : errors.markedM };
}
