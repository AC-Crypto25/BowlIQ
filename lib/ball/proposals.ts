/** Turns the ball path and the pose into proposed release and arrival frames. */
import { PITCH } from "../config";
import { type Calibration, sideS } from "../physics/pitch";
import type { Confidence, Point } from "../types";
import { type BallPath, positionOn, trimPath } from "./tracker";

export type ArrivalSource = "crease" | "impact" | "path-end" | "estimate";

export interface Proposal {
  releaseFrame: number;
  arrivalFrame: number;
  releaseSeen: boolean;
  arrivalSeen: boolean;
  arrivalSource: ArrivalSource;
  confidence: Confidence;
  /** The ball path from release onwards. */
  path: BallPath | null;
}

export interface ProposalInput {
  path: BallPath | null;
  /** Real time of every video frame. */
  times: number[];
  /** Bowling hand position per frame, where the pose saw it. */
  hand: (frame: number) => Point | null;
  /** Release found from the pose alone. */
  poseRelease: number | null;
  ballDiameter: number;
  style: "pace" | "spin";
  calibration: Calibration | null;
  imageWidth: number;
}

/**
 * Release is the first frame where the ball is clearly separate from the hand (by more
 * than about one ball diameter).
 */
function findReleaseFrame(input: ProposalInput, path: BallPath): { frame: number; seen: boolean } | null {
  const { times, hand, ballDiameter } = input;
  const separation = Math.max(6, ballDiameter * 1.1);
  const gap = (frame: number, p: Point) => {
    const h = hand(frame);
    return h ? Math.hypot(p.x - h.x, p.y - h.y) : null;
  };
  // The path may start with the ball still in the hand: take the frame after the last
  // detection that touches it, looking only at the early part of the flight.
  const early = path.points.slice(0, Math.ceil(path.points.length * 0.6));
  let held = -1;
  early.forEach((p, i) => {
    const g = gap(p.frame, p);
    if (g !== null && g <= separation) held = i;
  });
  if (held >= 0 && held + 1 < path.points.length) {
    const next = path.points[held + 1];
    let frame = path.points[held].frame + 1;
    while (frame < next.frame && (gap(frame, positionOn(path, times[frame])) ?? Infinity) <= separation) frame++;
    return { frame, seen: next.frame - path.points[held].frame <= 4 };
  }
  // Otherwise extend the path backwards until it reaches the hand.
  const first = path.points[0].frame;
  let frame = first;
  for (let f = first - 1; f >= 0 && times[first] - times[f] <= 0.2; f--) {
    const g = gap(f, positionOn(path, times[f]));
    if (g === null) continue;
    if (g <= separation) return { frame, seen: times[first] - times[frame] <= 0.08 };
    frame = f;
  }
  return null;
}

export function proposeFrames(input: ProposalInput): Proposal {
  const { times, poseRelease, calibration, imageWidth } = input;
  let path = input.path;
  const last = times.length - 1;
  const typical = input.style === "spin" ? 0.85 : 0.6;
  const after = (from: number, seconds: number) => {
    let f = from;
    while (f < last && times[f] - times[from] < seconds) f++;
    return f;
  };

  let release: number | null = null;
  let releaseSeen = false;
  if (path) {
    const found = findReleaseFrame(input, path);
    if (found) ({ frame: release, seen: releaseSeen } = found);
  }
  // A path that starts well away from the hand says nothing about when it left.
  release ??= poseRelease ?? (path ? path.points[0].frame : Math.floor(last * 0.3));
  if (path) path = trimPath(path, release, imageWidth);

  let arrival: number | null = null;
  let arrivalSource: ArrivalSource = "estimate";
  if (path && path.points[path.points.length - 1].frame > release + 2) {
    const end = path.points[path.points.length - 1];
    const options: { frame: number; source: ArrivalSource }[] = [];
    if (calibration?.kind === "side") {
      const target = calibration.pitchLengthM - PITCH.poppingCreaseM;
      let previous: number | null = null;
      for (let f = release; f <= end.frame; f++) {
        const s = sideS(calibration, positionOn(path, times[f]).x);
        if (previous !== null && previous < target && s >= target) {
          options.push({ frame: target - previous < s - target ? f - 1 : f, source: "crease" });
          break;
        }
        previous = s;
      }
    }
    if (path.impactFrame !== null) options.push({ frame: path.impactFrame, source: "impact" });
    // Does the path get far enough for its end to mean "near the batter"?
    const start = positionOn(path, times[release]);
    const travelled = Math.hypot(end.x - start.x, end.y - start.y);
    const nearBatter =
      calibration?.kind === "side"
        ? sideS(calibration, end.x) >= calibration.pitchLengthM - 3.5
        : times[end.frame] - times[release] >= 0.35 && travelled >= imageWidth * 0.15;
    if (nearBatter) options.push({ frame: end.frame, source: "path-end" });
    options.sort((a, b) => a.frame - b.frame);
    if (options.length) ({ frame: arrival, source: arrivalSource } = options[0]);
  }
  const arrivalSeen = arrival !== null;
  arrival ??= after(release, typical);
  arrival = Math.min(last, Math.max(arrival, Math.min(last, release + 3)));

  return {
    releaseFrame: release,
    arrivalFrame: arrival,
    releaseSeen,
    arrivalSeen,
    arrivalSource,
    confidence: confidenceFor(path, release, arrival, releaseSeen, arrivalSeen),
    path,
  };
}

export function confidenceFor(
  path: BallPath | null,
  release: number,
  arrival: number,
  releaseSeen: boolean,
  arrivalSeen: boolean,
): Confidence {
  // A ball never seen leaving the hand means the release frame is a guess.
  if (!path || !releaseSeen || arrival <= release) return "low";
  const detected = path.points.filter((p) => p.frame >= release && p.frame <= arrival).length;
  const coverage = detected / (arrival - release + 1);
  if (coverage >= 0.6 && arrivalSeen) return "high";
  return coverage >= 0.35 || (!arrivalSeen && detected >= 5) ? "medium" : "low";
}
