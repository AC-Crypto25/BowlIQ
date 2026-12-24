"use client";

/** The user chooses the coaching mode each time. Nothing is sent without consent. */
import { useEffect, useRef, useState } from "react";
import { requestCoach } from "@/lib/coach/client";
import type { Still } from "@/lib/coach/frames";
import { quickFeedback, type RuleContext } from "@/lib/coach/rules";
import type { CoachInput, CoachReport } from "@/lib/coach/schema";
import { ReportView } from "./ReportView";

export interface Chosen {
  mode: "rules" | "ai";
  report: CoachReport;
}

const FRAME_NAMES = { bfc: "Back-foot contact", ffc: "Front-foot contact", release: "Release", followThrough: "Follow-through" };

export function Feedback(props: {
  aiEnabled: boolean;
  context: RuleContext;
  input: CoachInput;
  stills: () => Promise<Still[]>;
  chosen: Chosen | null;
  onChosen: (chosen: Chosen) => void;
}) {
  const [consent, setConsent] = useState<Still[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    if (consent) panel.current?.focus();
  }, [consent]);

  const quick = () => {
    setConsent(null);
    setError(null);
    props.onChosen({ mode: "rules", report: quickFeedback(props.context) });
  };

  const askAi = async () => {
    setError(null);
    setBusy("Preparing the pictures on your device…");
    let stills: Still[] = [];
    try {
      stills = await props.stills();
    } catch {
      // Measurements can still be sent without pictures.
    }
    urls.current.push(...stills.map((s) => s.url));
    setBusy(null);
    setConsent(stills);
  };

  const send = async (stills: Still[]) => {
    setConsent(null);
    setBusy("Asking the AI coach…");
    try {
      props.onChosen({ mode: "ai", report: await requestCoach(props.input, stills) });
    } catch (e) {
      setError(`${(e as Error).message} Here is Quick feedback instead.`);
      props.onChosen({ mode: "rules", report: quickFeedback(props.context) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel flex flex-col gap-3" aria-labelledby="feedback-title">
      <h2 id="feedback-title">Feedback</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`btn flex-1 ${props.chosen ? "" : "btn-primary"}`} onClick={quick} disabled={!!busy}>
          Quick feedback
        </button>
        {props.aiEnabled && (
          <button type="button" className={`btn flex-1 ${props.chosen ? "" : "btn-primary"}`} onClick={askAi} disabled={!!busy}>
            AI coach
          </button>
        )}
      </div>
      <p className="text-sm text-muted">
        Quick feedback stays on your device.
        {props.aiEnabled ? " The AI coach sends data to Google's Gemini, after you agree." : ""}
      </p>

      {consent && (
        <div ref={panel} tabIndex={-1} role="group" aria-label="Consent for the AI coach" className="rounded-lg border border-warn p-3">
          <h3>Send this to the AI coach?</h3>
          <p className="mt-1">
            Your measurements go through our server to Google&apos;s Gemini.{" "}
            {consent.length
              ? "These are the exact pictures that would go with them. Check that faces are hidden."
              : "No picture could be prepared with faces safely hidden, so only measurements would be sent."}
          </p>
          <div className="my-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {consent.map((s) => (
              <figure key={s.field}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.url} alt={`${FRAME_NAMES[s.field]}, face pixelated`} className="w-full rounded" />
                <figcaption className="text-xs">{FRAME_NAMES[s.field]}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            {consent.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={() => send(consent)}>
                I agree: send measurements and {consent.length} picture{consent.length > 1 ? "s" : ""}
              </button>
            )}
            <button type="button" className="btn" onClick={() => send([])}>
              Send measurements only
            </button>
            <button type="button" className="btn" onClick={() => setConsent(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {busy && <p role="status">{busy}</p>}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {props.chosen && <ReportView report={props.chosen.report} mode={props.chosen.mode} />}
      <p className="text-sm text-muted">
        Stop if bowling hurts, and see a qualified professional. This is not medical advice.
      </p>
    </section>
  );
}
