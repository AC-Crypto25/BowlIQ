/**
 * Path fitter. RANSAC links candidates into smooth segments, then one curve is fitted
 * before the bounce and one after it.
 */
import { solve } from "../physics/linalg";
import type { BallCandidate } from "./detector";

export interface FrameCandidates {
  frame: number;
  /** Real time in seconds. */
  t: number;
  candidates: BallCandidate[];
}

export interface PathPoint {
  frame: number;
  t: number;
  x: number;
  y: number;
}

/** x(t) and y(t) as quadratics about t0. */
export interface Curve {
  t0: number;
  x: [number, number, number];
  y: [number, number, number];
}

export interface BallPath {
  /** Detections on the path, in time order. */
  points: PathPoint[];
  before: Curve;
  after: Curve | null;
  /** Where the path turns from falling to rising, or null for a full toss. */
  bounce: { t: number; frame: number; x: number; y: number } | null;
  /** Frame where the path turns sharply at bat or stumps, if seen. */
  impactFrame: number | null;
}

export function evaluate(curve: Curve, t: number): { x: number; y: number; vx: number; vy: number } {
  const d = t - curve.t0;
  return {
    x: curve.x[0] + curve.x[1] * d + curve.x[2] * d * d,
    y: curve.y[0] + curve.y[1] * d + curve.y[2] * d * d,
    vx: curve.x[1] + 2 * curve.x[2] * d,
    vy: curve.y[1] + 2 * curve.y[2] * d,
  };
}

export function positionOn(path: BallPath, t: number): { x: number; y: number } {
  const curve = path.after && path.bounce && t > path.bounce.t ? path.after : path.before;
  const { x, y } = evaluate(curve, t);
  return { x, y };
}

function fitAxis(ts: number[], vs: number[], degree: number): [number, number, number] | null {
  const n = degree + 1;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  ts.forEach((t, k) => {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] += t ** (i + j);
      b[i] += vs[k] * t ** i;
    }
  });
  const c = solve(A, b);
  return c ? [c[0], c[1] ?? 0, c[2] ?? 0] : null;
}

export function fitCurve(points: PathPoint[]): Curve | null {
  if (points.length < 2) return null;
  const t0 = points[0].t;
  const ts = points.map((p) => p.t - t0);
  const degree = points.length >= 4 ? 2 : 1;
  const x = fitAxis(ts, points.map((p) => p.x), degree);
  const y = fitAxis(ts, points.map((p) => p.y), degree);
  return x && y ? { t0, x, y } : null;
}

export function residual(curve: Curve, p: PathPoint): number {
  const q = evaluate(curve, p.t);
  return Math.hypot(q.x - p.x, q.y - p.y);
}

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Limits {
  tolerance: number;
  minSpeed: number;
  maxSpeed: number;
  maxAcceleration: number;
}

function limitsFor(width: number): Limits {
  return {
    tolerance: Math.max(3.5, width * 0.006),
    minSpeed: width * 0.18,
    maxSpeed: width * 7,
    maxAcceleration: width * 10,
  };
}

interface Segment {
  points: PathPoint[];
  curve: Curve;
  score: number;
}

function plausible(curve: Curve, from: number, to: number, limits: Limits): boolean {
  if (Math.hypot(2 * curve.x[2], 2 * curve.y[2]) > limits.maxAcceleration) return false;
  const a = evaluate(curve, from), b = evaluate(curve, to);
  const travelled = Math.hypot(b.x - a.x, b.y - a.y);
  if (travelled / Math.max(1e-3, to - from) < limits.minSpeed) return false;
  // A ball does not turn back on itself across the picture.
  return !(a.vx * b.vx < 0 && Math.min(Math.abs(a.vx), Math.abs(b.vx)) > limits.minSpeed);
}

function nearestTo(candidates: BallCandidate[], x: number, y: number, gate: number): BallCandidate | null {
  let best: BallCandidate | null = null;
  let d = gate;
  for (const c of candidates) {
    const dist = Math.hypot(c.x - x, c.y - y);
    if (dist <= d) {
      d = dist;
      best = c;
    }
  }
  return best;
}

