/** Still frames for the AI coach: cropped to the bowler, faces pixelated, metadata stripped. */
import * as Comlink from "comlink";
import { COACH_LIMITS } from "../config";
import type { Handle } from "../analysis/workers";
import { boundingBox, centre, type Box, matchPerson } from "../pose/tracking";
import { distance, type Landmark, MIN_VISIBILITY, type PoseFrame } from "../pose/types";
import type { PoseWorker } from "../../workers/pose.worker";
import { context2d, fitSize, makeCanvas, type VideoReader } from "../video/reader";
import type { FrameField } from "./schema";

export interface Still {
  field: FrameField;
  blob: Blob;
  url: string;
}

/** A circle that safely covers one person's face, or null if it cannot be located. */
export function faceCircle(person: Landmark[]): { x: number; y: number; r: number } | null {
  const face = person.slice(0, 11).filter((p) => p.v >= MIN_VISIBILITY);
  if (face.length < 3) return null;
  const x = face.reduce((s, p) => s + p.x, 0) / face.length;
  const y = face.reduce((s, p) => s + p.y, 0) / face.length;
  const box = boundingBox(person);
  const ears = distance(person[7], person[8]);
  const shoulders = distance(person[11], person[12]);
  return { x, y, r: Math.max(ears * 1.2, shoulders * 0.5, (box?.height ?? 0) * 0.1, 6) };
}

function pixelate(canvas: HTMLCanvasElement | OffscreenCanvas, circle: { x: number; y: number; r: number }) {
  const ctx = context2d(canvas);
  const size = Math.ceil(circle.r * 2);
  const small = makeCanvas(6, 6);
  const smallCtx = context2d(small);
  smallCtx.drawImage(canvas, circle.x - circle.r, circle.y - circle.r, size, size, 0, 0, 6, 6);
  ctx.save();
  ctx.beginPath();
  ctx.arc(circle.x, circle.y, circle.r, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, circle.x - circle.r, circle.y - circle.r, size, size);
  ctx.restore();
}

async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= COACH_LIMITS.maxFrameBytes) return blob;
  }
  return null;
}

export async function captureStills(
  reader: VideoReader,
  pose: Handle<PoseWorker>,
  picks: { field: FrameField; frame: number; bowler: PoseFrame }[],
): Promise<Still[]> {
  const usable = picks.filter((p) => p.bowler.landmarks && boundingBox(p.bowler.landmarks));
  if (!usable.length) return [];
  // Look for everyone, so that other faces in the crop are hidden too.
  const frames = [...new Set(usable.map((p) => p.frame))].sort((a, b) => a - b);
  const everyone = await pose.api.scan(frames, "full", Comlink.proxy(() => {}));
  const { width, height } = reader.info;
  const stills: Still[] = [];

  for (const pick of usable) {
    const landmarks = pick.bowler.landmarks!;
    const box = boundingBox(landmarks)!;
    const pad = box.height * 0.22;
    const crop: Box = {
      x: Math.max(0, box.x - pad),
      y: Math.max(0, box.y - pad),
      width: 0,
      height: 0,
    };
    crop.width = Math.min(width, box.x + box.width + pad) - crop.x;
    crop.height = Math.min(height, box.y + box.height + pad) - crop.y;

    const people = everyone[frames.indexOf(pick.frame)];
    const self = matchPerson(people, box);
    const bowlerFaces = [faceCircle(landmarks), self === null ? null : faceCircle(people[self])].filter((c) => c !== null);
    if (!bowlerFaces.length) continue;
    const others = people.filter((p, i) => {
      if (i === self) return false;
      const b = boundingBox(p);
      if (!b) return false;
      const c = centre(b);
      return c.x > crop.x - b.width && c.x < crop.x + crop.width + b.width;
    });
    const otherFaces = others.map(faceCircle);
    // Someone else whose face cannot be located: do not send this picture at all.
    if (otherFaces.some((c) => c === null)) continue;

    const size = fitSize(Math.round(crop.width), Math.round(crop.height), COACH_LIMITS.maxFrameSide);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = context2d(canvas);
    await reader.forEach([pick.frame], width, height, (_i, source) => {
      ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height);
    });
    const kx = size.width / crop.width, ky = size.height / crop.height;
    for (const circle of [...bowlerFaces, ...otherFaces]) {
      pixelate(canvas, { x: (circle!.x - crop.x) * kx, y: (circle!.y - crop.y) * ky, r: circle!.r * kx });
    }
    const blob = await toJpeg(canvas);
    if (blob) stills.push({ field: pick.field, blob, url: URL.createObjectURL(blob) });
  }
  return stills;
}
