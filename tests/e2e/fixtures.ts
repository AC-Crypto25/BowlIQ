/** Encodes synthetic clips into real video files with ffmpeg, for the browser tests. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { type ClipOptions, makeClip } from "../fixtures/synth";

export const DIR = join(__dirname, "..", "fixtures", "generated");

function encode(name: string, options: ClipOptions, fps: number, codec: string[]) {
  const path = join(DIR, name);
  if (existsSync(path)) return;
  const clip = makeClip(options);
  const { width, height } = clip.frames[0];
  execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${width}x${height}`, "-r", String(fps), "-i", "-", ...codec, path],
    { input: Buffer.concat(clip.frames.map((f) => Buffer.from(f.data.buffer))) },
  );
}

export const TRUTH = makeClip({ seed: 1 });

export default function setup() {
  mkdirSync(DIR, { recursive: true });
  const vp9 = ["-c:v", "libvpx-vp9", "-crf", "18", "-b:v", "0", "-pix_fmt", "yuv420p"];
  encode("delivery.webm", { seed: 1 }, 60, vp9);
  encode("delivery.mp4", { seed: 1 }, 60, ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p"]);
  // MP4 keeps exact 1/60 s timestamps, which the worked speed example relies on.
  encode("noball.mp4", { seed: 2, noBall: true }, 60, ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p"]);
  // The same delivery saved at 30 FPS, as a phone saves slow motion.
  encode("slowmo.webm", { seed: 1 }, 30, vp9);
  // Rotation stored as metadata, as phones do when held upright.
  const rotated = join(DIR, "rotated.mp4");
  if (!existsSync(rotated)) {
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-display_rotation", "90", "-i", join(DIR, "delivery.mp4"), "-c", "copy", rotated]);
  }
  encode("hevc.mp4", { seed: 1 }, 60, ["-c:v", "libx265", "-pix_fmt", "yuv420p", "-tag:v", "hvc1", "-x265-params", "log-level=none"]);
}
