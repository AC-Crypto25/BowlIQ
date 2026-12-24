/** Every tunable constant that is a product decision rather than an algorithm detail. */

export const PITCH = {
  defaultLengthM: 20.12,
  /** Release-to-arrival distance is the pitch length minus this (18.5 m on 20.12 m). */
  distanceOffsetM: 1.62,
  poppingCreaseM: 1.22,
  widthM: 3.05,
  minCustomLengthM: 14,
  maxCustomLengthM: 22,
} as const;

export const SPEED = {
  errorDefaultM: 0.5,
  errorMarkedM: 0.25,
  minFrames: 3,
  plausibleMinKmh: 30,
  plausibleMaxKmh: 165,
} as const;

export const UPLOAD = {
  maxBytes: 500 * 1024 * 1024,
  maxSeconds: 60,
  extensions: ["mp4", "mov", "webm"],
  lowFps: 50,
} as const;

export type LengthZone = "yorker" | "full" | "good" | "short";

/**
 * Upper bound (metres from the batter's stumps) of each zone on a 20.12 m pitch.
 * Practical starting values, not an official standard.
 */
export const LENGTH_ZONES: Record<"pace" | "spin", { yorker: number; full: number; good: number }> = {
  pace: { yorker: 2, full: 6, good: 8 },
  spin: { yorker: 2, full: 3, good: 5 },
};

export const COACH_LIMITS = {
  perIpPerDay: 5,
  sitePerDay: 100,
  maxRequestBytes: 1024 * 1024,
  maxFrames: 4,
  maxFrameBytes: 200 * 1024,
  maxFrameSide: 512,
  timeoutMs: 25_000,
  defaultModel: "gemini-3.8-flash",
} as const;

/** "motion" until a trained model beats it on held-out real clips (docs/ACCURACY.md). */
export const BALL_DETECTOR: "motion" | "onnx" = "motion";
