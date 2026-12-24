/** Detector A: three-frame differencing with global camera-shake compensation. */
import type { BallCandidate, BallDetector } from "./detector";

export interface Gray {
  data: Uint8Array;
  width: number;
  height: number;
}

export function toGray(image: ImageData): Gray {
  const { data, width, height } = image;
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  return { data: out, width, height };
}

function downscale(image: Gray, factor: number): Gray {
  const width = Math.floor(image.width / factor), height = Math.floor(image.height / factor);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let j = 0; j < factor; j++) {
        const row = (y * factor + j) * image.width + x * factor;
        for (let i = 0; i < factor; i++) sum += image.data[row + i];
      }
      data[y * width + x] = sum / (factor * factor);
    }
  }
  return { data, width, height };
}

/** Mean clipped absolute difference of `b` shifted by (dx, dy) against `a`. */
function cost(a: Gray, b: Gray, dx: number, dy: number, margin: number, step: number): number {
  let sum = 0, n = 0;
  for (let y = margin; y < a.height - margin; y += step) {
    for (let x = margin; x < a.width - margin; x += step) {
      const d = a.data[y * a.width + x] - b.data[(y + dy) * b.width + x + dx];
      // Clipping stops the moving bowler from outvoting the static background.
      sum += Math.min(40, d < 0 ? -d : d);
      n++;
    }
  }
  return n ? sum / n : 0;
}

/** Translation such that b[x + dx, y + dy] lines up with a[x, y]. */
export function estimateShift(a: Gray, b: Gray): { dx: number; dy: number } {
  const none = { dx: 0, dy: 0 };
  const factor = 4;
  const sa = downscale(a, factor), sb = downscale(b, factor);
  const range = 8;
  if (sa.width <= range * 3 || sa.height <= range * 3) return none;
  // Odd spacings avoid lining the sample grid up with regular detail such as tiles or fencing.
  const step = Math.max(1, Math.floor(sa.width / 120)) | 1;
  const coarse: { dx: number; dy: number; c: number }[] = [];
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) coarse.push({ dx, dy, c: cost(sa, sb, dx, dy, range, step) });
  }
  coarse.sort((p, q) => p.c - q.c);
  const fineStep = Math.max(2, Math.floor(a.width / 240)) | 1;
  const margin = range * factor + factor + 4;
  let fine = { dx: 0, dy: 0, c: Infinity };
  const tried = new Set<number>();
  // A shift that is not a multiple of the downscale factor blurs the coarse minimum,
  // so several coarse candidates are refined at full resolution.
  for (const start of coarse.slice(0, 5)) {
    for (let dy = start.dy * factor - 3; dy <= start.dy * factor + 3; dy++) {
      for (let dx = start.dx * factor - 3; dx <= start.dx * factor + 3; dx++) {
        const key = (dy + 64) * 256 + dx + 64;
        if (tried.has(key)) continue;
        tried.add(key);
        const c = cost(a, b, dx, dy, margin, fineStep);
        if (c < fine.c) fine = { dx, dy, c };
      }
    }
  }
  const atZero = cost(a, b, 0, 0, margin, fineStep);
  // Ignore tiny gains, which come from noise rather than a moving camera.
  if (fine.c > atZero * 0.85 || atZero < 0.5) return none;
  return { dx: fine.dx, dy: fine.dy };
}

interface Component {
  x: number;
  y: number;
  area: number;
  major: number;
  minor: number;
  strength: number;
}

