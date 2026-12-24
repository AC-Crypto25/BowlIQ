/** Synthetic grayscale delivery clips with known release, bounce and arrival frames. */
import type { Gray } from "../../lib/ball/motion-detector";
import type { Point } from "../../lib/types";

export interface ClipOptions {
  seed: number;
  fps?: number;
  width?: number;
  height?: number;
  noise?: number;
  /** Peak camera shake in pixels. */
  shake?: number;
  /** Draw no ball at all. */
  noBall?: boolean;
  fullToss?: boolean;
}

export interface Clip {
  frames: Gray[];
  times: number[];
  release: number;
  arrival: number;
  bounce: number | null;
  hand: (frame: number) => Point | null;
  width: number;
  /** Background offset drawn into each frame. */
  shifts: Point[];
}

export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function makeClip(options: ClipOptions): Clip {
  const { seed, fps = 60, width = 960, height = 540, noise = 0, shake = 0, noBall = false, fullToss = false } = options;
  const rand = seeded(seed * 7919 + 17);
  const between = (a: number, b: number) => a + rand() * (b - a);

  // A blocky static background larger than the frame, so that it can be shaken.
  const pad = 24;
  const bw = width + pad * 2, bh = height + pad * 2;
  const background = new Uint8Array(bw * bh);
  const block = 12;
  const cells = Array.from({ length: Math.ceil(bw / block) * Math.ceil(bh / block) }, () => between(70, 130));
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) background[y * bw + x] = cells[Math.floor(y / block) * Math.ceil(bw / block) + Math.floor(x / block)];
  }

  const release = Math.round(between(18, 28));
  const flight = between(0.5, 0.75);
  const arrival = release + Math.round(flight * fps);
  const start = { x: between(0.1, 0.18) * width, y: between(0.22, 0.34) * height };
  const vx = between(0.62, 0.75) * width / flight;
  const ground = between(0.78, 0.86) * height;
  const gravity = between(1, 1.5) * height;
  // Pick when the ball pitches, then the downward launch speed that achieves it.
  const tb = between(0.55, 0.75) * flight;
  const vy0 = fullToss ? between(-0.1, 0.1) * height : (ground - start.y - (gravity * tb * tb) / 2) / tb;
  const bounceT = fullToss ? null : tb;
  const radius = between(3.5, 5.5);

  const ballAt = (t: number): Point => {
    if (bounceT === null || t <= bounceT) return { x: start.x + vx * t, y: start.y + vy0 * t + (gravity * t * t) / 2 };
    const d = t - bounceT;
    const up = -(vy0 + gravity * bounceT) * 0.62;
    return { x: start.x + vx * t, y: ground + up * d + (gravity * d * d) / 2 };
  };
  // Before release the hand swings over to the release point, carrying the ball.
  const handAt = (frame: number): Point => {
    const k = Math.max(-1, Math.min(0, (frame - release) / 14));
    const angle = k * 2.6;
    return { x: start.x + 55 * Math.sin(angle), y: start.y + 55 * (1 - Math.cos(angle)) };
  };

  const frames: Gray[] = [];
  const times: number[] = [];
  const shifts: Point[] = [];
  const count = arrival + 25;
  for (let f = 0; f < count; f++) {
    const dx = shake ? Math.round(between(-shake, shake)) : 0;
    const dy = shake ? Math.round(between(-shake, shake)) : 0;
    shifts.push({ x: dx, y: dy });
    const data = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      data.set(background.subarray((y + pad + dy) * bw + pad + dx, (y + pad + dy) * bw + pad + dx + width), y * width);
    }
    const disc = (p: Point, r: number, value: number) => {
      for (let y = Math.floor(p.y - r - 1); y <= p.y + r + 1; y++) {
        for (let x = Math.floor(p.x - r - 1); x <= p.x + r + 1; x++) {
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          const cover = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - p.x, y - p.y)));
          data[y * width + x] = data[y * width + x] * (1 - cover) + value * cover;
        }
      }
    };
    // A large, slowly moving "bowler" that the size filter should ignore.
    const bowler = { x: start.x - 25 + Math.max(-40, Math.min(12, (f - release) * 2.5)), y: start.y + 100 };
    for (let k = -3; k <= 3; k++) disc({ x: bowler.x - dx, y: bowler.y + k * 20 - dy }, 17, 40);
    if (!noBall && f <= arrival) {
      if (f < release) disc({ x: handAt(f).x - dx, y: handAt(f).y - dy }, radius, 235);
      else {
        const t = (f - release) / fps;
        // Motion blur: a short streak over the exposure.
        for (let k = 0; k < 4; k++) {
          const p = ballAt(Math.max(0, t - (k * 0.12) / fps));
          disc({ x: p.x - dx, y: p.y - dy }, radius, 235);
        }
      }
    }
    if (noise) {
      for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, data[i] + Math.round((rand() - 0.5) * 2 * noise)));
    }
    frames.push({ data, width, height });
    times.push(f / fps);
  }
  return {
    frames,
    times,
    release: release + 1,
    arrival,
    bounce: bounceT === null ? null : release + Math.round(bounceT * fps),
    hand: (frame) => (frame <= release + 6 ? handAt(frame) : null),
    width,
    shifts,
  };
}
