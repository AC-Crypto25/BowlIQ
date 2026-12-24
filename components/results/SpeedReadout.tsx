import { ConfidenceBadge } from "@/components/ui/ConfidenceBadge";
import type { DeliveryResult } from "@/lib/analysis/result";

export function SpeedReadout({ result, compact = false }: { result: DeliveryResult; compact?: boolean }) {
  const { speed } = result;
  if (!speed.ok) {
    return (
      <p role="status" className="notice">
        {speed.reason}
      </p>
    );
  }
  if (!result.showSpeed) {
    return (
      <p role="status" className="notice">
        The automatic frames are not reliable for this video. Check both and confirm each to see the speed.
      </p>
    );
  }
  const s = speed.result;
  return (
    <div role="status" aria-live="polite">
      <p className="text-sm font-semibold text-muted">Average speed to the batter</p>
      <p className={compact ? "text-4xl font-extrabold tabular-nums" : "text-7xl font-extrabold tabular-nums"} data-testid="speed">
        {s.kmh.toFixed(1)}
        <span className="ml-2 text-2xl font-bold">km/h</span>
      </p>
      <p className="tabular-nums" data-testid="range">
        Range {s.lowKmh.toFixed(1)}–{s.highKmh.toFixed(1)} km/h
      </p>
      <p className="text-muted tabular-nums">
        {s.mph.toFixed(1)} mph · {s.ms.toFixed(1)} m/s
      </p>
      {!compact && (
        <p className="mt-1 text-sm text-muted">Broadcast speed guns measure at release, so they usually read higher.</p>
      )}
      <p className="mt-2">
        <ConfidenceBadge level={result.confidence} />
      </p>
      {!s.plausible && (
        <p className="notice mt-2">
          This is outside 30–165 km/h, so one of the frames is probably wrong. Please check them. The number is not
          adjusted.
        </p>
      )}
    </div>
  );
}
