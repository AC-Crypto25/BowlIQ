"use client";

/** Slow replay of the delivery with the skeleton and ball path drawn on top. */
import { useEffect, useRef, useState } from "react";
import { type BallPath, positionOn } from "@/lib/ball/tracker";
import { type PoseFrame, MIN_VISIBILITY } from "@/lib/pose/types";
import { fitSize, type VideoReader } from "@/lib/video/reader";

const BONES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24],
  [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32],
] as const;

export function Replay(props: {
  reader: VideoReader;
  start: number;
  end: number;
  times: number[];
  dense: PoseFrame[];
  path: BallPath | null;
}) {
  const { reader, start, end, times, dense, path } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [frames, setFrames] = useState<{ index: number; image: ImageBitmap }[]>([]);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const size = fitSize(reader.info.width, reader.info.height, 640);

  useEffect(() => {
    let live = true;
    const loaded: { index: number; image: ImageBitmap }[] = [];
    let from = start, to = end;
    while (from > 0 && times[start] - times[from] < 0.6) from--;
    while (to < times.length - 1 && times[to] - times[end] < 0.45) to++;
    // At most 90 small bitmaps, to stay well within a phone's memory.
    const step = Math.max(1, Math.ceil((to - from + 1) / 90));
    const wanted: number[] = [];
    for (let i = from; i <= to; i += step) wanted.push(i);
    const target = fitSize(reader.info.width, reader.info.height, 640);
    reader
      .forEach(wanted, target.width, target.height, async (index, source) => {
        if (live) loaded.push({ index, image: await createImageBitmap(source) });
      })
      .then(() => {
        if (live) setFrames(loaded);
      })
      .catch(() => {});
    return () => {
      live = false;
      setFrames([]);
      setPosition(0);
      loaded.forEach((f) => f.image.close());
    };
  }, [reader, start, end, times]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const timer = setInterval(() => setPosition((p) => (p + 1) % frames.length), 80);
    return () => clearInterval(timer);
  }, [playing, frames.length]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    const current = frames[position];
    if (!ctx || !current || !current.image.width) return;
    ctx.drawImage(current.image, 0, 0);
    const k = size.scale;
    const pose = dense.find((f) => f.frame === current.index)?.landmarks;
    if (pose) {
      ctx.strokeStyle = "#f5f1e6";
      ctx.lineWidth = 2;
      for (const [a, b] of BONES) {
        const p = pose[a], q = pose[b];
        if (p.v < MIN_VISIBILITY || q.v < MIN_VISIBILITY) continue;
        ctx.beginPath();
        ctx.moveTo(p.x * k, p.y * k);
        ctx.lineTo(q.x * k, q.y * k);
        ctx.stroke();
      }
    }
    if (path && current.index >= start) {
      const last = Math.min(current.index, end, path.points[path.points.length - 1].frame);
      ctx.strokeStyle = "#ff4d5e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let f = start; f <= last; f++) {
        const p = positionOn(path, times[f]);
        if (f === start) ctx.moveTo(p.x * k, p.y * k);
        else ctx.lineTo(p.x * k, p.y * k);
      }
      ctx.stroke();
      if (path.bounce && last >= path.bounce.frame) {
        ctx.beginPath();
        ctx.arc(path.bounce.x * k, path.bounce.y * k, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }, [frames, position, dense, path, start, end, times, size.scale]);

  const index = frames[position]?.index;
  const label = index === undefined ? "" : index === start ? "Release" : index === end ? "Arrival" : `Frame ${index}`;

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvas}
        width={size.width}
        height={size.height}
        role="img"
        aria-label={`Replay of the delivery with the body outline${path ? " and ball path" : ""}. ${label}`}
        className="max-h-[60vh] w-full rounded-lg bg-black object-contain"
      />
      {frames.length === 0 ? (
        <p role="status">Preparing the replay…</p>
      ) : (
        <div className="flex items-center gap-2">
          <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
            {playing ? "Pause" : "Play"}
          </button>
          <input type="range" className="flex-1" min={0} max={frames.length - 1} value={position} aria-label="Replay position"
            onChange={(e) => {
              setPlaying(false);
              setPosition(Number(e.target.value));
            }} />
          <span className="w-20 text-right text-sm tabular-nums">{label}</span>
        </div>
      )}
    </div>
  );
}
