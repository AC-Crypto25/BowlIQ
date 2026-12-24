/** MediaPipe Pose Landmarker, fed by its own frame reader. */
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import * as Comlink from "comlink";
import { boundingBox, type Box, expandBox, matchPerson } from "../lib/pose/tracking";
import type { Landmark } from "../lib/pose/types";
import { context2d, fitSize, makeCanvas, VideoReader } from "../lib/video/reader";

export type ModelSize = "lite" | "full";

let reader: VideoReader | null = null;
let landmarker: PoseLandmarker | null = null;
let loaded = "";

/** A GPU emulated in software is far slower than the CPU path. */
function hasRealGpu(): boolean {
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return !/swiftshader|llvmpipe|software/i.test(renderer);
}

async function load(size: ModelSize, people: number) {
  if (loaded === `${size}:${people}`) return;
  landmarker?.close();
  landmarker = null;
  // Not the ES module build: Next bundles workers as classic scripts.
  const vision = await FilesetResolver.forVisionTasks(`${self.location.origin}/wasm/mediapipe`);
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: `${self.location.origin}/models/pose_landmarker_${size}.task`, delegate },
    canvas: new OffscreenCanvas(1, 1),
    runningMode: "IMAGE" as const,
    numPoses: people,
  });
  try {
    landmarker = await PoseLandmarker.createFromOptions(vision, options(hasRealGpu() ? "GPU" : "CPU"));
  } catch {
    landmarker = await PoseLandmarker.createFromOptions(vision, options("CPU"));
  }
  loaded = `${size}:${people}`;
}

/** Landmarks in source-video pixels for everyone found in `source`, which shows `region`. */
function detect(source: OffscreenCanvas, region: Box): Landmark[][] {
  const result = landmarker!.detect(source);
  return result.landmarks.map((person) =>
    person.map((p) => ({ x: region.x + p.x * region.width, y: region.y + p.y * region.height, v: p.visibility ?? 0 })),
  );
}

const api = {
  async open(file: Blob) {
    reader?.dispose();
    reader = await VideoReader.open(file);
  },

  /** Everyone visible in the whole frame, for each sampled frame. */
  async scan(frames: number[], size: ModelSize, progress: (done: number) => void): Promise<Landmark[][][]> {
    await load(size, 4);
    const { width, height } = reader!.info;
    const work = fitSize(width, height, 1280);
    const out: Landmark[][][] = frames.map(() => []);
    let done = 0;
    await reader!.forEach(frames, work.width, work.height, (index, canvas) => {
      out[frames.indexOf(index)] = detect(canvas as OffscreenCanvas, { x: 0, y: 0, width, height });
      progress(++done / frames.length);
    });
    return out;
  },

  /** One person per frame, searched in a crop around where they are expected. */
  async follow(
    frames: number[],
    boxes: Box[],
    size: ModelSize,
    progress: (done: number) => void,
  ): Promise<{ frame: number; landmarks: Landmark[] | null }[]> {
    await load(size, 2);
    const { width, height } = reader!.info;
    const full = makeCanvas(width, height) as OffscreenCanvas;
    const fullCtx = context2d(full);
    const crop = new OffscreenCanvas(1, 1);
    const cropCtx = context2d(crop);
    const out: { frame: number; landmarks: Landmark[] | null }[] = [];
    let previous: Box | null = null;
    await reader!.forEach(frames, width, height, (index, canvas) => {
      const i = frames.indexOf(index);
      fullCtx.drawImage(canvas, 0, 0);
      const expected = boxes[i];
      // Cover both where the coarse pass put them and where they were a frame ago.
      const union: Box = previous
        ? {
            x: Math.min(previous.x, expected.x),
            y: Math.min(previous.y, expected.y),
            width: Math.max(previous.x + previous.width, expected.x + expected.width) - Math.min(previous.x, expected.x),
            height: Math.max(previous.y + previous.height, expected.y + expected.height) - Math.min(previous.y, expected.y),
          }
        : expected;
      const region = expandBox(union, width, height);
      const scaled = fitSize(region.width, region.height, 640);
      crop.width = Math.max(1, scaled.width);
      crop.height = Math.max(1, scaled.height);
      cropCtx.drawImage(full, region.x, region.y, region.width, region.height, 0, 0, crop.width, crop.height);
      const people = detect(crop, region);
      const match = matchPerson(people, previous ?? expected) ?? matchPerson(people, expected);
      const landmarks = match === null ? null : people[match];
      previous = landmarks ? boundingBox(landmarks) : null;
      out.push({ frame: index, landmarks });
      progress(out.length / frames.length);
    });
    return out;
  },
};

export type PoseWorker = typeof api;
Comlink.expose(api);
