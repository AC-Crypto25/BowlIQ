import type { DeliveryResult, FrameChoice } from "@/lib/analysis/result";
import { SPEED } from "@/lib/config";
import { MPH_PER_MS } from "@/lib/physics/speed";
import type { Setup } from "@/lib/types";

export function Working({ result, choice, setup }: { result: DeliveryResult; choice: FrameChoice; setup: Setup }) {
  if (!result.speed.ok) return null;
  const s = result.speed.result;
  const t = result.elapsedS;
  const d = result.distance.distanceM;
  const e = result.distance.errorM;
  const rows: [string, string][] = [
    ["Release frame (F1)", String(choice.start)],
    ["Arrival frame (F2)", String(choice.end)],
    ["Frames between (n = F2 − F1)", String(result.frames)],
    setup.slowMotion
      ? ["Time (t = n ÷ capture FPS)", `${result.frames} ÷ ${setup.captureFps} = ${t.toFixed(4)} s`]
      : ["Time (from the frame timestamps)", `${t.toFixed(4)} s (${(result.frames / t).toFixed(2)} FPS)`],
    [
      result.distance.source === "marked" ? "Distance (from your pitch marks)" : "Distance (default: pitch length − 1.62 m)",
      `${d.toFixed(2)} m (${(d / 0.9144).toFixed(2)} yd)`,
    ],
    ["Speed (v = d ÷ t)", `${d.toFixed(2)} ÷ ${t.toFixed(4)} = ${s.ms.toFixed(2)} m/s`],
    ["km/h (v × 3.6)", s.kmh.toFixed(1)],
    ["mph (v × " + MPH_PER_MS + ")", s.mph.toFixed(1)],
    ["Low (d − " + e + " over t + one frame)", `${s.lowKmh.toFixed(1)} km/h`],
    ["High (d + " + e + " over t − one frame)", `${s.highKmh.toFixed(1)} km/h`],
  ];
  return (
    <section className="panel">
      <h2>Working</h2>
      <dl className="mt-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap justify-between gap-x-3 border-b border-line py-1.5">
            <dt>{k}</dt>
            <dd className="font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {result.distance.source === "default" && result.distance.note && <p className="notice mt-2">{result.distance.note}</p>}
      <p className="mt-2 text-sm text-muted">
        The range allows one frame of timing error and {e === SPEED.errorMarkedM ? "0.25" : "0.5"} m of distance error.
      </p>
    </section>
  );
}
