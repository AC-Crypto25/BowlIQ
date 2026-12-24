"use client";

import { FrameView } from "@/components/frame-picker/FrameView";
import { useFrame } from "@/components/frame-picker/useFrame";
import { boundingBox } from "@/lib/pose/tracking";
import type { Landmark } from "@/lib/pose/types";
import type { VideoReader } from "@/lib/video/reader";

export function PickBowler(props: {
  reader: VideoReader;
  frame: number;
  people: Landmark[][];
  onPick: (person: number) => void;
  onSkip: () => void;
}) {
  const { image } = useFrame(props.reader, props.frame);
  const boxes = props.people.flatMap((p, person) => {
    const box = boundingBox(p);
    return box ? [{ ...box, person }] : [];
  });
  return (
    <section className="panel flex flex-col gap-3">
      <h2>Who is bowling?</h2>
      <p>More than one person is in view. Tap the bowler, or choose a number.</p>
      <FrameView
        image={image}
        width={props.reader.info.width}
        height={props.reader.info.height}
        description={`A frame with ${boxes.length} people, each in a numbered box`}
        boxes={boxes.map((b, i) => ({ ...b, label: String(i + 1) }))}
        onTap={(p) => {
          // The smallest box containing the tap, so a person in front does not hide one behind.
          const hit = boxes
            .filter((b) => p.x >= b.x - 10 && p.x <= b.x + b.width + 10 && p.y >= b.y - 10 && p.y <= b.y + b.height + 10)
            .sort((a, b) => a.width * a.height - b.width * b.height)[0];
          if (hit) props.onPick(hit.person);
        }}
      />
      <div className="flex flex-wrap gap-2">
        {boxes.map((b, i) => (
          <button key={b.person} type="button" className="btn btn-primary" onClick={() => props.onPick(b.person)}>
            Person {i + 1}
          </button>
        ))}
        <button type="button" className="btn" onClick={props.onSkip}>
          Skip body tracking
        </button>
      </div>
    </section>
  );
}
