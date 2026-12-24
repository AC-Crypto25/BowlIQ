"use client";

/** Optional marking of the creases, which turns pixels into metres. */
import { useState } from "react";
import { FrameView } from "@/components/frame-picker/FrameView";
import { useFrame } from "@/components/frame-picker/useFrame";
import { PITCH } from "@/lib/config";
import {
  BEHIND_MARKS,
  type BehindMarkName,
  type Calibration,
  calibrateBehind,
  calibrateSide,
  SIDE_MARKS,
  type SideMarkName,
  toImage,
} from "@/lib/physics/pitch";
import type { Point, Setup } from "@/lib/types";
import type { VideoReader } from "@/lib/video/reader";

type Name = SideMarkName | BehindMarkName;
export type Marks = Partial<Record<Name, Point>>;

const LABELS: Record<Name, { short: string; long: string }> = {
  bowlerStumps: { short: "1", long: "Base of the bowler's stumps" },
  bowlerCrease: { short: "2", long: "Bowler's popping crease, middle of the pitch" },
  batterCrease: { short: "3", long: "Batter's popping crease, middle of the pitch" },
  batterStumps: { short: "4", long: "Base of the batter's stumps" },
  bowlerLeft: { short: "1", long: "Bowler's popping crease meets the left pitch edge" },
  bowlerRight: { short: "2", long: "Bowler's popping crease meets the right pitch edge" },
  batterLeft: { short: "3", long: "Batter's popping crease meets the left pitch edge" },
  batterRight: { short: "4", long: "Batter's popping crease meets the right pitch edge" },
};

export function PitchStep(props: {
  reader: VideoReader;
  setup: Setup;
  frame: number;
  initial: Marks;
  /** Returns a warning when the camera moved too much for calibration to hold. */
  checkCamera: (frame: number) => Promise<string | null>;
  onDone: (calibration: Calibration | null, marks: Marks, warning: string | null) => void;
}) {
  const { reader, setup } = props;
  const names: readonly Name[] = setup.view === "side" ? SIDE_MARKS : BEHIND_MARKS;
  const [marks, setMarks] = useState<Marks>(props.initial);
  const [active, setActive] = useState<Name>(names.find((n) => !props.initial[n]) ?? names[0]);
  const [frame, setFrame] = useState(props.frame);
  const [width, setWidth] = useState(String(PITCH.widthM));
  const [checking, setChecking] = useState(false);
  const { image } = useFrame(reader, frame);

  const widthM = Number(width);
  const widthOk = widthM >= 1 && widthM <= 4;
  const enough = setup.view === "side" ? names.filter((n) => marks[n]).length >= 2 : names.every((n) => marks[n]);
  const outcome = !enough
    ? null
    : setup.view === "side"
      ? calibrateSide(marks, setup.pitchLengthM, reader.info.width)
      : widthOk
        ? calibrateBehind(marks, setup.pitchLengthM, widthM)
        : ({ ok: false, reason: "Enter a pitch width between 1 and 4 metres." } as const);

  const place = (name: Name, point: Point) => setMarks((m) => ({ ...m, [name]: point }));
  const nudge = (dx: number, dy: number) => {
    const p = marks[active];
    if (p) place(active, { x: p.x + dx, y: p.y + dy });
  };

  // Outline of the mapped pitch, so a bad calibration is easy to see.
  const lines: [Point, Point][] = [];
  if (outcome?.ok && outcome.calibration.kind === "behind") {
    const cal = outcome.calibration;
    const half = cal.widthM / 2;
    const near = PITCH.poppingCreaseM, far = setup.pitchLengthM - PITCH.poppingCreaseM;
    const at = (w: number, s: number) => toImage(cal, w, s);
    lines.push([at(-half, near), at(half, near)], [at(-half, far), at(half, far)]);
    lines.push([at(-half, near), at(-half, far)], [at(half, near), at(half, far)]);
  }

  const use = async () => {
    if (!outcome?.ok) return;
    setChecking(true);
    const warning = await props.checkCamera(frame).catch(() => null);
    props.onDone(warning ? null : outcome.calibration, marks, warning);
  };

  return (
    <section className="flex flex-col gap-3">
      <h2>Mark the pitch (optional)</h2>
      <p>
        Marking the creases gives the bounce point and length
        {setup.view === "side" ? ", and measures the real distance for the speed" : " and, for spin, a rough idea of turn"}.
        Pick a point below, then tap it on the picture. Drag to adjust.
      </p>
      <ul className="flex flex-col gap-1">
        {names.map((name) => (
          <li key={name} className="flex items-center gap-2">
            <button type="button" className="btn flex-1 justify-start! text-left text-sm" aria-pressed={active === name}
              onClick={() => setActive(name)}>
              <strong>{LABELS[name].short}.</strong> {LABELS[name].long}
              <span className="ml-auto">{marks[name] ? "placed ✓" : "not placed"}</span>
            </button>
          </li>
        ))}
      </ul>
      {setup.view === "behind" && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Pitch or mat width in metres</span>
          <input className="field" inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} />
        </label>
      )}

      <FrameView
        image={image}
        width={reader.info.width}
        height={reader.info.height}
        description={`Frame ${frame}. Tap to place point ${LABELS[active].short}: ${LABELS[active].long}.`}
        markers={names.flatMap((n) => (marks[n] ? [{ id: n, point: marks[n]!, label: LABELS[n].short, draggable: true }] : []))}
        lines={lines}
        onTap={(p) => {
          place(active, p);
          const next = names.find((n) => n !== active && !marks[n]);
          if (next) setActive(next);
        }}
        onDrag={(id, p) => {
          setActive(id as Name);
          place(id as Name, p);
        }}
      />
      <div className="grid grid-cols-4 gap-2" role="group" aria-label={`Nudge point ${LABELS[active].short} by one pixel`}>
        {([["←", -1, 0, "left"], ["↑", 0, -1, "up"], ["↓", 0, 1, "down"], ["→", 1, 0, "right"]] as const).map(
          ([arrow, dx, dy, word]) => (
            <button key={word} type="button" className="btn" aria-label={`Nudge ${word}`} disabled={!marks[active]}
              onClick={() => nudge(dx, dy)}>
              {arrow}
            </button>
          ),
        )}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span>Show a different frame if the creases are hidden</span>
        <input type="range" min={0} max={reader.info.timestamps.length - 1} value={frame}
          onChange={(e) => setFrame(Number(e.target.value))} />
      </label>

      {outcome && !outcome.ok && (
        <p role="alert" className="notice">
          {outcome.reason}
        </p>
      )}
      {outcome?.ok && outcome.calibration.kind === "side" && outcome.calibration.reducedConfidence && (
        <p className="notice">With only two points the distance is less certain. Add a third if you can.</p>
      )}
      {outcome?.ok && (
        <p role="status">
          Marks look consistent
          {outcome.calibration.kind === "side" ? ` (average error ${outcome.calibration.errorM.toFixed(2)} m)` : ""}.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary flex-1" disabled={!outcome?.ok || checking} onClick={use}>
          {checking ? "Checking the camera…" : "Use these marks"}
        </button>
        <button type="button" className="btn flex-1" onClick={() => props.onDone(null, {}, null)}>
          Skip
        </button>
      </div>
    </section>
  );
}
