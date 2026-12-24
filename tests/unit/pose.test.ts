import { describe, expect, it } from "vitest";
import { faceCircle } from "../../lib/coach/frames";
import { quickFeedback } from "../../lib/coach/rules";
import { coachReportSchema } from "../../lib/coach/schema";
import { findEvents } from "../../lib/pose/events";
import { computeMetrics, emptyMetrics } from "../../lib/pose/metrics";
import { smoothPose } from "../../lib/pose/smoothing";
import { boundingBox, linkTrack } from "../../lib/pose/tracking";
import { bodyHeightPx, type Landmark, LM, type PoseFrame } from "../../lib/pose/types";

/** A stick-figure right-arm bowler running left to right, side-on, 400 px tall, at 60 FPS. */
const FPS = 60;
const BFC = 1.3, FFC = 1.45, REL = 1.55;

function stickFigure(t: number): Landmark[] {
  const hipX = 100 + 500 * Math.min(t, BFC) + 320 * Math.max(0, t - BFC);
  const hipY = 500;
  const points: Landmark[] = Array.from({ length: 33 }, () => ({ x: hipX, y: hipY, v: 0.9 }));
  const set = (i: number, x: number, y: number) => (points[i] = { x, y, v: 0.9 });
  set(LM.leftHip, hipX - 6, hipY);
  set(LM.rightHip, hipX + 6, hipY);
  set(LM.leftShoulder, hipX - 8, 380);
  set(LM.rightShoulder, hipX + 8, 380);
  set(LM.nose, hipX + 10, 340);

  // Feet plant alternately: right on even strides, left on odd, every 0.26 s, ending with BFC then FFC.
  const ankle = (plants: number[]) => {
    const planted = plants.find((p) => t >= p && t < p + 0.14);
    const at = (p: number) => 100 + 500 * Math.min(p, BFC) + 320 * Math.max(0, p - BFC) + 40;
    if (planted !== undefined) return { x: at(planted), y: 690 };
    const next = plants.find((p) => p > t);
    const prev = [...plants].reverse().find((p) => p + 0.14 <= t);
    const from = prev === undefined ? { x: hipX - 60, t: t - 0.1 } : { x: at(prev), t: prev + 0.14 };
    const to = next === undefined ? { x: from.x + 400, t: from.t + 0.4 } : { x: at(next), t: next };
    const k = (t - from.t) / (to.t - from.t);
    // A swinging foot lifts, and cannot be further from the hip than the leg is long.
    const x = Math.max(hipX - 90, Math.min(hipX + 90, from.x + (to.x - from.x) * k));
    return { x, y: 690 - 60 * Math.sin(Math.PI * k) };
  };
  const right = ankle([0.26, 0.78, BFC]);
  const left = ankle([0.52, 1.04, FFC]);
  set(LM.rightAnkle, right.x, right.y);
  set(LM.leftAnkle, left.x, left.y);
  set(LM.rightKnee, (hipX + 6 + right.x) / 2, (hipY + right.y) / 2);
  set(LM.leftKnee, (hipX - 6 + left.x) / 2, (hipY + left.y) / 2);

  // Bowling arm: low until 0.25 s before release, then over the top, highest at release.
  const k = Math.max(-1, Math.min(1, (t - REL) / 0.25));
  const angle = k * Math.PI; // 0 = straight up
  const wrist = { x: hipX + 8 + 110 * Math.sin(angle), y: 380 - 110 * Math.cos(angle) };
  set(LM.rightWrist, wrist.x, wrist.y);
  set(LM.rightIndex, wrist.x + 4, wrist.y - 8);
  set(LM.rightPinky, wrist.x - 4, wrist.y - 8);
  // Non-bowling arm: up, then pulled down from 0.3 s before release.
  const up = t < REL - 0.3 ? 80 : Math.max(-80, 80 - 700 * (t - (REL - 0.3)));
  set(LM.leftWrist, hipX + 40, 380 - up);
  return points;
}

const frames: PoseFrame[] = Array.from({ length: 130 }, (_, i) => ({ frame: i, t: i / FPS, landmarks: stickFigure(i / FPS) }));
const unit = bodyHeightPx(frames)!;

