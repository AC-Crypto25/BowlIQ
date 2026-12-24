import type { Confidence } from "@/lib/types";

const LOOK: Record<Confidence, { dots: string; text: string }> = {
  high: { dots: "●●●", text: "High confidence" },
  medium: { dots: "●●○", text: "Medium confidence" },
  low: { dots: "●○○", text: "Low confidence" },
};

/** Shown with words and shape, never by colour alone. */
export function ConfidenceBadge({ level }: { level: Confidence }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-sm">
      <span aria-hidden="true">{LOOK[level].dots}</span>
      {LOOK[level].text}
    </span>
  );
}
