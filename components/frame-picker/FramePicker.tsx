"use client";

/** Choose F1 and F2 frame by frame, with the speed updating as you go. */
import { useState } from "react";
import { SpeedReadout } from "@/components/results/SpeedReadout";
import { ConfidenceBadge } from "@/components/ui/ConfidenceBadge";
import type { Proposal } from "@/lib/ball/proposals";
import type { DeliveryResult, FrameChoice } from "@/lib/analysis/result";
import type { Point } from "@/lib/types";
import type { VideoReader } from "@/lib/video/reader";
import { FrameView } from "./FrameView";
import { useFrame } from "./useFrame";

type Which = "start" | "end";

const INFO: Record<Which, { tab: string; help: string }> = {
  start: { tab: "Release (F1)", help: "The first frame with clear space between the hand and the ball." },
  end: { tab: "Arrival (F2)", help: "The frame where the ball reaches the popping crease, bat or stumps." },
};

const ARRIVAL_SOURCE = {
  crease: "where the ball crosses the marked crease",
  impact: "where the ball changes direction sharply",
  "path-end": "where the tracked ball path ends",
  estimate: "only a rough starting point",
};

export function FramePicker(props: {
  reader: VideoReader;
  choice: FrameChoice;
  proposal: Proposal;
  result: DeliveryResult;
  times: number[];
  ball: (frame: number) => Point | null;
  onChange: (choice: FrameChoice) => void;
  onDone: () => void;
}) {
  const { reader, choice, proposal, result } = props;
  const [which, setWhich] = useState<Which>("start");
  const frame = choice[which];
  const last = reader.info.timestamps.length - 1;
  const { image, error, stale } = useFrame(reader, frame);
  const ball = props.ball(frame);

  const move = (to: number) => {
    const value = Math.min(last, Math.max(0, to));
    if (value === frame) return;
    // A confirmed frame stays confirmed while it is fine-tuned, so the speed updates live.
    props.onChange({ ...choice, [which]: value, adjusted: true });
  };

  const confirmed = which === "start" ? choice.startConfirmed : choice.endConfirmed;
  const confirm = () => {
    props.onChange({ ...choice, [`${which}Confirmed`]: true });
    if (which === "start" && !choice.endConfirmed) setWhich("end");
  };

  return (
    <section
      className="flex flex-col gap-3"
      onKeyDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.tagName === "INPUT") return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(frame + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
        }
      }}
    >
      <h2>Check the two frames</h2>
      <p>
        <ConfidenceBadge level={proposal.confidence} />{" "}
        <span className="ml-2 text-sm text-muted">
          in the automatic frames. Arrival is {ARRIVAL_SOURCE[proposal.arrivalSource]}.
        </span>
      </p>

      <div className="flex gap-2" role="group" aria-label="Which frame to edit">
        {(["start", "end"] as const).map((key) => (
          <button key={key} type="button" className="btn flex-1" aria-pressed={which === key} onClick={() => setWhich(key)}>
            {INFO[key].tab}: {choice[key]}
            {(key === "start" ? choice.startConfirmed : choice.endConfirmed) && <span aria-label="confirmed"> ✓</span>}
          </button>
        ))}
      </div>
      <p className="text-sm">{INFO[which].help}</p>

      <FrameView
        image={image}
        width={reader.info.width}
        height={reader.info.height}
        description={`Frame ${frame} of ${last}, at ${props.times[frame].toFixed(3)} seconds. Tap to mark the ball.`}
        markers={ball ? [{ id: "ball", point: ball, label: "Ball", color: "#ff8b95" }] : []}
        onTap={(p) => props.onChange({ ...choice, taps: { ...choice.taps, [frame]: p } })}
      />
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}

      <p className="text-center tabular-nums" aria-live="polite">
        Frame {frame} of {last} · {props.times[frame].toFixed(3)} s{stale ? " · loading…" : ""}
      </p>
      <input
        type="range"
        className="w-full"
        min={0}
        max={last}
        value={frame}
        aria-label={`${INFO[which].tab} frame number`}
        onChange={(e) => move(Number(e.target.value))}
      />
      <div className="grid grid-cols-4 gap-2">
        {[-10, -1, 1, 10].map((step) => (
          <button
            key={step}
            type="button"
            className="btn"
            onClick={() => move(frame + step)}
            aria-label={`${step > 0 ? "Forward" : "Back"} ${Math.abs(step)} frame${Math.abs(step) > 1 ? "s" : ""}`}
          >
            {step > 0 ? `+${step}` : `−${-step}`}
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={confirm} disabled={confirmed || stale}>
        {confirmed ? "Confirmed" : `Confirm this ${which === "start" ? "release" : "arrival"} frame`}
      </button>
      <p className="text-sm text-muted">Left and right arrow keys step one frame; hold Shift for ten.</p>

      <div className="panel">
        <SpeedReadout result={result} compact />
      </div>

      <button type="button" className="btn btn-primary" onClick={props.onDone} disabled={!result.showSpeed}>
        Continue
      </button>
    </section>
  );
}
