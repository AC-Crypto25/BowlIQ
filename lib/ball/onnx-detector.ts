/**
 * Detector B: a small TrackNet-style U-Net. Input is three stacked RGB frames for one
 * 960x540 tile (1 x 9 x 540 x 960), output a heatmap of the ball centre. See ml/.
 */
import type * as Ort from "onnxruntime-web";
import type { BallCandidate, BallDetector } from "./detector";

export const TILE_WIDTH = 960;
export const TILE_HEIGHT = 540;
const THRESHOLD = 0.4;

export function tileOrigins(size: number, tile: number): number[] {
  if (size <= tile) return [0];
  const count = Math.ceil((size - 32) / (tile - 32));
  return Array.from({ length: count }, (_, i) => Math.round((i * (size - tile)) / (count - 1)));
}

export function peaks(heat: Float32Array, width: number, height: number): BallCandidate[] {
  const out: BallCandidate[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const v = heat[y * width + x];
      if (v < THRESHOLD) continue;
      if (v < heat[y * width + x - 1] || v <= heat[y * width + x + 1]) continue;
      if (v < heat[(y - 1) * width + x] || v <= heat[(y + 1) * width + x]) continue;
      out.push({ x, y, score: v });
    }
  }
  return out;
}

export class OnnxDetector implements BallDetector {
  private constructor(
    private ort: typeof Ort,
    private session: Ort.InferenceSession,
  ) {}

  /** URLs in the browser. Node cannot fetch local files, so it passes their contents. */
  static async create(
    model: string | Uint8Array = "/models/ball.onnx",
    wasm: string | Uint8Array = "/wasm/onnx/",
  ): Promise<OnnxDetector> {
    const ort = (await import("onnxruntime-web/wasm")) as unknown as typeof Ort;
    if (typeof wasm === "string") ort.env.wasm.wasmPaths = wasm;
    else {
      ort.env.wasm.wasmBinary = wasm;
      // Threads would make the runtime fetch a local script, which Node cannot do.
      ort.env.wasm.numThreads = 1;
    }
    const options = { executionProviders: ["wasm"] };
    // create() accepts either form, but its overloads do not take the union.
    const session = await ort.InferenceSession.create(model as string, options);
    return new OnnxDetector(ort, session);
  }

  async detect(prev: ImageData, current: ImageData, next: ImageData): Promise<BallCandidate[]> {
    const found: BallCandidate[] = [];
    const plane = TILE_WIDTH * TILE_HEIGHT;
    const input = new Float32Array(9 * plane);
    for (const top of tileOrigins(current.height, TILE_HEIGHT)) {
      for (const left of tileOrigins(current.width, TILE_WIDTH)) {
        input.fill(0);
        [prev, current, next].forEach((image, f) => {
          for (let y = 0; y < Math.min(TILE_HEIGHT, image.height); y++) {
            for (let x = 0; x < Math.min(TILE_WIDTH, image.width); x++) {
              const src = ((top + y) * image.width + left + x) * 4;
              for (let c = 0; c < 3; c++) input[(f * 3 + c) * plane + y * TILE_WIDTH + x] = image.data[src + c] / 255;
            }
          }
        });
        const tensor = new this.ort.Tensor("float32", input, [1, 9, TILE_HEIGHT, TILE_WIDTH]);
        const output = await this.session.run({ [this.session.inputNames[0]]: tensor });
        const heat = output[this.session.outputNames[0]].data as Float32Array;
        for (const peak of peaks(heat, TILE_WIDTH, TILE_HEIGHT)) {
          found.push({ ...peak, x: peak.x + left, y: peak.y + top });
        }
      }
    }
    // Overlapping tiles can report the same ball twice.
    const unique: BallCandidate[] = [];
    for (const c of found.sort((a, b) => b.score - a.score)) {
      if (!unique.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 8)) unique.push(c);
    }
    return unique.slice(0, 10);
  }
}
