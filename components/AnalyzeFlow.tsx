"use client";

/** Upload, set up, check frames, mark the pitch (optional), results. */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { FramePicker } from "@/components/frame-picker/FramePicker";
import { releaseFrames } from "@/components/frame-picker/useFrame";
import { type Marks, PitchStep } from "@/components/pitch-marker/PitchStep";
import { type Chosen, Feedback } from "@/components/results/Feedback";
import { Measurements } from "@/components/results/Measurements";
import { Replay } from "@/components/results/Replay";
import { SpeedReadout } from "@/components/results/SpeedReadout";
import { Working } from "@/components/results/Working";
import { SetupStep } from "@/components/setup/SetupStep";
import { PickBowler } from "@/components/upload/PickBowler";
import { UploadStep } from "@/components/upload/UploadStep";
import {
  type Analysis,
  analyzeDelivery,
  choosePerson,
  type Coarse,
  createSession,
  findPeople,
  type PeopleChoice,
  type Progress,
} from "@/lib/analysis/pipeline";
import { ballAt, computeResult, type FrameChoice, type ResultInput } from "@/lib/analysis/result";
import { startBallWorker } from "@/lib/analysis/workers";
import { proposeFrames } from "@/lib/ball/proposals";
import { captureStills } from "@/lib/coach/frames";
import { buildCoachInput } from "@/lib/coach/input";
import type { FrameField } from "@/lib/coach/schema";
import { ZONE_LABELS } from "@/lib/physics/length";
import type { Calibration } from "@/lib/physics/pitch";
import { findEvents } from "@/lib/pose/events";
import { handPoint } from "@/lib/pose/types";
import { saveDelivery } from "@/lib/storage/db";
import type { Setup } from "@/lib/types";
import { effectiveFps } from "@/lib/video/timing";
import { checkFile, VideoError, VideoReader } from "@/lib/video/reader";

type Step = "upload" | "setup" | "working" | "bowler" | "frames" | "pitch" | "results";

const STEPS = ["Upload", "Setup", "Check frames", "Mark pitch", "Results"];
const STEP_INDEX: Record<Step, number> = { upload: 0, setup: 1, working: 2, bowler: 2, frames: 2, pitch: 3, results: 4 };
const STAGES = { people: "Looking for the bowler", body: "Tracking the body", ball: "Looking for the ball" };

interface Source {
  file: File;
  reader: VideoReader;
}

