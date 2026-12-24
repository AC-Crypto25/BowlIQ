import { formatMetric, METRIC_INFO, METRIC_KEYS, type Metrics, REASON_TEXT } from "@/lib/pose/metrics";

export function Measurements({ metrics }: { metrics: Metrics }) {
  return (
    <section className="panel">
      <h2>Body measurements</h2>
      <p className="text-sm text-muted">Rough 2D estimates from one camera. Angles are rounded to 5°.</p>
      <dl className="mt-2 divide-y divide-line">
        {METRIC_KEYS.map((key) => {
          const m = metrics[key];
          return (
            <div key={key} className="py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="font-semibold">{METRIC_INFO[key].label}</dt>
                <dd className={m.value === null ? "text-muted" : "text-lg font-bold tabular-nums"}>{formatMetric(m)}</dd>
              </div>
              <p className="text-sm text-muted">{m.value === null && m.reason ? REASON_TEXT[m.reason] : METRIC_INFO[key].help}</p>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
