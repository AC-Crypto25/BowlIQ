/** The automatic analysis: find the bowler, follow them, find the ball, propose two frames. */
import * as Comlink from "comlink";
import { type Capsule } from "../ball/motion-detector";
import { type Proposal, proposeFrames } from "../ball/proposals";
import { type BallPath, fitBallPath, type FrameCandidates } from "../ball/tracker";
import { findEvents, findRelease } from "../pose/events";
import { smoothPose } from "../pose/smoothing";
import { boundingBox, type Box, linkTrack } from "../pose/tracking";
import { bodyHeightPx, handPoint, type Landmark, LM, mid, type PoseFrame, seen } from "../pose/types";
import type { Setup, VideoInfo } from "../types";
import { timeScale } from "../video/timing";
import type { FrameMask } from "../../workers/ball.worker";
import type { ModelSize, PoseWorker } from "../../workers/pose.worker";
import { type Handle, startBallWorker, startPoseWorker } from "./workers";

export type Stage = "people" | "body" | "ball";
export interface Progress {
  stage: Stage;
  fraction: number;
}
export type OnProgress = (progress: Progress) => void;

/** Real seconds for every frame, counted from the first. */
export function realTimes(info: VideoInfo, setup: Setup): number[] {
  if (setup.slowMotion && setup.captureFps) return info.timestamps.map((_, i) => i / setup.captureFps!);
  return info.timestamps.map((t) => t - info.timestamps[0]);
}

/** One frame roughly every `interval` real seconds. */
export function sampleFrames(times: number[], interval: number): number[] {
  const out: number[] = [];
  let next = 0;
  times.forEach((t, i) => {
    if (t >= next - 1e-6) {
      out.push(i);
      next = t + interval;
    }
  });
  return out;
}

export interface Coarse {
  frames: number[];
  people: Landmark[][][];
}

export interface PeopleChoice {
  /** Index into Coarse.frames used to start tracking. */
  sample: number;
  person: number;
  /** True when the user should tap the bowler. */
  ask: boolean;
}

const area = (landmarks: Landmark[]) => {
  const box = boundingBox(landmarks);
  return box ? box.width * box.height : 0;
};

export function choosePerson(coarse: Coarse): PeopleChoice | null {
  const usable = coarse.people.map((list) => list.filter((p) => boundingBox(p)));
  const most = Math.max(0, ...usable.map((l) => l.length));
  if (!most) return null;
  const counts = usable.map((l) => l.length);
  // Ask only if several people show up more than in a stray frame or two.
  const crowded = counts.filter((c) => c > 1).length >= 3;
  const candidates = counts.flatMap((c, i) => (c === (crowded ? most : Math.min(most, 1)) ? [i] : []));
  const pool = candidates.length ? candidates : counts.flatMap((c, i) => (c ? [i] : []));
  const size = (i: number) => Math.max(...coarse.people[i].map(area));
  const sample = crowded
    ? pool[Math.floor(pool.length / 2)]
    : pool.reduce((best, i) => (size(i) > size(best) ? i : best), pool[0]);
  const person = coarse.people[sample].reduce((best, p, i) => (area(p) > area(coarse.people[sample][best]) ? i : best), 0);
  return { sample, person, ask: crowded };
}

export interface Session {
  pose: () => Handle<PoseWorker>;
  stop: () => void;
}

/** Workers are started on first use and terminated on cancel. */
export function createSession(file: Blob): Session & { ready: () => Promise<Handle<PoseWorker>> } {
  let pose: Handle<PoseWorker> | null = null;
  let opened: Promise<void> | null = null;
  const get = () => (pose ??= startPoseWorker());
  return {
    pose: get,
    async ready() {
      const handle = get();
      opened ??= handle.api.open(file);
      await opened;
      return handle;
    },
    stop() {
      pose?.stop();
      pose = null;
      opened = null;
    },
  };
}

export async function findPeople(
  session: ReturnType<typeof createSession>,
  info: VideoInfo,
  setup: Setup,
  onProgress: OnProgress,
): Promise<Coarse> {
  const times = realTimes(info, setup);
  const frames = sampleFrames(times, 0.1);
  const pose = await session.ready();
  const people = await pose.api.scan(
    frames,
    "lite",
    Comlink.proxy((fraction) => onProgress({ stage: "people", fraction })),
  );
  return { frames, people };
}

export interface Analysis {
  times: number[];
  /** Smoothed pose for the frames around the delivery, in order. */
  dense: PoseFrame[];
  height: number | null;
  path: BallPath | null;
  proposal: Proposal;
  /** Dense position of the release estimated from the pose, if any. */
  poseRelease: number | null;
  ballDiameter: number;
  notes: string[];
}

function interpolateBox(samples: { t: number; box: Box }[], t: number): Box {
  const after = samples.findIndex((s) => s.t >= t);
  if (after === -1) return samples[samples.length - 1].box;
  if (after === 0) return samples[0].box;
  const a = samples[after - 1], b = samples[after];
  const k = (t - a.t) / (b.t - a.t || 1);
  const lerp = (x: number, y: number) => x + (y - x) * k;
  return {
    x: lerp(a.box.x, b.box.x),
    y: lerp(a.box.y, b.box.y),
    width: lerp(a.box.width, b.box.width),
    height: lerp(a.box.height, b.box.height),
  };
}

