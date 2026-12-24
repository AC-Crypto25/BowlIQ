import type { CoachReport } from "@/lib/coach/schema";

export function ReportView({ report, mode }: { report: CoachReport; mode: "rules" | "ai" }) {
  return (
    <div className="flex flex-col gap-3" data-testid="report">
      <p className="text-sm font-semibold text-muted">{mode === "ai" ? "AI coach (Gemini)" : "Quick feedback"}</p>
      <p>{report.summary}</p>
      {report.priorities.length > 0 && (
        <ol className="flex flex-col gap-3">
          {report.priorities.map((p, i) => (
            <li key={i} className="rounded-lg border border-line p-3">
              <h3>
                {i + 1}. {p.title}
              </h3>
              <p className="text-sm text-muted">{p.evidence}</p>
              <p className="mt-1">{p.whyItMatters}</p>
              <p className="mt-1">
                <strong>Cue:</strong> {p.cue}
              </p>
              <p>
                <strong>Drill:</strong> {p.drill}
              </p>
              <p className="mt-1 text-sm text-muted">Evidence behind this advice: {p.confidence}</p>
            </li>
          ))}
        </ol>
      )}
      {report.strengths.map((s, i) => (
        <div key={i} className="rounded-lg border border-line p-3">
          <h3>Going well: {s.title}</h3>
          <p className="text-sm text-muted">{s.evidence}</p>
        </div>
      ))}
      {report.cannotTell.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1">What this video could not show</summary>
          <ul className="list-disc pl-5 text-sm">
            {report.cannotTell.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
