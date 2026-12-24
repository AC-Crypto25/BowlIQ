// Puts the WASM runtimes and pose models under public/ so the site needs no CDN.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function copy(from, to, files) {
  mkdirSync(join(root, to), { recursive: true });
  for (const file of files) copyFileSync(join(root, from, file), join(root, to, file));
}

copy("node_modules/@mediapipe/tasks-vision/wasm", "public/wasm/mediapipe", [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_module_internal.js",
  "vision_wasm_module_internal.wasm",
]);
copy("node_modules/onnxruntime-web/dist", "public/wasm/onnx", ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]);

mkdirSync(join(root, "public/models"), { recursive: true });
for (const size of ["lite", "full"]) {
  const path = join(root, `public/models/pose_landmarker_${size}.task`);
  if (existsSync(path)) continue;
  const url = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${size}/float16/latest/pose_landmarker_${size}.task`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url}: ${response.status}`);
  writeFileSync(path, Buffer.from(await response.arrayBuffer()));
}
