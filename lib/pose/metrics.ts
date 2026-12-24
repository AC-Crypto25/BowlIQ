/** 2D body measurements. Each one is a number or `null` with a reason. */
import type { Arm, Point, View } from "../types";
import type { DeliveryEvents } from "./events";
import { distance, LM, mid, percentile, type PoseFrame, seen, sides } from "./types";

export const METRIC_KEYS = [
  "runupRhythm",
  "runupSpeed",
  "slowingIn",
  "headWobble",
  "headAtRelease",
  "frontKneeFfc",
  "frontKneeRel",
  "trunkLeanForward",
  "trunkLeanSideways",
  "nonBowlingArmPeak",
  "nonBowlingArmPull",
  "armAtFfc",
  "releaseHeight",
  "followThrough",
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export const UNITS = [
  "percent",
  "body-heights-per-s",
  "shoulder-widths",
  "degrees",
  "torso-lengths",
  "ms",
  "times-height",
  "body-heights",
] as const;
export type Unit = (typeof UNITS)[number];

export const REASONS = [
  "needs-side-view",
  "needs-behind-view",
  "landmarks-missing",
  "event-not-found",
  "too-few-steps",
  "clip-ends",
  "no-bowler",
] as const;
export type Reason = (typeof REASONS)[number];

export interface Metric {
  value: number | null;
  unit: Unit;
  reason?: Reason;
}
export type Metrics = Record<MetricKey, Metric>;

export const METRIC_INFO: Record<MetricKey, { label: string; unit: Unit; view?: View; help: string }> = {
  runupRhythm: { label: "Run-up rhythm", unit: "percent", help: "Variation in time between steps. Lower is more even." },
  runupSpeed: { label: "Run-up speed", unit: "body-heights-per-s", view: "side", help: "Hip speed before back-foot contact." },
  slowingIn: { label: "Speed kept into delivery", unit: "percent", view: "side", help: "Hip speed at back-foot contact against the stride before." },
  headWobble: { label: "Head wobble", unit: "shoulder-widths", view: "behind", help: "Sideways head movement relative to the hips." },
  headAtRelease: { label: "Head at release", unit: "shoulder-widths", view: "behind", help: "Positive means the head is away from the bowling arm side of the front foot." },
  frontKneeFfc: { label: "Front knee at front-foot contact", unit: "degrees", view: "side", help: "180° is a straight leg." },
  frontKneeRel: { label: "Front knee at release", unit: "degrees", view: "side", help: "180° is a straight leg." },
  trunkLeanForward: { label: "Trunk lean forward at release", unit: "degrees", view: "side", help: "From vertical, towards the batter." },
  trunkLeanSideways: { label: "Trunk lean sideways at release", unit: "degrees", view: "behind", help: "From vertical, away from the bowling arm." },
  nonBowlingArmPeak: { label: "Non-bowling arm height", unit: "torso-lengths", help: "Highest point of the wrist above the shoulder." },
  nonBowlingArmPull: { label: "Non-bowling arm pull-down", unit: "ms", help: "Relative to front-foot contact. Negative is before it." },
  armAtFfc: { label: "Bowling arm at front-foot contact", unit: "degrees", view: "side", help: "Angle from the line of the trunk. Small means the arm is already high." },
  releaseHeight: { label: "Release height", unit: "times-height", help: "Wrist height at release divided by standing height in the picture." },
  followThrough: { label: "Follow-through", unit: "body-heights", help: "Movement in the 0.4 s after release." },
};

const UNIT_TEXT: Record<Unit, string> = {
  percent: "%",
  "body-heights-per-s": " body heights/s",
  "shoulder-widths": " shoulder widths",
  degrees: "°",
  "torso-lengths": " torso lengths",
  ms: " ms",
  "times-height": " × height",
  "body-heights": " body heights",
};

export const REASON_TEXT: Record<Reason, string> = {
  "needs-side-view": "Needs a side-on video.",
  "needs-behind-view": "Needs a video from behind the bowler.",
  "landmarks-missing": "The body parts needed were not clearly visible.",
  "event-not-found": "The moment in the action it depends on was not found.",
  "too-few-steps": "Not enough run-up steps are in view.",
  "clip-ends": "The clip ends too soon after release.",
  "no-bowler": "No bowler was found in the video.",
};

export function formatMetric(metric: Metric): string {
  return metric.value === null ? "Not measurable from this video" : `${metric.value}${UNIT_TEXT[metric.unit]}`;
}

const round = (value: number, step: number) => Math.round(value / step) * step;
const round2 = (value: number) => Math.round(value * 100) / 100;

function angleBetween(ax: number, ay: number, bx: number, by: number): number {
  const d = Math.hypot(ax, ay) * Math.hypot(bx, by);
  return d ? (Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / d))) * 180) / Math.PI : 0;
}