/** Walk outwards from the seed, collecting at most one inlier per frame. */
function grow(frames: FrameCandidates[], seed: Map<number, BallCandidate>, curve: Curve, limits: Limits): Segment | null {
  const chosen = new Map(seed);
  const current = (): PathPoint[] =>
    [...chosen.keys()]
      .sort((a, b) => a - b)
      .map((i) => ({ frame: frames[i].frame, t: frames[i].t, x: chosen.get(i)!.x, y: chosen.get(i)!.y }));
  let model = curve;
  const indices = [...seed.keys()];
  const walks = [
    [Math.max(...indices) + 1, 1],
    [Math.min(...indices) - 1, -1],
  ];
  for (const [start, step] of walks) {
    let misses = 0;
    for (let i = start; i >= 0 && i < frames.length && misses < 6; i += step) {
      const q = evaluate(model, frames[i].t);
      const hit = nearestTo(frames[i].candidates, q.x, q.y, limits.tolerance * (1.6 + misses * 0.3));
      if (!hit) {
        misses++;
        continue;
      }
      misses = 0;
      chosen.set(i, hit);
      const points = current();
      // Refit on the most recent stretch so a long path can bend.
      model = fitCurve(step > 0 ? points.slice(-14) : points.slice(0, 14)) ?? model;
    }
  }
  let points = current();
  let fit = fitCurve(points);
  if (!fit) return null;
  const inliers = points.filter((p) => residual(fit!, p) <= limits.tolerance * 1.8);
  if (inliers.length < points.length && inliers.length >= 4) {
    points = inliers;
    fit = fitCurve(points) ?? fit;
  }
  if (points.length < 5 || !plausible(fit, points[0].t, points[points.length - 1].t, limits)) return null;
  const error = points.reduce((sum, p) => sum + residual(fit!, p), 0) / points.length;
  return { points, curve: fit, score: points.length - (1.5 * error) / limits.tolerance };
}

function ransac(frames: FrameCandidates[], limits: Limits, iterations: number): Segment | null {
  const usable = frames.map((f, i) => (f.candidates.length ? i : -1)).filter((i) => i >= 0);
  if (usable.length < 4) return null;
  const rand = random(1234);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  let best: Segment | null = null;
  let explained = new Set<BallCandidate>();
  for (let it = 0; it < iterations; it++) {
    const i = pick(usable);
    const a = pick(frames[i].candidates);
    const j = i + 1 + Math.floor(rand() * 3);
    if (j >= frames.length || !frames[j].candidates.length) continue;
    const b = pick(frames[j].candidates);
    const dt = frames[j].t - frames[i].t;
    const speed = Math.hypot(b.x - a.x, b.y - a.y) / dt;
    if (speed < limits.minSpeed || speed > limits.maxSpeed) continue;
    const k = j + 1 + Math.floor(rand() * 3);
    if (k >= frames.length) continue;
    const ratio = (frames[k].t - frames[j].t) / dt;
    const step = Math.hypot(b.x - a.x, b.y - a.y) * ratio;
    const c = nearestTo(
      frames[k].candidates,
      b.x + (b.x - a.x) * ratio,
      b.y + (b.y - a.y) * ratio,
      Math.max(limits.tolerance * 3, step * 0.35),
    );
    if (!c) continue;
    // Skip seeds that the best segment so far already explains.
    if (explained.has(a) && explained.has(b) && explained.has(c)) continue;

    const seed = [a, b, c];
    const at = [i, j, k];
    const t0 = frames[i].t;
    const ts = at.map((n) => frames[n].t - t0);
    const fx = fitAxis(ts, seed.map((p) => p.x), 2);
    const fy = fitAxis(ts, seed.map((p) => p.y), 2);
    if (!fx || !fy || Math.hypot(2 * fx[2], 2 * fy[2]) > limits.maxAcceleration) continue;
    const curve: Curve = { t0, x: fx, y: fy };
    // Cheap rejection: a real path has a fourth point next to the seed.
    const supported = [i - 1, i + 1, i + 2, k + 1, k + 2].some((n) => {
      if (n < 0 || n >= frames.length || at.includes(n)) return false;
      const q = evaluate(curve, frames[n].t);
      return nearestTo(frames[n].candidates, q.x, q.y, limits.tolerance * 2.5) !== null;
    });
    if (!supported) continue;
    const segment = grow(frames, new Map(at.map((n, m) => [n, seed[m]])), curve, limits);
    if (segment && (!best || segment.score > best.score)) {
      best = segment;
      const keys = new Set(segment.points.map((p) => `${p.frame}:${p.x}:${p.y}`));
      explained = new Set(
        frames.flatMap((f) => f.candidates.filter((q) => keys.has(`${f.frame}:${q.x}:${q.y}`))),
      );
    }
  }
  return best;
}

/** Whether `b` carries on from `a` in time and space. */
function continues(a: Segment, b: Segment, limits: Limits): "join" | "impact" | null {
  const end = a.points[a.points.length - 1];
  const start = b.points[0];
  if (start.t <= end.t || start.t - end.t > 0.2) return null;
  let closest = Infinity;
  for (let k = -4; k <= 14; k++) {
    const t = end.t + ((start.t - end.t) * k) / 10;
    const p = evaluate(a.curve, t), q = evaluate(b.curve, t);
    closest = Math.min(closest, Math.hypot(p.x - q.x, p.y - q.y));
  }
  if (closest > limits.tolerance * 7) return null;
  const va = evaluate(a.curve, end.t), vb = evaluate(b.curve, start.t);
  if (va.vx * vb.vx < 0 && Math.abs(va.vx - vb.vx) > limits.minSpeed * 1.5) return "impact";
  const cos = (va.vx * vb.vx + va.vy * vb.vy) / (Math.hypot(va.vx, va.vy) * Math.hypot(vb.vx, vb.vy) || 1);
  return cos < 0 && va.vy <= 0 ? "impact" : "join";
}

