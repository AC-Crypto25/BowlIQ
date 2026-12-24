/** Ball candidates for a window of frames, with the bowler's body masked out. */
import * as Comlink from "comlink";
import type { BallCandidate, BallDetector } from "../lib/ball/detector";
import { type Capsule, detectMotion, estimateShift, type Gray, maskBody, toGray } from "../lib/ball/motion-detector";
import { OnnxDetector } from "../lib/ball/onnx-detector";
import { BALL_DETECTOR } from "../lib/config";
import { fitSize, VideoReader } from "../lib/video/reader";

export interface FrameMask {
  body: Capsule[];
  /** Area around the bowling hand that is never masked. */
  keep: { x: number; y: number; r: number } | null;
}

const api = {
  /** `frames` must be consecutive; `masks[i]` belongs to `frames[i]`, in source pixels. */
  async analyze(
    file: Blob,
    frames: number[],
    masks: FrameMask[],
    progress: (done: number) => void,
  ): Promise<{ frame: number; candidates: BallCandidate[] }[]> {
    const reader = await VideoReader.open(file);
    try {
      const work = fitSize(reader.info.width, reader.info.height, 1920);
      const learned: BallDetector | null = BALL_DETECTOR === "onnx" ? await OnnxDetector.create() : null;
      const out: { frame: number; candidates: BallCandidate[] }[] = [];
      const window: { index: number; gray: Gray | null; image: ImageData | null }[] = [];
      let done = 0;
      await reader.forEach(frames, work.width, work.height, async (index, _canvas, ctx) => {
        const image = ctx.getImageData(0, 0, work.width, work.height);
        window.push(learned ? { index, gray: null, image } : { index, gray: toGray(image), image: null });
        progress(++done / frames.length);
        if (window.length < 3) return;
        const [a, b, c] = window;
        const found = learned
          ? await learned.detect(a.image!, b.image!, c.image!)
          : detectMotion(a.gray!, b.gray!, c.gray!);
        const i = frames.indexOf(b.index);
        const inSource = found.map((q) => ({ ...q, x: q.x / work.scale, y: q.y / work.scale, size: q.size && q.size / work.scale }));
        out.push({ frame: b.index, candidates: maskBody(inSource, masks[i].body, masks[i].keep) });
        window.shift();
      });
      return out;
    } finally {
      reader.dispose();
    }
  },

  /** How far the camera moved between a reference frame and each other frame, in source pixels. */
  async cameraShift(file: Blob, reference: number, others: number[]): Promise<number> {
    const reader = await VideoReader.open(file);
    try {
      const work = fitSize(reader.info.width, reader.info.height, 640);
      const wanted = [...new Set([reference, ...others])].sort((a, b) => a - b);
      const grays = new Map<number, Gray>();
      await reader.forEach(wanted, work.width, work.height, (index, _canvas, ctx) => {
        grays.set(index, toGray(ctx.getImageData(0, 0, work.width, work.height)));
      });
      const base = grays.get(reference);
      if (!base) return 0;
      let largest = 0;
      for (const other of others) {
        const gray = grays.get(other);
        if (!gray) continue;
        const { dx, dy } = estimateShift(base, gray);
        largest = Math.max(largest, Math.hypot(dx, dy) / work.scale);
      }
      return largest;
    } finally {
      reader.dispose();
    }
  },
};

export type BallWorker = typeof api;
Comlink.expose(api);
