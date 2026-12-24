/**
 * Scores the ball detectors on labelled real clips. Run through ml/evaluate.py or
 * `npm run eval`, which evaluates every labelled clip in ml/data/raw.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { test } from "vitest";
import type { BallDetector } from "../../lib/ball/detector";
import { MotionDetector } from "../../lib/ball/motion-detector";
import { proposeFrames } from "../../lib/ball/proposals";
import { fitBallPath, type FrameCandidates } from "../../lib/ball/tracker";

const ROOT = resolve(__dirname, "../..");
const RAW = join(ROOT, "ml/data/raw");
const LABELS = join(ROOT, "ml/data/labels");
const MODEL = join(ROOT, "public/models/ball.onnx");

const clips: string[] = process.env.EVAL_CLIPS
  ? JSON.parse(process.env.EVAL_CLIPS)
  : existsSync(RAW)
    ? readdirSync(RAW).filter((f) => /\.(mp4|mov|webm)$/i.test(f)).map((f) => join(RAW, f))
    : [];

function decode(path: string) {
  const probe = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries",
      "stream=width,height:stream_side_data=rotation:frame=pts_time", "-of", "json", path], { maxBuffer: 1 << 28 }).toString(),
  );
  const stream = probe.streams[0];
  const rotated = Math.abs(stream.side_data_list?.[0]?.rotation ?? 0) % 180 === 90;
  const width = rotated ? stream.height : stream.width, height = rotated ? stream.width : stream.height;
  const times: number[] = probe.frames.map((f: { pts_time: string }) => Number(f.pts_time));
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
    { maxBuffer: 2 ** 31 - 1 });
  const size = width * height * 4;
  const frames = Array.from({ length: Math.floor(raw.length / size) }, (_, i) => ({
    data: new Uint8ClampedArray(raw.buffer, raw.byteOffset + i * size, size),
    width,
    height,
  })) as unknown as ImageData[];
  return { frames, times, width };
}

async function score(detector: BallDetector, path: string, truthArrival: number) {
  const { frames, times, width } = decode(path);
  const window: FrameCandidates[] = [];
  for (let f = 1; f < frames.length - 1; f++) {
    window.push({ frame: f, t: times[f], candidates: await detector.detect(frames[f - 1], frames[f], frames[f + 1]) });
  }
  const proposal = proposeFrames({
    path: fitBallPath(window, width), times, hand: () => null, poseRelease: null,
    ballDiameter: 10, style: "pace", calibration: null, imageWidth: width,
  });
  const usable = proposal.path !== null && proposal.arrivalSeen;
  return { usable, error: usable ? Math.abs(proposal.arrivalFrame - truthArrival) : null };
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

test("score ball detectors on real clips", async () => {
  const labelled = clips.flatMap((path) => {
    const label = join(LABELS, `${basename(path, extname(path))}.json`);
    if (!existsSync(label)) return [];
    const arrival = JSON.parse(readFileSync(label, "utf8")).arrival;
    return typeof arrival === "number" ? [{ path, arrival }] : [];
  });
  if (!labelled.length) {
    console.log("No labelled clips found in ml/data. Nothing to score.");
    return;
  }
  const detectors: [string, BallDetector][] = [["motion", new MotionDetector()]];
  if (existsSync(MODEL)) {
    const { OnnxDetector } = await import("../../lib/ball/onnx-detector");
    const wasm = readFileSync(join(ROOT, "public/wasm/onnx/ort-wasm-simd-threaded.wasm"));
    detectors.push(["onnx", await OnnxDetector.create(readFileSync(MODEL), wasm)]);
  }
  const rows: string[] = [];
  for (const [name, detector] of detectors) {
    const results = [];
    for (const clip of labelled) results.push(await score(detector, clip.path, clip.arrival));
    const errors = results.flatMap((r) => (r.error === null ? [] : [r.error]));
    const share = Math.round((errors.length / results.length) * 100);
    rows.push(`| ${name} | ${labelled.length} | ${errors.length ? median(errors) : "n/a"} | ${share}% |`);
  }
  const table = `\n## Detector scores, ${new Date().toISOString().slice(0, 10)}\n\n| Detector | Clips | Median arrival-frame error | Usable path |\n|---|---|---|---|\n${rows.join("\n")}\n`;
  console.log(table);
  appendFileSync(join(ROOT, "docs/ACCURACY.md"), table);
});
