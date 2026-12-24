/** Everything derived from the two chosen frames and, optionally, the marked pitch. */
import type { Proposal } from "../ball/proposals";
import { type BallPath, positionOn } from "../ball/tracker";
import { type LengthZone, SPEED } from "../config";
import { bounceLength } from "../physics/length";
import { type Calibration, type DistanceResult, groundS, measureDistance } from "../physics/pitch";
import { calculateSpeed, defaultDistance, type SpeedOutcome } from "../physics/speed";
import { estimateTurn, type TurnResult } from "../physics/turn";
import { findEvents } from "../pose/events";
import { computeMetrics, emptyMetrics, type Metrics } from "../pose/metrics";
import { handPoint, type PoseFrame } from "../pose/types";
import type { Confidence, Point, Setup, VideoInfo } from "../types";
import { elapsedSeconds } from "../video/timing";

export interface FrameChoice {
  start: number;
  end: number;
  startConfirmed: boolean;
  endConfirmed: boolean;
  /** True once the user has moved either frame. */
  adjusted: boolean;
  /** Ball positions tapped by the user, by frame. */
  taps: Record<number, Point>;
}

export interface ResultInput {
  info: VideoInfo;
  setup: Setup;
  choice: FrameChoice;
  path: BallPath | null;
  proposal: Proposal;
  dense: PoseFrame[];
  height: number | null;
  times: number[];
  calibration: Calibration | null;
}

export interface DeliveryResult {
  elapsedS: number;
  frames: number;
  distance: DistanceResult;
  speed: SpeedOutcome;
  /** False at low confidence until the user has confirmed both frames. */
  showSpeed: boolean;
  confidence: Confidence;
  bounce: { lengthM: number; zone: LengthZone } | null;
  turn: TurnResult | null;
  metrics: Metrics;
}

/** Where the ball is in a frame, from the user's tap, the path, or the bowling hand. */
export function ballAt(input: ResultInput, frame: number): Point | null {
  const { choice, path, times, dense, setup } = input;
  if (choice.taps[frame]) return choice.taps[frame];
  if (path) {
    const first = path.points[0].frame, last = path.points[path.points.length - 1].frame;
    if (frame >= first - 2 && frame <= last + 2) return positionOn(path, times[frame]);
  }
  return frame === choice.start ? handPoint(dense.find((f) => f.frame === frame), setup.arm) : null;
}

export function computeResult(input: ResultInput): DeliveryResult {
  const { info, setup, choice, path, proposal, dense, height, calibration } = input;
  const frames = choice.end - choice.start;
  const elapsedS = frames > 0 ? elapsedSeconds(info.timestamps, choice.start, choice.end, setup) : 0;
  const distance = measureDistance(
    calibration,
    ballAt(input, choice.start),
    ballAt(input, choice.end),
    defaultDistance(setup.pitchLengthM),
    { defaultM: SPEED.errorDefaultM, markedM: SPEED.errorMarkedM },
  );
  const speed = calculateSpeed({ distanceM: distance.distanceM, elapsedS, frames, distanceErrorM: distance.errorM });

  const bothConfirmed = choice.startConfirmed && choice.endConfirmed;
  const confidence: Confidence = proposal.confidence === "low" && bothConfirmed ? "medium" : proposal.confidence;

  let bounce: DeliveryResult["bounce"] = null;
  let turn: TurnResult | null = null;
  const landed = path?.bounce && path.bounce.frame > choice.start && path.bounce.frame <= choice.end ? path.bounce : null;
  if (calibration && landed) {
    bounce = bounceLength(groundS(calibration, landed), setup.style, setup.pitchLengthM);
    const release = ballAt(input, choice.start), arrival = ballAt(input, choice.end);
    if (calibration.kind === "behind" && setup.style === "spin" && release && arrival && proposal.confidence !== "low") {
      turn = estimateTurn(calibration, release, landed, arrival);
    }
  }

  let metrics = emptyMetrics(dense.length ? "event-not-found" : "no-bowler");
  if (dense.length && height) {
    // Use the chosen release frame when the body was tracked there.
    const position = dense.findIndex((f) => f.frame === choice.start);
    const events = findEvents(dense, setup.arm, height, position >= 0 ? position : null);
    metrics = computeMetrics({ frames: dense, events, arm: setup.arm, view: setup.view, height });
  }

  return {
    elapsedS,
    frames,
    distance,
    speed,
    showSpeed: speed.ok && (proposal.confidence !== "low" || bothConfirmed),
    confidence,
    bounce,
    turn,
    metrics,
  };
}