export function AnalyzeFlow({ aiEnabled }: { aiEnabled: boolean }) {
  const [step, setStep] = useState<Step>("upload");
  const [source, setSource] = useState<Source | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [progress, setProgress] = useState<Progress>({ stage: "people", fraction: 0 });
  const [people, setPeople] = useState<{ coarse: Coarse; choice: PeopleChoice } | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [frames, setFrames] = useState<FrameChoice | null>(null);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [marks, setMarks] = useState<Marks>({});
  const [cameraWarning, setCameraWarning] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [saved, setSaved] = useState<"saved" | "failed" | null>(null);
  const session = useRef<ReturnType<typeof createSession> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const record = useRef<{ id: string; createdAt: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const stopWork = () => {
    abort.current?.abort();
    session.current?.stop();
    session.current = null;
  };

  // Free the decoder and workers on leaving the page.
  useEffect(() => () => stopWork(), []);
  useEffect(
    () => () => {
      if (!source) return;
      releaseFrames(source.reader);
      source.reader.dispose();
    },
    [source],
  );
  useEffect(() => {
    if (step !== "upload") heading.current?.focus();
    window.scrollTo(0, 0);
  }, [step]);

  const clearResults = () => {
    setChosen(null);
    setSaved(null);
  };

  const reset = () => {
    stopWork();
    setSource(null);
    setSetup(null);
    setAnalysis(null);
    setFrames(null);
    setPeople(null);
    setCalibration(null);
    setMarks({});
    setCameraWarning(null);
    setError(null);
    clearResults();
    setStep("upload");
  };

  const onFile = async (file: File) => {
    const problem = checkFile(file);
    if (problem) return setError(problem);
    setOpening(true);
    setError(null);
    try {
      const reader = await VideoReader.open(file);
      setSource({ file, reader });
      setStep("setup");
    } catch (e) {
      setError(e instanceof VideoError ? e.message : "The video could not be read.");
    } finally {
      setOpening(false);
    }
  };

  const fail = (e: unknown) => {
    if ((e as Error)?.name === "AbortError") return;
    setError(e instanceof VideoError ? e.message : "The analysis stopped unexpectedly. You can try again.");
    stopWork();
    setStep("setup");
  };

  const analyse = async (current: Setup, coarse: Coarse | null, choice: PeopleChoice | null, note?: string) => {
    setStep("working");
    try {
      const result = await analyzeDelivery({
        file: source!.file,
        info: source!.reader.info,
        setup: current,
        session: session.current!,
        coarse,
        choice,
        onProgress: setProgress,
        signal: abort.current!.signal,
      });
      if (note) result.notes.unshift(note);
      record.current = { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      setAnalysis(result);
      setFrames({
        start: result.proposal.releaseFrame,
        end: result.proposal.arrivalFrame,
        startConfirmed: false,
        endConfirmed: false,
        adjusted: false,
        taps: {},
      });
      setStep("frames");
    } catch (e) {
      fail(e);
    }
  };

  const onSetup = async (next: Setup) => {
    stopWork();
    setSetup(next);
    setError(null);
    setAnalysis(null);
    setCalibration(null);
    setMarks({});
    setCameraWarning(null);
    clearResults();
    setProgress({ stage: "people", fraction: 0 });
    setStep("working");
    const controller = new AbortController();
    abort.current = controller;
    session.current = createSession(source!.file);

    let coarse: Coarse | null = null;
    let note: string | undefined;
    try {
      coarse = await findPeople(session.current, source!.reader.info, next, setProgress);
    } catch (e) {
      if (controller.signal.aborted) return;
      console.warn("Body tracking could not start", e);
      note = "Body tracking could not start in this browser. You can still measure speed.";
    }
    if (controller.signal.aborted) return;
    const choice = coarse && choosePerson(coarse);
    if (coarse && choice?.ask) {
      setPeople({ coarse, choice });
      setStep("bowler");
      return;
    }
    await analyse(next, coarse, choice, note);
  };

  const input: ResultInput | null = useMemo(
    () =>
      source && setup && analysis && frames
        ? {
            info: source.reader.info,
            setup,
            choice: frames,
            path: analysis.path,
            proposal: analysis.proposal,
            dense: analysis.dense,
            height: analysis.height,
            times: analysis.times,
            calibration,
          }
        : null,
    [source, setup, analysis, frames, calibration],
  );
  const result = useMemo(() => (input ? computeResult(input) : null), [input]);

  // With the pitch marked, the path may show a better arrival frame than the one chosen.
  const creaseFrame = useMemo(() => {
    if (!analysis?.path || !setup || !source || calibration?.kind !== "side" || !frames) return null;
    const again = proposeFrames({
      path: analysis.path,
      times: analysis.times,
      hand: (f) => handPoint(analysis.dense.find((d) => d.frame === f), setup.arm),
      poseRelease: frames.start,
      ballDiameter: analysis.ballDiameter,
      style: setup.style,
      calibration,
      imageWidth: source.reader.info.width,
    });
    return again.arrivalSource === "crease" && Math.abs(again.arrivalFrame - frames.end) > 1 ? again.arrivalFrame : null;
  }, [analysis, setup, source, calibration, frames]);

  const checkCamera = async (frame: number): Promise<string | null> => {
    const ball = startBallWorker();
    try {
      const shift = await ball.api.cameraShift(source!.file, frame, [frames!.start, frames!.end]);
      const limit = Math.max(6, source!.reader.info.width * 0.012);
      return shift > limit
        ? "The camera moved during the delivery, so the pitch marks cannot be used. Fix the phone in place next time."
        : null;
    } finally {
      ball.stop();
    }
  };

  const stills = async () => {
    const { reader, file } = source!;
    if (!analysis!.dense.length || !analysis!.height) return [];
    const dense = analysis!.dense;
    const position = dense.findIndex((f) => f.frame === frames!.start);
    const events = findEvents(dense, setup!.arm, analysis!.height, position >= 0 ? position : null);
    const picks: { field: FrameField; position: number | null }[] = [
      { field: "bfc", position: events.bfc },
      { field: "ffc", position: events.ffc },
      { field: "release", position: events.release },
      {
        field: "followThrough",
        position:
          events.release === null
            ? null
            : dense.findIndex((f) => f.t >= dense[events.release!].t + 0.35),
      },
    ];
    session.current ??= createSession(file);
    const pose = await session.current.ready();
    return captureStills(
      reader,
      pose,
      picks.flatMap((p) =>
        p.position === null || p.position < 0 ? [] : [{ field: p.field, frame: dense[p.position].frame, bowler: dense[p.position] }],
      ),
    );
  };

  const onChosen = async (next: Chosen) => {
    setChosen(next);
    if (!result?.speed.ok || !setup || !frames || !record.current) return;
    const speed = result.speed.result;
    try {
      await saveDelivery({
        ...record.current,
        schemaVersion: 1,
        setup: { arm: setup.arm, style: setup.style, view: setup.view, pitchLengthM: setup.pitchLengthM },
        timing: {
          startFrame: frames.start,
          endFrame: frames.end,
          elapsedS: result.elapsedS,
          effectiveFps: effectiveFps(source!.reader.info.timestamps, setup),
          slowMotion: setup.slowMotion,
          manuallyAdjusted: frames.adjusted,
        },
        speed: {
          distanceM: result.distance.distanceM,
          distanceSource: result.distance.source,
          kmh: speed.kmh,
          lowKmh: speed.lowKmh,
          highKmh: speed.highKmh,
          confidence: result.confidence,
        },
        bounce: result.bounce,
        turnCm: result.turn?.cm ?? null,
        metrics: result.metrics,
        feedback: next,
      });
      setSaved("saved");
    } catch {
      setSaved("failed");
    }
  };

  const overall = (["people", "body", "ball"].indexOf(progress.stage) + progress.fraction) / 3;

  return (
    <div className="flex flex-col gap-4 pt-2">
      <h1 ref={heading} tabIndex={-1} className="outline-none">
        Analyse a delivery
      </h1>
      <ol className="flex flex-wrap gap-x-3 text-sm" aria-label="Progress through the steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === STEP_INDEX[step] ? "step" : undefined}
            className={i === STEP_INDEX[step] ? "font-bold underline underline-offset-4" : "text-muted"}>
            {i + 1}. {name}
          </li>
        ))}
      </ol>

      {step === "upload" && <UploadStep onFile={onFile} busy={opening} error={error} />}

      {step === "setup" && source && (
        <>
          {error && (
            <p role="alert" className="notice">
              {error}
            </p>
          )}
          <SetupStep info={source.reader.info} initial={setup} onDone={onSetup} />
          <button type="button" className="btn" onClick={reset}>
            Choose a different video
          </button>
        </>
      )}

      {step === "working" && (
        <section className="panel flex flex-col gap-3">
          <h2>Working on your video</h2>
          <p role="status">{STAGES[progress.stage]}…</p>
          <progress className="h-3 w-full" max={1} value={overall} aria-label="Analysis progress">
            {Math.round(overall * 100)}%
          </progress>
          <p className="text-sm text-muted">Everything happens on this device. Keep this tab open.</p>
          <button type="button" className="btn" onClick={() => { stopWork(); setStep("setup"); }}>
            Cancel
          </button>
        </section>
      )}

      {step === "bowler" && source && people && setup && (
        <PickBowler
          reader={source.reader}
          frame={people.coarse.frames[people.choice.sample]}
          people={people.coarse.people[people.choice.sample]}
          onPick={(person) => analyse(setup, people.coarse, { ...people.choice, person })}
          onSkip={() => analyse(setup, null, null)}
        />
      )}

      {step === "frames" && source && analysis && frames && result && input && (
        <>
          {analysis.notes.map((note) => (
            <p key={note} className="notice">
              {note}
            </p>
          ))}
          <FramePicker
            reader={source.reader}
            choice={frames}
            proposal={analysis.proposal}
            result={result}
            times={analysis.times}
            ball={(f) => ballAt(input, f)}
            onChange={(next) => {
              setFrames(next);
              clearResults();
            }}
            onDone={() => setStep("pitch")}
          />
        </>
      )}

      {step === "pitch" && source && setup && frames && (
        <PitchStep
          reader={source.reader}
          setup={setup}
          frame={frames.start}
          initial={marks}
          checkCamera={checkCamera}
          onDone={(cal, nextMarks, warning) => {
            setCalibration(cal);
            setMarks(nextMarks);
            setCameraWarning(warning);
            clearResults();
            setStep("results");
          }}
        />
      )}

      {step === "results" && source && setup && analysis && frames && result && (
        <>
          {cameraWarning && <p className="notice">{cameraWarning}</p>}
          <section className="panel">
            <SpeedReadout result={result} />
            {creaseFrame !== null && (
              <div className="notice mt-3">
                <p>
                  With your marks, the ball crosses the batter&apos;s crease at frame {creaseFrame}, not {frames.end}.
                </p>
                <button type="button" className="btn mt-2"
                  onClick={() => {
                    setFrames({ ...frames, end: creaseFrame, adjusted: true });
                    clearResults();
                  }}>
                  Use frame {creaseFrame}
                </button>
              </div>
            )}
            <dl className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">Length</dt>
                <dd className="font-bold" data-testid="length">
                  {result.bounce
                    ? `${ZONE_LABELS[result.bounce.zone]}, ${result.bounce.lengthM} m from the batter's stumps`
                    : calibration
                      ? "Not measurable from this video: no bounce was tracked."
                      : "Not measurable from this video: the pitch is not marked."}
                </dd>
              </div>
              {setup.style === "spin" && (
                <div>
                  <dt className="text-sm text-muted">Turn (rough estimate)</dt>
                  <dd className="font-bold">
                    {result.turn
                      ? result.turn.direction === "none"
                        ? "Little or no clear turn"
                        : `About ${Math.abs(result.turn.cm)} cm to your ${result.turn.direction}`
                      : "Not measurable from this video: it needs a view from behind, a marked pitch and a clearly tracked ball."}
                  </dd>
                  {result.turn && <dd className="text-sm text-muted">Drift, swing and camera tilt can affect this.</dd>}
                </div>
              )}
            </dl>
          </section>

          <section className="panel flex flex-col gap-2">
            <h2>Replay</h2>
            <Replay reader={source.reader} start={frames.start} end={frames.end} times={analysis.times}
              dense={analysis.dense} path={analysis.path} />
          </section>

          <Feedback
            key={`${frames.start}-${frames.end}-${calibration ? "cal" : "none"}`}
            aiEnabled={aiEnabled}
            context={{ style: setup.style, view: setup.view, metrics: result.metrics, length: result.bounce }}
            input={buildCoachInput({
              setup,
              speed: result.speed.ok ? { ...result.speed.result, confidence: result.confidence } : null,
              length: result.bounce,
              turnCm: result.turn?.cm ?? null,
              metrics: result.metrics,
            })}
            stills={stills}
            chosen={chosen}
            onChosen={onChosen}
          />
          <p role="status" className="text-sm">
            {saved === "saved" ? (
              <>
                Saved to your <Link href="/history">history</Link> on this device.
              </>
            ) : saved === "failed" ? (
              "This browser would not save the result."
            ) : (
              "Choose a type of feedback to save this result to your history."
            )}
          </p>

          <Measurements metrics={result.metrics} />
          <Working result={result} choice={frames} setup={setup} />

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => setStep("frames")}>
              Change frames
            </button>
            <button type="button" className="btn" onClick={() => setStep("pitch")}>
              Change pitch marks
            </button>
            <button type="button" className="btn btn-primary" onClick={reset}>
              Analyse another
            </button>
          </div>
        </>
      )}
    </div>
  );
}

