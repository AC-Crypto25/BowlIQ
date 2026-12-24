/** Quick feedback: a typed list of rules that run entirely on the device. */
import type { LengthZone } from "../config";
import { ZONE_LABELS } from "../physics/length";
import { formatMetric, METRIC_INFO, METRIC_KEYS, type MetricKey, type Metrics, REASON_TEXT } from "../pose/metrics";
import type { Confidence, Style, View } from "../types";
import type { CoachReport } from "./schema";

export interface RuleContext {
  style: Style;
  view: View;
  metrics: Metrics;
  length: { lengthM: number; zone: LengthZone } | null;
}

type Values = Record<MetricKey, number>;

interface Text {
  title: string;
  why: string;
  cue: string;
  drill: string;
}

export interface Rule {
  id: string;
  /** Measurements that must exist for the rule to run. */
  requires: MetricKey[];
  needsLength?: boolean;
  condition: (v: Values, ctx: RuleContext) => boolean;
  /** Lower is more important. */
  priority: number;
  finding: (v: Values, ctx: RuleContext) => string;
  text: Record<Style, Text>;
  /** How strong the evidence behind the advice is. */
  evidence: Confidence;
}

export interface Strength {
  id: string;
  requires: MetricKey[];
  needsLength?: boolean;
  condition: (v: Values, ctx: RuleContext) => boolean;
  title: string;
  finding: (v: Values, ctx: RuleContext) => string;
}

const same = (text: Text): Record<Style, Text> => ({ pace: text, spin: text });