export function bodyMask(frame: PoseFrame | undefined, height: number, arm: Setup["arm"], keepHand: boolean): FrameMask {
  const body: Capsule[] = [];
  const add = (a: { x: number; y: number } | null, b: { x: number; y: number } | null, r: number) => {
    if (a && b) body.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, r: r * height });
  };
  const p = (i: number) => seen(frame, i);
  add(mid(p(LM.leftShoulder), p(LM.rightShoulder)), mid(p(LM.leftHip), p(LM.rightHip)), 0.13);
  add(p(LM.nose), p(LM.nose), 0.1);
  for (const [a, b, r] of [
    [11, 13, 0.05], [13, 15, 0.04], [15, 19, 0.035],
    [12, 14, 0.05], [14, 16, 0.04], [16, 20, 0.035],
    [23, 25, 0.08], [25, 27, 0.055], [27, 31, 0.045],
    [24, 26, 0.08], [26, 28, 0.055], [28, 32, 0.045],
  ] as const) add(p(a), p(b), r);
  const hand = keepHand ? handPoint(frame, arm) : null;
  return { body, keep: hand ? { ...hand, r: 0.1 * height } : null };
}

function framesBetween(times: number[], from: number, to: number): number[] {
  return times.flatMap((t, i) => (t >= from && t <= to ? [i] : []));
}

export async function analyzeDelivery(args: {
  file: Blob;
  info: VideoInfo;
  setup: Setup;
  session: ReturnType<typeof createSession>;
  coarse: Coarse | null;
  choice: PeopleChoice | null;
  onProgress: OnProgress;
  signal: AbortSignal;
}): Promise<Analysis> {
  const { file, info, setup, session, coarse, choice, onProgress, signal } = args;
  const times = realTimes(info, setup);
  const notes: string[] = [];
  let dense: PoseFrame[] = [];
  let height: number | null = null;
  let poseReleaseFrame: number | null = null;
  let poseRelease: number | null = null;

  if (coarse && choice) {
    const chosen = linkTrack(coarse.people, choice.sample, choice.person);
    const tracked = coarse.frames.flatMap((frame, i) => {
      const person = chosen[i];
      if (person === null) return [];
      const landmarks = coarse.people[i][person];
      return [{ frame, t: times[frame], landmarks, box: boundingBox(landmarks)! }];
    });
    height = bodyHeightPx(tracked);
    const rough = height ? findRelease(tracked, setup.arm, height) : null;
    if (rough === null) notes.push("The bowling action was not found, so please choose the frames yourself.");
    else {
      const centre = tracked[rough].t;
      const window = framesBetween(times, centre - 2, centre + 0.6);
      const boxes = window.map((f) => interpolateBox(tracked, times[f]));
      const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
      const size: ModelSize = mobile ? "lite" : "full";
      try {
        const pose = await session.ready();
        const found = await pose.api.follow(
          window,
          boxes,
          size,
          Comlink.proxy((fraction) => onProgress({ stage: "body", fraction })),
        );
        const raw = found.map((f) => ({ frame: f.frame, t: times[f.frame], landmarks: f.landmarks }));
        height = bodyHeightPx(raw) ?? height;
        dense = smoothPose(raw, height!);
        poseRelease = findEvents(dense, setup.arm, height!).release;
        poseReleaseFrame = poseRelease === null ? tracked[rough].frame : dense[poseRelease].frame;
      } catch (error) {
        if (signal.aborted) throw error;
        notes.push("Body tracking did not finish, so body measurements are not available.");
        poseReleaseFrame = tracked[rough].frame;
      }
    }
  } else {
    notes.push("No bowler was found, so body measurements are not available.");
  }
  signal.throwIfAborted();

  const ballDiameter = height ? Math.max(4, 0.041 * height) : 10;
  let window: number[] = [];
  if (poseReleaseFrame !== null) {
    const at = times[poseReleaseFrame];
    window = framesBetween(times, at - 0.25, at + 1.6);
  } else if (times[times.length - 1] <= 6) {
    window = times.map((_, i) => i);
  }

  let path: BallPath | null = null;
  if (window.length > 3) {
    const byFrame = new Map(dense.map((f) => [f.frame, f]));
    const releaseTime = poseReleaseFrame === null ? null : times[poseReleaseFrame];
    const masks = window.map((f) =>
      bodyMask(byFrame.get(f), height ?? 0, setup.arm, releaseTime !== null && Math.abs(times[f] - releaseTime) < 0.25),
    );
    const ball = startBallWorker();
    signal.addEventListener("abort", ball.stop, { once: true });
    try {
      const found = await ball.api.analyze(
        file,
        window,
        masks,
        Comlink.proxy((fraction) => onProgress({ stage: "ball", fraction })),
      );
      const candidates: FrameCandidates[] = found.map((f) => ({ ...f, t: times[f.frame] }));
      // Yield first so the progress bar can paint before the fit runs.
      await new Promise((resolve) => setTimeout(resolve, 0));
      path = fitBallPath(candidates, info.width);
    } catch (error) {
      if (signal.aborted) throw error;
      notes.push("Ball tracking did not finish.");
    } finally {
      ball.stop();
    }
  }
  signal.throwIfAborted();

  const byFrame = new Map(dense.map((f) => [f.frame, f]));
  const proposal = proposeFrames({
    path,
    times,
    hand: (frame) => handPoint(byFrame.get(frame), setup.arm),
    poseRelease: poseReleaseFrame,
    ballDiameter,
    style: setup.style,
    calibration: null,
    imageWidth: info.width,
  });
  if (!proposal.path) notes.push("The ball could not be tracked. Choose the release and arrival frames yourself.");

  const scale = timeScale(info.timestamps, setup);
  const fps = setup.slowMotion && setup.captureFps ? setup.captureFps : info.playbackFps;
  if (fps < 50) notes.push(`Only about ${Math.round(fps)} frames per second: expect a wide speed range. Film at 60 FPS or more.`);
  if (scale > 1.05) notes.push(`Slow motion: using ${setup.captureFps} FPS as the real capture rate.`);

  return { times, dense, height, path: proposal.path, proposal, poseRelease, ballDiameter, notes };
}

