/** Frame timing. Phone videos often space frames unevenly, so real timestamps are used. */

export interface TimingOptions {
  slowMotion: boolean;
  captureFps: number | null;
}

export function playbackFps(timestamps: number[]): number {
  const span = timestamps[timestamps.length - 1] - timestamps[0];
  return timestamps.length > 1 && span > 0 ? (timestamps.length - 1) / span : 0;
}

/**
 * Real seconds between two frames. In slow motion, playback time is stretched,
 * so the frame count and capture rate are used instead of timestamps.
 */
export function elapsedSeconds(
  timestamps: number[],
  startFrame: number,
  endFrame: number,
  { slowMotion, captureFps }: TimingOptions,
): number {
  if (slowMotion) {
    if (!captureFps || captureFps <= 0) throw new Error("Capture FPS is required for slow motion.");
    return (endFrame - startFrame) / captureFps;
  }
  return timestamps[endFrame] - timestamps[startFrame];
}

/** Capture frames per real second. */
export function effectiveFps(timestamps: number[], { slowMotion, captureFps }: TimingOptions): number {
  return slowMotion && captureFps ? captureFps : playbackFps(timestamps);
}

/** Playback seconds per real second (1 for normal clips, 8 for 240 FPS saved as 30). */
export function timeScale(timestamps: number[], options: TimingOptions): number {
  const playback = playbackFps(timestamps);
  if (!options.slowMotion || !options.captureFps || playback <= 0) return 1;
  return options.captureFps / playback;
}

/** Index of the frame shown at playback time `t`. */
export function frameIndexAt(timestamps: number[], t: number): number {
  let low = 0;
  let high = timestamps.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (timestamps[mid] <= t + 1e-6) low = mid;
    else high = mid - 1;
  }
  return low;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * True when the frame spacing changes a lot for a sustained stretch, which is what a
 * speed-ramped export tends to look like. Single dropped frames do not trigger it.
 */
export function looksSpeedRamped(timestamps: number[]): boolean {
  const gaps = timestamps.slice(1).map((t, i) => t - timestamps[i]);
  if (gaps.length < 40) return false;
  const chunk = Math.max(10, Math.floor(gaps.length / 20));
  const medians: number[] = [];
  for (let i = 0; i + chunk <= gaps.length; i += chunk) medians.push(median(gaps.slice(i, i + chunk)));
  const typical = median(gaps);
  return medians.filter((m) => m > typical * 1.8 || m < typical / 1.8).length >= 2;
}

/** Capture-rate metadata, when the container exposes it. Used only to prefill the form. */
export function captureFpsFromTags(raw: Record<string, unknown> | undefined): number | null {
  if (!raw) return null;
  for (const [key, value] of Object.entries(raw)) {
    if (!/capture[._-]?(fps|frame[._-]?rate)/i.test(key)) continue;
    let fps = NaN;
    if (typeof value === "number") fps = value;
    else if (typeof value === "string") fps = parseFloat(value);
    else if (value instanceof Uint8Array && value.byteLength === 4) {
      fps = new DataView(value.buffer, value.byteOffset, 4).getFloat32(0);
    }
    if (fps >= 60 && fps <= 1000) return Math.round(fps);
  }
  return null;
}
