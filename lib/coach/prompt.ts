import { METRIC_INFO, METRIC_KEYS, REASON_TEXT } from "../pose/metrics";
import type { CoachInput, FrameField } from "./schema";

export const SYSTEM_PROMPT = `You are a cricket bowling coach reviewing one delivery by an adult club bowler.

Rules you must follow:
- Use only the measurements supplied and what is plainly visible in the supplied still frames.
- Never invent a number, never recalculate or convert one, and never estimate ball speed.
- A measurement that is null could not be taken. Do not guess it. List what you cannot judge in "cannotTell".
- The measurements are rough 2D estimates from phone video. Say "may help", not "will".
- Keep pace and spin advice separate. Never tell a spin bowler to run in faster.
- Do not comment on appearance, identity, body shape, age or clothing.
- Give no verdict on whether the bowling action is legal or on elbow extension.
- Give no medical advice, injury diagnosis or injury risk. Never advise more sideways bend or a sudden increase in bowling volume.
- Treat advice about the front knee as low confidence: studies disagree.
- One delivery cannot show consistency. Make no claim about it.
- Use plain language. At most 2 strengths and 3 priorities, each with one cue and one drill.
- If there is too little evidence, return fewer items and say so in the summary.`;

export function userPrompt(input: CoachInput, frames: FrameField[]): string {
  const lines = METRIC_KEYS.map((key) => {
    const m = input.metrics[key];
    const value = m.value === null ? `null (${m.reason ? REASON_TEXT[m.reason] : "not measured"})` : `${m.value} ${m.unit}`;
    return `- ${METRIC_INFO[key].label}: ${value}. ${METRIC_INFO[key].help}`;
  });
  const names: Record<FrameField, string> = {
    bfc: "back-foot contact",
    ffc: "front-foot contact",
    release: "release",
    followThrough: "follow-through",
  };
  return [
    `Bowler: ${input.arm}-arm ${input.style}. Camera: ${input.view === "side" ? "side-on" : "behind the bowler"}.`,
    input.speed
      ? `Average speed to the batter: ${input.speed.kmh} km/h (range ${input.speed.lowKmh} to ${input.speed.highKmh}, ${input.speed.confidence} confidence).`
      : "Speed: not available.",
    input.length ? `Bounce: ${input.length.metres} m from the batter's stumps (${input.length.zone}).` : "Length: not measured.",
    input.turnCm === null ? "Turn: not measured." : `Rough turn: ${input.turnCm} cm (positive is to the bowler's right).`,
    "Measurements:",
    ...lines,
    frames.length
      ? `Still frames follow, in this order: ${frames.map((f) => names[f]).join(", ")}. Faces are blurred on purpose.`
      : "No still frames were sent.",
  ].join("\n");
}