export const RULES: Rule[] = [
  {
    id: "slowing-into-crease",
    requires: ["slowingIn"],
    condition: (v, c) => v.slowingIn < (c.style === "pace" ? 80 : 60),
    priority: 1,
    finding: (v) => `Your hips were moving at ${v.slowingIn}% of the previous stride's speed at back-foot contact.`,
    text: {
      pace: {
        title: "You slow down into the crease",
        why: "Carrying speed into delivery is linked with faster bowling in studies of fast bowlers, so keeping it may help.",
        cue: "Run through the crease.",
        drill: "Bowl from a shorter run-up, building speed all the way, and finish several strides past the crease.",
      },
      spin: {
        title: "Your momentum stalls before delivery",
        why: "A steady walk or trot through the crease may help you pivot and get your body into the ball.",
        cue: "Keep your hips moving towards the batter.",
        drill: "Walk-through bowling: three even steps, pivot, and carry on past the crease.",
      },
    },
    evidence: "medium",
  },
  {
    id: "uneven-rhythm",
    requires: ["runupRhythm"],
    condition: (v) => v.runupRhythm > 18,
    priority: 3,
    finding: (v) => `The time between your steps varied by ${v.runupRhythm}%.`,
    text: {
      pace: {
        title: "Uneven run-up rhythm",
        why: "A repeatable rhythm may help you arrive at the crease in the same position each ball.",
        cue: "Same beat every time.",
        drill: "Mark your run-up and count your steps aloud on ten run-throughs without a ball.",
      },
      spin: {
        title: "Uneven approach rhythm",
        why: "A repeatable approach may help you land in the same position each ball.",
        cue: "Count your steps: one, two, three, bowl.",
        drill: "Bowl an over saying your step count aloud, keeping the same beat.",
      },
    },
    evidence: "low",
  },
  {
    id: "head-falling-away",
    requires: ["headAtRelease"],
    condition: (v) => v.headAtRelease > 0.6,
    priority: 2,
    finding: (v) => `At release your head was ${v.headAtRelease} shoulder widths to the non-bowling side of your front foot.`,
    text: same({
      title: "Head falling away",
      why: "Keeping your head nearer the line of your front foot may help your direction.",
      cue: "Eyes on the target, head over your front foot.",
      drill: "Target bowling: watch a marker on the pitch until the ball has landed.",
    }),
    evidence: "low",
  },
  {
    id: "head-wobble",
    requires: ["headWobble"],
    condition: (v) => v.headWobble > 0.25,
    priority: 4,
    finding: (v) => `Your head moved ${v.headWobble} shoulder widths from side to side relative to your hips.`,
    text: same({
      title: "Head moving side to side",
      why: "A quieter head may help you judge your line.",
      cue: "Keep your eyes level.",
      drill: "Run through along a straight line on the ground while looking at a fixed target.",
    }),
    evidence: "low",
  },
  {
    id: "non-bowling-arm-early",
    requires: ["nonBowlingArmPull"],
    condition: (v) => v.nonBowlingArmPull < -100,
    priority: 4,
    finding: (v) => `Your non-bowling arm started down ${Math.abs(v.nonBowlingArmPull)} ms before your front foot landed.`,
    text: {
      pace: {
        title: "Non-bowling arm drops early",
        why: "Holding the front arm up until your front foot lands may help you stay tall and turn later.",
        cue: "Reach up, then pull as you land.",
        drill: "Standing-start deliveries: hold the front arm high until you feel the front foot land.",
      },
      spin: {
        title: "Leading arm drops early",
        why: "Keeping the leading arm up a little longer may help your pivot and your shape on the ball.",
        cue: "Point at the batter until you pivot.",
        drill: "Bowl from a standing position, pointing your leading arm at the target before each pivot.",
      },
    },
    evidence: "low",
  },
  {
    id: "front-knee-collapsing",
    requires: ["frontKneeFfc", "frontKneeRel"],
    condition: (v) => v.frontKneeRel <= v.frontKneeFfc - 15 || v.frontKneeRel < 140,
    priority: 5,
    finding: (v) => `Your front knee was ${v.frontKneeFfc}° at front-foot contact and ${v.frontKneeRel}° at release.`,
    text: {
      pace: {
        title: "Front knee gives way",
        why: "One study linked a straighter front leg with faster bowling; a later one found no clear effect, so treat this as a lower-confidence cue.",
        cue: "Brace and bowl over the front leg.",
        drill: "From two or three steps, land and hold your finish over a firm front leg. Build up gently.",
      },
      spin: {
        title: "Front knee bends a lot",
        why: "A firmer front leg may help you pivot over it and keep your release height. The evidence for this is limited.",
        cue: "Bowl up and over the front leg.",
        drill: "Pivot drill: from your delivery stride, turn over the front foot and finish tall.",
      },
    },
    evidence: "low",
  },
  {
    id: "low-release",
    requires: ["releaseHeight"],
    condition: (v, c) => v.releaseHeight < (c.style === "pace" ? 1.05 : 0.95),
    priority: 5,
    finding: (v) => `You released the ball at ${v.releaseHeight} times your standing height in the picture.`,
    text: {
      pace: {
        title: "Low release for your height",
        why: "A taller position at release may help bounce. If a lower arm is your natural action, keep it comfortable.",
        cue: "Stand tall and reach.",
        drill: "Bowl over a light target string from a short run, finishing with a high arm. Do not force extra side bend.",
      },
      spin: {
        title: "Low release for your height",
        why: "More height may help the ball drop and bounce. A round-arm action can be deliberate.",
        cue: "Get tall through the pivot.",
        drill: "Flight drill: land the ball on a target after sending it above the batter's eye line.",
      },
    },
    evidence: "low",
  },
  {
    id: "arm-early",
    requires: ["armAtFfc"],
    condition: (v) => v.armAtFfc < 60,
    priority: 3,
    finding: (v) => `When your front foot landed, your bowling arm was already ${v.armAtFfc}° from the line of your trunk.`,
    text: {
      pace: {
        title: "Bowling arm comes through early",
        why: "A later arm swing is linked with faster bowling in one study of fast bowlers, so a little more delay may help.",
        cue: "Land first, then let the arm come.",
        drill: "Step-and-bowl: pause as your front foot lands with the ball still behind you, then release.",
      },
      spin: {
        title: "Bowling arm is ahead of your pivot",
        why: "Letting the pivot lead the arm may help you get body into the ball.",
        cue: "Pivot, then release.",
        drill: "Slow-motion pivots: hips turn first, arm follows.",
      },
    },
    evidence: "low",
  },
  {
    id: "cut-off-follow-through",
    requires: ["followThrough"],
    condition: (v, c) => v.followThrough < (c.style === "pace" ? 0.25 : 0.08),
    priority: 4,
    finding: (v) => `In the 0.4 s after release you moved ${v.followThrough} body heights on.`,
    text: {
      pace: {
        title: "Cut-off follow-through",
        why: "Letting your run carry on may help you slow down gradually and keep your speed up to release.",
        cue: "Chase your ball, then peel off the pitch.",
        drill: "Bowl and jog five steps towards the target side before stopping.",
      },
      spin: {
        title: "Short follow-through",
        why: "Completing the pivot may help you put your body behind the ball.",
        cue: "Finish with your back leg coming through.",
        drill: "Exaggerate the finish: back foot steps past the front foot after every ball.",
      },
    },
    evidence: "low",
  },
  {
    id: "length",
    requires: [],
    needsLength: true,
    condition: (_v, c) => c.length!.zone !== "good",
    priority: 2,
    finding: (_v, c) => `The ball bounced ${c.length!.lengthM} m from the batter's stumps (${ZONE_LABELS[c.length!.zone].toLowerCase()}).`,
    text: {
      pace: {
        title: "Outside the good length zone",
        why: "A good length is usually harder to play. Ignore this if you meant to bowl this length.",
        cue: "Pick your spot before you run in.",
        drill: "Put a marker 6 to 8 m from the stumps and count how often you hit that band.",
      },
      spin: {
        title: "Outside the good length zone",
        why: "A good length gives the ball room to work. Ignore this if you meant to bowl this length.",
        cue: "Watch your spot, not the batter.",
        drill: "Put a marker 3 to 5 m from the stumps and count how often you hit that band.",
      },
    },
    evidence: "medium",
  },
];

