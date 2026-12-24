"use client";

/** A video frame with zoom, pan, tappable points and draggable markers, in source pixels. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Point } from "@/lib/types";

export interface Marker {
  id: string;
  point: Point;
  label: string;
  color?: string;
  draggable?: boolean;
}

export interface Outline {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
}

interface Props {
  image: ImageBitmap | null;
  width: number;
  height: number;
  description: string;
  markers?: Marker[];
  lines?: [Point, Point][];
  boxes?: Outline[];
  onTap?: (point: Point) => void;
  onDrag?: (id: string, point: Point) => void;
}

interface View {
  zoom: number;
  cx: number;
  cy: number;
}

export function FrameView({ image, width, height, description, markers = [], lines = [], boxes = [], onTap, onDrag }: Props) {
  const wrapper = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 320, h: 180 });
  const [view, setView] = useState<View>({ zoom: 1, cx: width / 2, cy: height / 2 });
  const last = useRef<Point>({ x: width / 2, y: height / 2 });
  const gesture = useRef<{ startX: number; startY: number; view: View; marker: string | null; moved: boolean } | null>(null);

  useEffect(() => {
    const element = wrapper.current;
    if (!element) return;
    const measure = () => {
      const w = element.clientWidth || 320;
      const h = Math.min((w * height) / width, window.innerHeight * 0.62);
      setSize({ w, h: Math.round(h) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height]);

  const scale = Math.min(size.w / width, size.h / height) * view.zoom;
  const clamp = useCallback(
    (v: View): View => {
      const s = Math.min(size.w / width, size.h / height) * v.zoom;
      const axis = (c: number, extent: number, shown: number) =>
        shown >= extent ? extent / 2 : Math.min(extent - shown / 2, Math.max(shown / 2, c));
      return { zoom: v.zoom, cx: axis(v.cx, width, size.w / s), cy: axis(v.cy, height, size.h / s) };
    },
    [size, width, height],
  );
  const shown = clamp(view);
  const toScreen = (p: Point) => ({ x: (p.x - shown.cx) * scale + size.w / 2, y: (p.y - shown.cy) * scale + size.h / 2 });
  const toSource = (x: number, y: number) => ({
    x: Math.min(width, Math.max(0, (x - size.w / 2) / scale + shown.cx)),
    y: Math.min(height, Math.max(0, (y - size.h / 2) / scale + shown.cy)),
  });

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    element.width = Math.round(size.w * ratio);
    element.height = Math.round(size.h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, size.w, size.h);
    const origin = toScreen({ x: 0, y: 0 });
    if (image) {
      ctx.imageSmoothingEnabled = view.zoom < 3;
      ctx.drawImage(image, origin.x, origin.y, width * scale, height * scale);
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#f3cb75";
    for (const [a, b] of lines) {
      const p = toScreen(a), q = toScreen(b);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    ctx.font = "600 13px system-ui, sans-serif";
    const tag = (text: string, x: number, y: number) => {
      const w = ctx.measureText(text).width + 8;
      const tx = Math.max(2, Math.min(size.w - w - 2, x));
      const ty = Math.max(18, Math.min(size.h - 4, y));
      ctx.fillStyle = "#000c";
      ctx.fillRect(tx, ty - 14, w, 18);
      ctx.fillStyle = "#fff";
      ctx.fillText(text, tx + 4, ty);
    };
    for (const box of boxes) {
      const p = toScreen(box);
      ctx.strokeStyle = "#f3cb75";
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x, p.y, box.width * scale, box.height * scale);
      tag(box.label, p.x, p.y - 6);
    }
    for (const marker of markers) {
      const p = toScreen(marker.point);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 4;
      for (const pass of [0, 1]) {
        if (pass) {
          ctx.strokeStyle = marker.color ?? "#fff";
          ctx.lineWidth = 2;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.moveTo(p.x - 15, p.y);
        ctx.lineTo(p.x - 4, p.y);
        ctx.moveTo(p.x + 4, p.y);
        ctx.lineTo(p.x + 15, p.y);
        ctx.moveTo(p.x, p.y - 15);
        ctx.lineTo(p.x, p.y - 4);
        ctx.moveTo(p.x, p.y + 4);
        ctx.lineTo(p.x, p.y + 15);
        ctx.stroke();
      }
      tag(marker.label, p.x + 12, p.y - 10);
    }
  });

  const local = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const zoomTo = (zoom: number) => {
    const z = Math.min(8, Math.max(1, zoom));
    setView(clamp({ zoom: z, cx: last.current.x, cy: last.current.y }));
  };

  const interactive = !!onDrag && markers.some((m) => m.draggable);

  return (
    <div ref={wrapper} className="w-full">
      <canvas
        ref={canvas}
        role="img"
        aria-label={description}
        className="block w-full rounded-lg"
        style={{ height: size.h, touchAction: view.zoom > 1 || interactive ? "none" : "pan-y" }}
        onPointerDown={(e) => {
          const at = local(e);
          const hit = markers.find((m) => {
            const p = toScreen(m.point);
            return m.draggable && Math.hypot(p.x - at.x, p.y - at.y) < 24;
          });
          gesture.current = { startX: at.x, startY: at.y, view: shown, marker: hit?.id ?? null, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g) return;
          const at = local(e);
          if (Math.hypot(at.x - g.startX, at.y - g.startY) > 6) g.moved = true;
          if (!g.moved) return;
          if (g.marker) onDrag?.(g.marker, toSource(at.x, at.y));
          else if (g.view.zoom > 1) {
            setView(clamp({ zoom: g.view.zoom, cx: g.view.cx - (at.x - g.startX) / scale, cy: g.view.cy - (at.y - g.startY) / scale }));
          }
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          gesture.current = null;
          if (!g || g.moved) return;
          const at = local(e);
          const point = toSource(at.x, at.y);
          last.current = point;
          onTap?.(point);
        }}
        onPointerCancel={() => (gesture.current = null)}
      />
      <div className="mt-2 flex items-center gap-2" role="group" aria-label="Zoom">
        <button type="button" className="btn" onClick={() => zoomTo(view.zoom / 1.6)} disabled={view.zoom <= 1}>
          Zoom out
        </button>
        <button type="button" className="btn" onClick={() => zoomTo(view.zoom * 1.6)} disabled={view.zoom >= 8}>
          Zoom in
        </button>
        <span className="text-sm text-muted" aria-live="polite">
          {view.zoom > 1 ? `${view.zoom.toFixed(1)}×. Drag to move.` : ""}
        </span>
      </div>
    </div>
  );
}
