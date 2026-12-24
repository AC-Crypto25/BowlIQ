"use client";

import { useState } from "react";
import { PITCH, UPLOAD } from "@/lib/config";
import type { Setup, VideoInfo } from "@/lib/types";
import { looksSpeedRamped } from "@/lib/video/timing";

type Slow = "no" | "yes" | "part";

function Choice<T extends string>(props: {
  legend: string;
  name: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-semibold">{props.legend}</legend>
      <div className="flex flex-wrap gap-2">
        {props.options.map((o) => (
          <label key={o.value} className="btn has-checked:border-cream has-checked:bg-cream has-checked:text-pitch">
            <input
              type="radio"
              className="sr-only"
              name={props.name}
              checked={props.value === o.value}
              onChange={() => props.onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SetupStep({ info, initial, onDone }: { info: VideoInfo; initial: Setup | null; onDone: (setup: Setup) => void }) {
  const hint = info.captureFpsHint && info.captureFpsHint > info.playbackFps * 1.5 ? info.captureFpsHint : null;
  const [arm, setArm] = useState<Setup["arm"] | null>(initial?.arm ?? null);
  const [style, setStyle] = useState<Setup["style"] | null>(initial?.style ?? null);
  const [view, setView] = useState<Setup["view"] | null>(initial?.view ?? null);
  const [custom, setCustom] = useState(initial ? initial.pitchLengthM !== PITCH.defaultLengthM : false);
  const [length, setLength] = useState(String(initial?.pitchLengthM ?? PITCH.defaultLengthM));
  const [slow, setSlow] = useState<Slow | null>(initial ? (initial.slowMotion ? "yes" : "no") : hint ? "yes" : null);
  const [fps, setFps] = useState(String(initial?.captureFps ?? hint ?? 240));

  const pitchLengthM = custom ? Number(length) : PITCH.defaultLengthM;
  const lengthOk = pitchLengthM >= PITCH.minCustomLengthM && pitchLengthM <= PITCH.maxCustomLengthM;
  const captureFps = Number(fps);
  const fpsOk = slow !== "yes" || (captureFps >= 60 && captureFps <= 1000);
  const ready = arm && style && view && slow && slow !== "part" && lengthOk && fpsOk;

  return (
    <form
      className="panel flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onDone({ arm, style, view, pitchLengthM, slowMotion: slow === "yes", captureFps: slow === "yes" ? captureFps : null });
      }}
    >
      <h2>About this delivery</h2>
      <p className="text-sm text-muted">
        {info.width} × {info.height}, about {Math.round(info.playbackFps)} frames per second when played.
      </p>
      {looksSpeedRamped(info.timestamps) && (
        <p className="notice">The frame spacing changes during this clip. If part of it is in slow motion, export the original.</p>
      )}
      <Choice legend="Bowling arm" name="arm" value={arm} onChange={setArm}
        options={[{ value: "right", label: "Right arm" }, { value: "left", label: "Left arm" }]} />
      <Choice legend="Style" name="style" value={style} onChange={setStyle}
        options={[{ value: "pace", label: "Pace" }, { value: "spin", label: "Spin" }]} />
      <Choice legend="Where was the camera?" name="view" value={view} onChange={setView}
        options={[{ value: "side", label: "Side-on" }, { value: "behind", label: "Behind the bowler" }]} />
      <Choice legend="Does the clip play in slow motion?" name="slow" value={slow} onChange={setSlow}
        options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes, all of it" }, { value: "part", label: "Only part of it" }]} />

      {slow === "part" && (
        <p role="alert" className="notice">
          A clip that is slow for only part of its length cannot be timed. Export the original from your phone (on iPhone,
          Share &gt; Options &gt; All Photos Data, or turn the slow-motion markers off) and choose that file.
        </p>
      )}
      {slow === "yes" && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Frames per second the camera recorded</span>
          <span className="flex gap-2">
            {[120, 240].map((n) => (
              <button key={n} type="button" className="btn" aria-pressed={captureFps === n} onClick={() => setFps(String(n))}>
                {n}
              </button>
            ))}
            <input className="field" inputMode="numeric" value={fps} onChange={(e) => setFps(e.target.value)} />
          </span>
          {!fpsOk && <span className="text-warn">Enter a rate between 60 and 1000.</span>}
        </label>
      )}
      {slow === "no" && info.playbackFps < UPLOAD.lowFps && (
        <p className="notice">
          Below {UPLOAD.lowFps} frames per second the speed will be much less accurate. You can still continue.
        </p>
      )}

      <Choice legend="Pitch length" name="pitch" value={custom ? "custom" : "standard"}
        onChange={(v) => setCustom(v === "custom")}
        options={[{ value: "standard", label: `Full (${PITCH.defaultLengthM} m)` }, { value: "custom", label: "Custom" }]} />
      {custom && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Length between the stumps, in metres</span>
          <input className="field" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} />
          {!lengthOk && (
            <span className="text-warn">
              Enter {PITCH.minCustomLengthM} to {PITCH.maxCustomLengthM} metres.
            </span>
          )}
        </label>
      )}

      <button type="submit" className="btn btn-primary" disabled={!ready}>
        Find the delivery
      </button>
    </form>
  );
}