function components(mask: Uint8Array, diff: Uint8Array, width: number, height: number, maxArea: number): Component[] {
  const out: Component[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    mask[start] = 0;
    stack.push(start);
    let area = 0, w = 0, mx = 0, my = 0, mxx = 0, myy = 0, mxy = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width, y = (i - x) / width;
      const d = diff[i];
      area++;
      w += d;
      mx += x * d;
      my += y * d;
      mxx += x * x * d;
      myy += y * y * d;
      mxy += x * y * d;
      for (let yy = y - 1; yy <= y + 1; yy++) {
        if (yy < 0 || yy >= height) continue;
        for (let xx = x - 1; xx <= x + 1; xx++) {
          if (xx < 0 || xx >= width) continue;
          const j = yy * width + xx;
          if (mask[j]) {
            mask[j] = 0;
            stack.push(j);
          }
        }
      }
    }
    if (area > maxArea) continue;
    const cx = mx / w, cy = my / w;
    const vx = mxx / w - cx * cx + 1 / 12, vy = myy / w - cy * cy + 1 / 12, cov = mxy / w - cx * cy;
    const mean = (vx + vy) / 2, spread = Math.hypot((vx - vy) / 2, cov);
    out.push({
      x: cx,
      y: cy,
      area,
      major: 4 * Math.sqrt(mean + spread),
      minor: 4 * Math.sqrt(Math.max(1 / 12, mean - spread)),
      strength: w / area,
    });
  }
  return out;
}

/** Ball candidates in the middle of three grayscale frames, strongest first. */
export function detectMotion(prev: Gray, current: Gray, next: Gray, limit = 25): BallCandidate[] {
  const { width, height, data } = current;
  const toPrev = estimateShift(current, prev);
  const toNext = estimateShift(current, next);
  const diff = new Uint8Array(width * height);
  let sum = 0, sumSq = 0, n = 0;
  const x0 = Math.max(0, -toPrev.dx, -toNext.dx), x1 = Math.min(width, width - toPrev.dx, width - toNext.dx);
  const y0 = Math.max(0, -toPrev.dy, -toNext.dy), y1 = Math.min(height, height - toPrev.dy, height - toNext.dy);
  const offPrev = toPrev.dy * width + toPrev.dx, offNext = toNext.dy * width + toNext.dx;
  for (let y = y0; y < y1; y++) {
    for (let i = y * width + x0, end = y * width + x1; i < end; i++) {
      const c = data[i];
      const a = Math.abs(c - prev.data[i + offPrev]);
      const b = Math.abs(c - next.data[i + offNext]);
      const d = a < b ? a : b;
      diff[i] = d;
      sum += d;
      sumSq += d * d;
      n++;
    }
  }
  if (!n) return [];
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  const threshold = Math.min(60, Math.max(18, mean + 5 * std));
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < diff.length; i++) mask[i] = diff[i] > threshold ? 1 : 0;

  const scale = width / 1280;
  const minArea = Math.max(4, 6 * scale * scale);
  const maxArea = Math.max(60, 900 * scale * scale);
  const out: BallCandidate[] = [];
  for (const b of components(mask, diff, width, height, maxArea)) {
    if (b.area < minArea || b.minor > Math.max(8, 30 * scale) || b.major > Math.max(24, 90 * scale)) continue;
    // 1 for a solid disc or streak, low for a ragged edge fragment.
    const solidity = Math.min(1, b.area / ((Math.PI / 4) * b.major * b.minor));
    if (solidity < 0.5) continue;
    const score = (b.strength / 255) * solidity * (0.5 + (0.5 * b.minor) / b.major);
    out.push({ x: b.x, y: b.y, size: b.minor, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

export class MotionDetector implements BallDetector {
  async detect(prev: ImageData, current: ImageData, next: ImageData): Promise<BallCandidate[]> {
    return detectMotion(toGray(prev), toGray(current), toGray(next));
  }
}

export interface Capsule {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

function segmentDistance(px: number, py: number, c: Capsule): number {
  const dx = c.bx - c.ax, dy = c.by - c.ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - c.ax) * dx + (py - c.ay) * dy) / len)) : 0;
  return Math.hypot(px - c.ax - t * dx, py - c.ay - t * dy);
}

/** Drop candidates on the bowler's body, except near the bowling hand. */
export function maskBody(
  candidates: BallCandidate[],
  body: Capsule[],
  keep: { x: number; y: number; r: number } | null,
): BallCandidate[] {
  return candidates.filter(
    (c) =>
      (keep && Math.hypot(c.x - keep.x, c.y - keep.y) <= keep.r) ||
      !body.some((capsule) => segmentDistance(c.x, c.y, capsule) <= capsule.r),
  );
}