export const STRENGTHS: Strength[] = [
  {
    id: "good-length",
    requires: [],
    needsLength: true,
    condition: (_v, c) => c.length!.zone === "good",
    title: "Good length",
    finding: (_v, c) => `The ball bounced ${c.length!.lengthM} m from the batter's stumps.`,
  },
  {
    id: "kept-speed",
    requires: ["slowingIn"],
    condition: (v) => v.slowingIn >= 95,
    title: "You keep your momentum",
    finding: (v) => `Your hips kept ${v.slowingIn}% of their speed into back-foot contact.`,
  },
  {
    id: "straight-front-leg",
    requires: ["frontKneeRel"],
    condition: (v) => v.frontKneeRel >= 165,
    title: "Firm front leg",
    finding: (v) => `Your front knee was ${v.frontKneeRel}° at release.`,
  },
  {
    id: "head-steady",
    requires: ["headAtRelease"],
    condition: (v) => Math.abs(v.headAtRelease) <= 0.35,
    title: "Head over your front foot",
    finding: (v) => `Your head was within ${Math.abs(v.headAtRelease)} shoulder widths of your front foot at release.`,
  },
  {
    id: "steady-rhythm",
    requires: ["runupRhythm"],
    condition: (v) => v.runupRhythm <= 10,
    title: "Even run-up rhythm",
    finding: (v) => `Your step timing varied by only ${v.runupRhythm}%.`,
  },
  {
    id: "high-release",
    requires: ["releaseHeight"],
    condition: (v, c) => v.releaseHeight >= (c.style === "pace" ? 1.18 : 1.08),
    title: "High release",
    finding: (v) => `You released the ball at ${v.releaseHeight} times your standing height.`,
  },
  {
    id: "full-follow-through",
    requires: ["followThrough"],
    condition: (v, c) => v.followThrough >= (c.style === "pace" ? 0.5 : 0.2),
    title: "Full follow-through",
    finding: (v) => `You carried on ${v.followThrough} body heights in the 0.4 s after release.`,
  },
];

/** Below this many measurements there is not enough to coach from. */
export const MIN_MEASUREMENTS = 3;

export function measuredCount(metrics: Metrics): number {
  return METRIC_KEYS.filter((key) => metrics[key].value !== null).length;
}

export function cannotTell(metrics: Metrics): string[] {
  return METRIC_KEYS.flatMap((key) => {
    const m = metrics[key];
    // Measurements that belong to the other camera angle are not worth listing.
    if (m.value !== null || m.reason === "needs-side-view" || m.reason === "needs-behind-view") return [];
    return [`${METRIC_INFO[key].label}: ${m.reason ? REASON_TEXT[m.reason] : formatMetric(m)}`];
  });
}

export function quickFeedback(ctx: RuleContext): CoachReport {
  const values = Object.fromEntries(METRIC_KEYS.map((k) => [k, ctx.metrics[k].value ?? NaN])) as Values;
  const runs = (rule: Rule | Strength) =>
    rule.requires.every((key) => ctx.metrics[key].value !== null) && (!rule.needsLength || ctx.length !== null) &&
    rule.condition(values, ctx);

  const priorities = RULES.filter(runs)
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 3)
    .map((rule) => {
      const text = rule.text[ctx.style];
      return {
        title: text.title,
        evidence: rule.finding(values, ctx),
        whyItMatters: text.why,
        cue: text.cue,
        drill: text.drill,
        confidence: rule.evidence,
      };
    });
  const strengths = STRENGTHS.filter(runs)
    .slice(0, 1)
    .map((s) => ({ title: s.title, evidence: s.finding(values, ctx) }));

  const enough = measuredCount(ctx.metrics) >= MIN_MEASUREMENTS;
  let summary: string;
  if (!enough) summary = "There were too few measurements to give much feedback. The filming guide shows how to get more from a video.";
  else if (!priorities.length) summary = "Nothing stood out as a clear thing to change on this delivery.";
  else summary = `${priorities.length === 1 ? "One thing" : `${priorities.length} things`} to work on, most important first. These come from one delivery.`;
  return { summary, strengths, priorities, cannotTell: cannotTell(ctx.metrics) };
}