describe("delivery events", () => {
  const events = findEvents(frames, "right", unit);

  it("measures a believable standing height", () => {
    expect(unit).toBeGreaterThan(330);
    expect(unit).toBeLessThan(470);
  });

  it("finds BFC, FFC and release within 2 frames", () => {
    expect(Math.abs(events.release! - REL * FPS)).toBeLessThanOrEqual(2);
    expect(Math.abs(events.ffc! - FFC * FPS)).toBeLessThanOrEqual(2);
    expect(Math.abs(events.bfc! - BFC * FPS)).toBeLessThanOrEqual(2);
    expect(events.contacts.length).toBeGreaterThanOrEqual(5);
  });

  it("computes side-on measurements and explains the missing ones", () => {
    const m = computeMetrics({ frames, events, arm: "right", view: "side", height: unit });
    expect(m.runupRhythm.value).toBeLessThan(10);
    expect(m.runupSpeed.value).toBeGreaterThan(0.8);
    expect(m.frontKneeRel.value! % 5).toBe(0);
    expect(m.releaseHeight.value).toBeGreaterThan(0.9);
    expect(m.nonBowlingArmPull.value).toBeLessThan(0);
    expect(m.followThrough.value).toBeGreaterThan(0.2);
    expect(m.headWobble).toEqual({ value: null, unit: "shoulder-widths", reason: "needs-behind-view" });
  });

  it("reports behind-view measurements from behind", () => {
    const m = computeMetrics({ frames, events, arm: "right", view: "behind", height: unit });
    expect(m.headAtRelease.value).not.toBeNull();
    expect(m.frontKneeFfc.reason).toBe("needs-side-view");
  });

  it("returns reasons, never guesses, when nobody is visible", () => {
    const blank = frames.map((f) => ({ ...f, landmarks: null }));
    const none = findEvents(blank, "right", unit);
    expect(none).toEqual({ bfc: null, ffc: null, release: null, contacts: [] });
    const m = computeMetrics({ frames: blank, events: none, arm: "right", view: "side", height: unit });
    expect(Object.values(m).every((v) => v.value === null && v.reason)).toBe(true);
  });

  it("ignores landmarks with low visibility and keeps positions when smoothing", () => {
    const hidden = frames.map((f) => ({ ...f, landmarks: f.landmarks!.map((p, i) => (i === LM.leftKnee ? { ...p, v: 0.2 } : p)) }));
    const m = computeMetrics({ frames: hidden, events, arm: "right", view: "side", height: unit });
    expect(m.frontKneeRel).toMatchObject({ value: null, reason: "landmarks-missing" });
    const smooth = smoothPose(frames, unit);
    const i = 60;
    expect(Math.abs(smooth[i].landmarks![LM.leftHip].x - frames[i].landmarks![LM.leftHip].x)).toBeLessThan(6);
  });

  it("follows the chosen person through a second one walking past", () => {
    const person = (x: number, h: number): Landmark[] =>
      Array.from({ length: 33 }, (_, i) => ({ x: x + (i % 3) * 10, y: 100 + (i / 32) * h, v: 0.9 }));
    const samples = Array.from({ length: 8 }, (_, i) => [person(500, 100), person(100 + i * 30, 300)]);
    expect(linkTrack(samples, 3, 1)).toEqual(Array(8).fill(1));
    expect(boundingBox(person(0, 50))!.height).toBeCloseTo(50);
  });
});

describe("face hiding", () => {
  const person = stickFigure(0.5);
  for (let i = 1; i <= 10; i++) person[i] = { x: person[0].x + (i - 5), y: person[0].y + (i % 3), v: 0.9 };

  it("covers every visible face point", () => {
    person[7] = { x: person[0].x - 14, y: person[0].y, v: 0.9 };
    person[8] = { x: person[0].x + 14, y: person[0].y, v: 0.9 };
    const circle = faceCircle(person)!;
    for (const p of person.slice(0, 9)) expect(Math.hypot(p.x - circle.x, p.y - circle.y)).toBeLessThan(circle.r);
  });

  it("gives up when the face cannot be located, so the picture is not sent", () => {
    expect(faceCircle(person.map((p, i) => (i <= 10 ? { ...p, v: 0.1 } : p)))).toBeNull();
  });
});

describe("quick feedback", () => {
  const events = findEvents(frames, "right", unit);
  const metrics = computeMetrics({ frames, events, arm: "right", view: "side", height: unit });

  it("produces a valid report with at most three priorities and one strength", () => {
    const report = quickFeedback({ style: "pace", view: "side", metrics, length: { lengthM: 10, zone: "short" } });
    expect(coachReportSchema.safeParse(report).success).toBe(true);
    expect(report.priorities.length).toBeLessThanOrEqual(3);
    expect(report.strengths.length).toBeLessThanOrEqual(1);
    expect(report.priorities.map((p) => p.title)).toContain("Outside the good length zone");
  });

  it("never tells a spinner to run in faster", () => {
    const slow = { ...metrics, slowingIn: { value: 30, unit: "percent" as const } };
    const report = quickFeedback({ style: "spin", view: "side", metrics: slow, length: null });
    expect(JSON.stringify(report)).not.toMatch(/faster|run through|speed all the way/i);
  });

  it("says so when there is too little to go on", () => {
    const report = quickFeedback({ style: "pace", view: "side", metrics: emptyMetrics("no-bowler"), length: null });
    expect(report.summary).toContain("too few measurements");
    expect(report.priorities).toEqual([]);
    expect(report.cannotTell.length).toBeGreaterThan(5);
  });
});
