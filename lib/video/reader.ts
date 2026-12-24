/**
 * Frame access through Mediabunny and WebCodecs. Frames are streamed and closed straight
 * away, so a clip is never held in memory. Works on the main thread and in workers.
 */
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input, VideoSampleSink } from "mediabunny";
import { UPLOAD } from "../config";
import type { VideoInfo } from "../types";
import { captureFpsFromTags, playbackFps } from "./timing";

export class VideoError extends Error {}

const CODEC_HELP =
  "This browser cannot decode the video. iPhones often record HEVC: set Camera > Formats > Most Compatible (H.264), or try Safari or Chrome.";

export function checkFile(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!(UPLOAD.extensions as readonly string[]).includes(extension)) return "Choose an MP4, MOV or WebM video.";
  if (file.size > UPLOAD.maxBytes) return "The video is larger than 500 MB. Trim it to one delivery and try again.";
  return null;
}

export type Canvas2D = OffscreenCanvas | HTMLCanvasElement;

export function makeCanvas(width: number, height: number): Canvas2D {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function context2d(canvas: Canvas2D, readBack = false) {
  const ctx = canvas.getContext("2d", { willReadFrequently: readBack }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) throw new VideoError("This browser could not create a drawing surface.");
  return ctx;
}

export class VideoReader {
  private constructor(
    private input: Input,
    private sink: VideoSampleSink,
    readonly info: VideoInfo,
  ) {}

  static async open(file: Blob): Promise<VideoReader> {
    if (typeof VideoDecoder === "undefined") throw new VideoError("This browser is too old for video analysis. Update it, or use Chrome or Safari.");
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new VideoError("No video was found in this file.");
      if (!(await track.canDecode())) throw new VideoError(CODEC_HELP);

      const timestamps: number[] = [];
      for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
        timestamps.push(packet.timestamp);
        if (timestamps.length > 60_000) throw new VideoError("This video has too many frames. Trim it to one delivery.");
      }
      timestamps.sort((a, b) => a - b);
      if (timestamps.length < 10) throw new VideoError("The video is too short to analyse.");
      if (timestamps[timestamps.length - 1] - timestamps[0] > UPLOAD.maxSeconds + 0.5) {
        throw new VideoError(`Videos can be at most ${UPLOAD.maxSeconds} seconds. Trim it to one delivery.`);
      }
      const tags = await input.getMetadataTags().catch(() => undefined);
      const info: VideoInfo = {
        width: await track.getDisplayWidth(),
        height: await track.getDisplayHeight(),
        timestamps,
        playbackFps: playbackFps(timestamps),
        codec: await track.getCodec(),
        captureFpsHint: captureFpsFromTags(tags?.raw as Record<string, unknown> | undefined),
      };
      return new VideoReader(input, new VideoSampleSink(track), info);
    } catch (error) {
      input.dispose();
      if (error instanceof VideoError) throw error;
      throw new VideoError("The video could not be read. It may be damaged or in an unsupported format.");
    }
  }

  /**
   * Draw each requested frame (ascending indices) at `width` x `height` and call `visit`.
   * Rotation metadata is applied by the drawing step. The canvas is reused.
   */
  async forEach(
    indices: number[],
    width: number,
    height: number,
    visit: (index: number, canvas: Canvas2D, ctx: ReturnType<typeof context2d>) => Promise<void> | void,
  ): Promise<void> {
    if (!indices.length) return;
    const canvas = makeCanvas(width, height);
    const ctx = context2d(canvas, true);
    const stamps = this.info.timestamps;
    const consecutive = indices.every((v, i) => i === 0 || v === indices[i - 1] + 1);
    try {
      if (consecutive) {
        let next = 0;
        const end = stamps[indices[indices.length - 1]] + 1e-4;
        for await (const sample of this.sink.samples(stamps[indices[0]], end)) {
          try {
            // Match by time, so that a dropped frame cannot shift every later index.
            while (next < indices.length && stamps[indices[next]] < sample.timestamp - 1e-4) next++;
            if (next >= indices.length || stamps[indices[next]] > sample.timestamp + 1e-4) continue;
            ctx.clearRect(0, 0, width, height);
            sample.draw(ctx, 0, 0, width, height);
          } finally {
            sample.close();
          }
          await visit(indices[next++], canvas, ctx);
        }
      } else {
        let i = 0;
        for await (const sample of this.sink.samplesAtTimestamps(indices.map((n) => stamps[n] + 1e-4))) {
          const index = indices[i++];
          if (!sample) continue;
          try {
            ctx.clearRect(0, 0, width, height);
            sample.draw(ctx, 0, 0, width, height);
          } finally {
            sample.close();
          }
          await visit(index, canvas, ctx);
        }
      }
    } catch (error) {
      if (error instanceof VideoError || (error as Error)?.name === "AbortError") throw error;
      throw new VideoError(CODEC_HELP);
    }
  }

  dispose(): void {
    this.input.dispose();
  }
}

/** Size that fits within `maxSide` without enlarging. */
export function fitSize(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}
