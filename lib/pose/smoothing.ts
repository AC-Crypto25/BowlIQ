/** One Euro filter (Casiez et al. 2012), run both ways so that offline smoothing adds no lag. */
import type { Landmark, PoseFrame } from "./types";
import { MIN_VISIBILITY } from "./types";

export class OneEuroFilter {
  private x: number | null = null;
  private dx = 0;
  private t = 0;

  constructor(
    private minCutoff = 1.5,
    private beta = 2,
    private dCutoff = 1,
  ) {}

  private static alpha(cutoff: number, dt: number): number {
    return 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  }

  reset(): void {
    this.x = null;
    this.dx = 0;
  }

  filter(value: number, t: number): number {
    const dt = Math.abs(t - this.t);
    this.t = t;
    if (this.x === null || dt <= 0) {
      this.x = value;
      return value;
    }
    const dx = (value - this.x) / dt;
    this.dx += OneEuroFilter.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuroFilter.alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

/** `unit` scales pixels so the filter settings do not depend on how large the bowler appears. */
export function smoothPose(frames: PoseFrame[], unit: number): PoseFrame[] {
  const count = 33;
  const pass = (order: PoseFrame[]) => {
    const filters = Array.from({ length: count }, () => [new OneEuroFilter(), new OneEuroFilter()]);
    const out = new Map<number, ({ x: number; y: number } | null)[]>();
    for (const f of order) {
      out.set(
        f.frame,
        Array.from({ length: count }, (_, i) => {
          const p = f.landmarks?.[i];
          const [fx, fy] = filters[i];
          if (!p || p.v < MIN_VISIBILITY) {
            fx.reset();
            fy.reset();
            return null;
          }
          return { x: fx.filter(p.x / unit, f.t) * unit, y: fy.filter(p.y / unit, f.t) * unit };
        }),
      );
    }
    return out;
  };
  const forward = pass(frames);
  const backward = pass([...frames].reverse());
  return frames.map((f) => ({
    ...f,
    landmarks:
      f.landmarks &&
      f.landmarks.map((p: Landmark, i) => {
        const a = forward.get(f.frame)![i];
        const b = backward.get(f.frame)![i];
        return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: p.v } : p;
      }),
  }));
}