/** Position of the frame nearest to time `t`, or null if none is within `tolerance`. */
function nearest(frames: PoseFrame[], t: number, tolerance = 0.06): number | null {
  let best: number | null = null;
  let gap = tolerance;
  frames.forEach((f, i) => {
    if (Math.abs(f.t - t) <= gap) {
      gap = Math.abs(f.t - t);
      best = i;
    }
  });
  return best;
}

export function emptyMetrics(reason: Reason): Metrics {
  return Object.fromEntries(
    METRIC_KEYS.map((key) => [key, { value: null, unit: METRIC_INFO[key].unit, reason }]),
  ) as Metrics;
}

export interface MetricInput {
  frames: PoseFrame[];
  events: DeliveryEvents;
  arm: Arm;
  view: View;
  /** Standing height in pixels. */
  height: number;
}

export function computeMetrics({ frames, events, arm, view, height }: MetricInput): Metrics {
  const s = sides(arm);
  const out = emptyMetrics("landmarks-missing");
  const set = (key: MetricKey, value: number) => {
    out[key] = { value: value || 0, unit: METRIC_INFO[key].unit };
  };
  const fail = (key: MetricKey, reason: Reason) => {
    out[key] = { value: null, unit: METRIC_INFO[key].unit, reason };
  };

  const at = (i: number | null) => (i === null ? undefined : frames[i]);
  const hips = (f?: PoseFrame) => mid(seen(f, LM.leftHip), seen(f, LM.rightHip));
  const shoulders = (f?: PoseFrame) => mid(seen(f, LM.leftShoulder), seen(f, LM.rightShoulder));
  const rel = at(events.release);
  const ffc = at(events.ffc);
  const bfc = at(events.bfc);

  /** Mean horizontal hip speed between two times, in body heights per second. */
  const hipSpeed = (from: number, to: number): number | null => {
    const a = nearest(frames, from), b = nearest(frames, to);
    if (a === null || b === null || frames[b].t <= frames[a].t) return null;
    const pa = hips(frames[a]), pb = hips(frames[b]);
    return pa && pb ? Math.abs(pb.x - pa.x) / height / (frames[b].t - frames[a].t) : null;
  };

  // Direction of travel in the image, from the hips on the way into release.
  let direction = 0;
  if (rel) {
    const before = at(nearest(frames, rel.t - 0.5, 0.25));
    const a = hips(before), b = hips(rel);
    if (a && b && Math.abs(b.x - a.x) > 0.1 * height) direction = Math.sign(b.x - a.x);
  }

  if (events.bfc === null) fail("runupRhythm", "event-not-found");
  else {
    const times = events.contacts.map((i) => frames[i].t);
    const gaps = times.slice(1).map((t, i) => t - times[i]).slice(-5);
    if (gaps.length < 3) fail("runupRhythm", "too-few-steps");
    else {
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
      set("runupRhythm", Math.round((sd / mean) * 100));
    }
  }

  if (view === "side") {
    fail("headWobble", "needs-behind-view");
    fail("headAtRelease", "needs-behind-view");
    fail("trunkLeanSideways", "needs-behind-view");

    if (!bfc) {
      fail("runupSpeed", "event-not-found");
      fail("slowingIn", "event-not-found");
    } else {
      const speed = hipSpeed(bfc.t - 0.6, bfc.t) ?? hipSpeed(bfc.t - 0.35, bfc.t);
      if (speed !== null) set("runupSpeed", round2(speed));
      const prior = events.contacts.filter((i) => frames[i].t < bfc.t - 0.08).at(-1);
      if (prior === undefined) fail("slowingIn", "too-few-steps");
      else {
        const stride = bfc.t - frames[prior].t;
        const before = hipSpeed(frames[prior].t - stride, frames[prior].t);
        const now = hipSpeed(bfc.t - 0.08, bfc.t + 0.08);
        if (before !== null && now !== null && before > 0.3) set("slowingIn", Math.round((now / before) * 100));
      }
    }

    for (const [key, frame] of [["frontKneeFfc", ffc], ["frontKneeRel", rel]] as const) {
      if (!frame) {
        fail(key, "event-not-found");
        continue;
      }
      const h = seen(frame, s.frontHip), k = seen(frame, s.frontKnee), a = seen(frame, s.frontAnkle);
      if (h && k && a) set(key, round(angleBetween(h.x - k.x, h.y - k.y, a.x - k.x, a.y - k.y), 5));
    }

    if (!rel) fail("trunkLeanForward", "event-not-found");
    else {
      const h = hips(rel), sh = shoulders(rel);
      if (h && sh && direction) {
        set("trunkLeanForward", round((Math.atan2((sh.x - h.x) * direction, h.y - sh.y) * 180) / Math.PI, 5));
      }
    }

    if (!ffc) fail("armAtFfc", "event-not-found");
    else {
      const h = hips(ffc), sh = shoulders(ffc), sj = seen(ffc, s.shoulder), w = seen(ffc, s.wrist);
      if (h && sh && sj && w) set("armAtFfc", round(angleBetween(sh.x - h.x, sh.y - h.y, w.x - sj.x, w.y - sj.y), 5));
    }
  } else {
    for (const key of ["runupSpeed", "slowingIn", "frontKneeFfc", "frontKneeRel", "trunkLeanForward", "armAtFfc"] as const) {
      fail(key, "needs-side-view");
    }
    // Camera behind the bowler: image left is the bowler's left. Positive values are
    // away from the bowling arm side.
    const away = arm === "right" ? -1 : 1;
    const widths = frames.flatMap((f) => {
      const l = seen(f, LM.leftShoulder), r = seen(f, LM.rightShoulder);
      return l && r ? [distance(l, r)] : [];
    });
    const width = percentile(widths, 0.75);

    if (!rel) {
      fail("headWobble", "event-not-found");
      fail("headAtRelease", "event-not-found");
      fail("trunkLeanSideways", "event-not-found");
    } else if (width) {
      const offsets = frames
        .filter((f) => f.t >= (bfc?.t ?? rel.t) - 0.5 && f.t <= rel.t)
        .flatMap((f) => {
          const nose = seen(f, LM.nose), h = hips(f);
          return nose && h ? [(nose.x - h.x) / width] : [];
        });
      if (offsets.length >= 8) {
        const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
        set("headWobble", round2(Math.sqrt(offsets.reduce((a, o) => a + (o - mean) ** 2, 0) / offsets.length)));
      }
      const nose = seen(rel, LM.nose), foot = seen(rel, s.frontAnkle);
      if (nose && foot) set("headAtRelease", round2(((nose.x - foot.x) * away) / width));
      const h = hips(rel), sh = shoulders(rel);
      if (h && sh) set("trunkLeanSideways", round((Math.atan2((sh.x - h.x) * away, h.y - sh.y) * 180) / Math.PI, 5));
    }
  }

  // Non-bowling arm: its highest point, then when it has clearly started down.
  if (!rel) {
    fail("nonBowlingArmPeak", "event-not-found");
    fail("nonBowlingArmPull", "event-not-found");
    fail("releaseHeight", "event-not-found");
    fail("followThrough", "event-not-found");
    return out;
  }
  const start = (bfc?.t ?? rel.t - 0.5) - 0.3;
  const arms = frames.flatMap((f) => {
    if (f.t < start || f.t > rel.t) return [];
    const w = seen(f, s.offWrist), sh = seen(f, s.offShoulder);
    const top = shoulders(f), base = hips(f);
    return w && sh && top && base ? [{ t: f.t, h: (sh.y - w.y) / Math.max(1, distance(top, base)) }] : [];
  });
  if (arms.length >= 5) {
    const peak = arms.reduce((a, b) => (b.h > a.h ? b : a));
    set("nonBowlingArmPeak", round2(peak.h));
    const pull = arms.find((a) => a.t > peak.t && a.h < peak.h - 0.2);
    if (!ffc) fail("nonBowlingArmPull", "event-not-found");
    else if (pull) set("nonBowlingArmPull", round((pull.t - ffc.t) * 1000, 10));
  }

  const wrist = seen(rel, s.wrist);
  const ground: Point | null = seen(rel, s.frontAnkle);
  if (wrist && ground) set("releaseHeight", round2((ground.y + 0.04 * height - wrist.y) / height));

  const laterIndex = nearest(frames, rel.t + 0.4, 0.07);
  if (laterIndex === null) fail("followThrough", "clip-ends");
  else {
    const later = frames[laterIndex];
    const a = hips(rel), b = hips(later), topA = shoulders(rel), topB = shoulders(later);
    if (a && b) {
      if (view === "side" && direction) set("followThrough", round2(((b.x - a.x) * direction) / height));
      else if (view === "behind" && topA && topB) {
        // Moving away from the camera shows up as the bowler getting smaller.
        const shrink = Math.max(0, 1 - distance(topB, b) / Math.max(1, distance(topA, a)));
        set("followThrough", round2(distance(a, b) / height + shrink));
      }
    }
  }
  return out;
}