/** Split the points where two curves explain them best, if that is a real bounce. */
function findBounce(points: PathPoint[], limits: Limits): Pick<BallPath, "before" | "after" | "bounce"> | null {
  const whole = fitCurve(points);
  if (!whole) return null;
  const single = { before: whole, after: null, bounce: null };
  const sse = (curve: Curve, list: PathPoint[]) => list.reduce((s, p) => s + residual(curve, p) ** 2, 0);
  const wholeError = sse(whole, points);
  let best: (Pick<BallPath, "before" | "after" | "bounce"> & { error: number }) | null = null;
  for (let k = 3; k <= points.length - 3; k++) {
    // The point at the split may belong to either side of the bounce.
    for (const shared of [0, 1]) {
      const left = points.slice(0, k + shared), right = points.slice(k);
      const before = fitCurve(left), after = fitCurve(right);
      if (!before || !after) continue;
      const from = points[k - 1].t - 0.02, to = points[k].t + 0.02;
      let meet = { t: from, gap: Infinity };
      for (let s = 0; s <= 40; s++) {
        const t = from + ((to - from) * s) / 40;
        const p = evaluate(before, t), q = evaluate(after, t);
        const gap = Math.hypot(p.x - q.x, p.y - q.y);
        if (gap < meet.gap) meet = { t, gap };
      }
      if (meet.gap > limits.tolerance * 4) continue;
      const vIn = evaluate(before, meet.t), vOut = evaluate(after, meet.t);
      // Image y grows downwards: falling before, rising after.
      if (!(vIn.vy > 0 && vOut.vy < 0 && vIn.vy - vOut.vy > limits.minSpeed * 0.5)) continue;
      const error = sse(before, left) + sse(after, right);
      if (!best || error < best.error) {
        const p = evaluate(before, meet.t), q = evaluate(after, meet.t);
        const nearest = points.reduce((a, b) => (Math.abs(b.t - meet.t) < Math.abs(a.t - meet.t) ? b : a));
        best = {
          before,
          after,
          bounce: { t: meet.t, frame: nearest.frame, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
          error,
        };
      }
    }
  }
  const worthIt = best && best.error < wholeError * 0.6 && wholeError / points.length > (limits.tolerance * 0.35) ** 2;
  return worthIt ? { before: best!.before, after: best!.after, bounce: best!.bounce } : single;
}

/** The path with everything before `frame` removed and the curves fitted again. */
export function trimPath(path: BallPath, frame: number, imageWidth: number): BallPath {
  const points = path.points.filter((p) => p.frame >= frame);
  if (points.length === path.points.length || points.length < 4) return path;
  const fitted = findBounce(points, limitsFor(imageWidth));
  return fitted ? { points, ...fitted, impactFrame: path.impactFrame } : path;
}

export function fitBallPath(frames: FrameCandidates[], imageWidth: number): BallPath | null {
  const limits = limitsFor(imageWidth);
  const main = ransac(frames, limits, 5000);
  if (!main) return null;

  const without = (list: FrameCandidates[], segment: Segment) => {
    const used = new Set(segment.points.map((p) => `${p.frame}:${p.x}:${p.y}`));
    return list.map((f) => ({ ...f, candidates: f.candidates.filter((c) => !used.has(`${f.frame}:${c.x}:${c.y}`)) }));
  };
  let remaining = without(frames, main);
  const chain: Segment[] = [main];
  let impactFrame: number | null = null;

  // Search only the neighbourhood of each end for the segment on the other side of a bounce.
  for (const direction of [1, -1] as const) {
    const edge = direction > 0 ? chain[chain.length - 1] : chain[0];
    const at = direction > 0 ? edge.points[edge.points.length - 1].t : edge.points[0].t;
    const window = remaining.filter((f) => (direction > 0 ? f.t > at && f.t < at + 0.9 : f.t < at && f.t > at - 0.9));
    const other = ransac(window, limits, 2500);
    if (!other) continue;
    const link = direction > 0 ? continues(edge, other, limits) : continues(other, edge, limits);
    if (link === "join") {
      if (direction > 0) chain.push(other);
      else chain.unshift(other);
    } else if (link === "impact" && direction > 0) {
      impactFrame = edge.points[edge.points.length - 1].frame;
    }
    remaining = without(remaining, other);
  }

  const points = chain.flatMap((s) => s.points).sort((a, b) => a.t - b.t);
  // A delivery crosses a good part of the picture; a drifting limb or bird's wing does not.
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  if (Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < imageWidth * 0.1) return null;
  const fitted = findBounce(points, limits);
  return fitted ? { points, ...fitted, impactFrame } : null;
}
