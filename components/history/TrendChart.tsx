"use client";

/** Speed over saved deliveries of one style. One series per chart, so no legend is needed. */
import { useState } from "react";
import type { Delivery } from "@/lib/storage/db";

const W = 340, H = 180, LEFT = 38, RIGHT = 12, TOP = 10, BOTTOM = 22;
const SERIES = "#8ecae6";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function TrendChart({ title, deliveries }: { title: string; deliveries: Delivery[] }) {
  const [active, setActive] = useState<number | null>(null);
  const low = Math.floor((Math.min(...deliveries.map((d) => d.speed.lowKmh)) - 2) / 10) * 10;
  const high = Math.ceil((Math.max(...deliveries.map((d) => d.speed.highKmh)) + 2) / 10) * 10;
  const x = (i: number) => (deliveries.length === 1 ? (LEFT + W - RIGHT) / 2 : LEFT + 8 + (i * (W - LEFT - RIGHT - 16)) / (deliveries.length - 1));
  const y = (v: number) => TOP + ((high - v) / (high - low)) * (H - TOP - BOTTOM);
  const step = Math.max(10, Math.ceil((high - low) / 40) * 10);
  const ticks: number[] = [];
  for (let v = low; v <= high; v += step) ticks.push(v);
  const shown = deliveries[active ?? deliveries.length - 1];

  return (
    <figure className="panel">
      <figcaption className="font-bold">{title}: speed in km/h, oldest first</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="group" aria-label={`${title} speed trend, ${deliveries.length} deliveries`}
        onPointerLeave={() => setActive(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke="#ffffff1f" />
            <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#bccbbd">
              {v}
            </text>
          </g>
        ))}
        {deliveries.map((d, i) => (
          // The vertical line is the range of each estimate.
          <line key={d.id} x1={x(i)} x2={x(i)} y1={y(d.speed.highKmh)} y2={y(d.speed.lowKmh)} stroke={SERIES} strokeOpacity="0.45"
            strokeWidth="3" strokeLinecap="round" />
        ))}
        <polyline fill="none" stroke={SERIES} strokeWidth="2" points={deliveries.map((d, i) => `${x(i)},${y(d.speed.kmh)}`).join(" ")} />
        {deliveries.map((d, i) => (
          <g key={d.id}>
            <circle cx={x(i)} cy={y(d.speed.kmh)} r={active === i ? 6 : 4} fill={SERIES} stroke="#17352a" strokeWidth="2" />
            <circle cx={x(i)} cy={y(d.speed.kmh)} r="12" fill="transparent" tabIndex={0} role="img"
              aria-label={`${day(d.createdAt)}: ${d.speed.kmh.toFixed(1)} km/h`}
              onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} onFocus={() => setActive(i)} />
          </g>
        ))}
        <text x={LEFT} y={H - 6} fontSize="11" fill="#bccbbd">
          {day(deliveries[0].createdAt)}
        </text>
        {deliveries.length > 1 && (
          <text x={W - RIGHT} y={H - 6} fontSize="11" fill="#bccbbd" textAnchor="end">
            {day(deliveries[deliveries.length - 1].createdAt)}
          </text>
        )}
      </svg>
      <p className="text-sm tabular-nums" aria-live="polite">
        {day(shown.createdAt)}: {shown.speed.kmh.toFixed(1)} km/h (range {shown.speed.lowKmh.toFixed(1)}–{shown.speed.highKmh.toFixed(1)})
      </p>
    </figure>
  );
}
