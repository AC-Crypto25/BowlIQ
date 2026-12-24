import { describe, expect, it } from "vitest";
import { detectMotion, estimateShift, maskBody } from "../../lib/ball/motion-detector";
import { proposeFrames } from "../../lib/ball/proposals";
import { fitBallPath, type FrameCandidates } from "../../lib/ball/tracker";
import { type Clip, type ClipOptions, makeClip } from "../fixtures/synth";

function run(clip: Clip) {
  const window: FrameCandidates[] = [];
  for (let f = 1; f < clip.frames.length - 1; f++) {
    window.push({
      frame: f,
      t: clip.times[f],
      candidates: detectMotion(clip.frames[f - 1], clip.frames[f], clip.frames[f + 1]),
    });
  }
  const path = fitBallPath(window, clip.width);
  const proposal = proposeFrames({
    path,
    times: clip.times,
    hand: clip.hand,
    poseRelease: null,
    ballDiameter: 9,
    style: "pace",
    calibration: null,
    imageWidth: clip.width,
  });
  return { path: proposal.path, proposal };
}

function score(name: string, count: number, options: Omit<ClipOptions, "seed">) {
  let both = 0;
  const misses: string[] = [];
  let bounces = 0, bouncesRight = 0;
  for (let seed = 1; seed <= count; seed++) {
    const clip = makeClip({ seed, ...options });
    const { path, proposal } = run(clip);
    const dr = proposal.releaseFrame - clip.release, da = proposal.arrivalFrame - clip.arrival;
    if (Math.abs(dr) <= 1 && Math.abs(da) <= 1) both++;
    else misses.push(`seed ${seed}: release ${dr}, arrival ${da}`);
    if (clip.bounce !== null) {
      bounces++;
      if (path?.bounce && Math.abs(path.bounce.frame - clip.bounce) <= 2) bouncesRight++;
    }
  }
  const rate = both / count;
  console.log(`${name}: both endpoints within 1 frame ${both}/${count}; bounce within 2 frames ${bouncesRight}/${bounces}`);
  if (misses.length) console.log(misses.join("\n"));
  return { rate, bounceRate: bounces ? bouncesRight / bounces : 1 };
}

describe("motion detector and path fitter on synthetic clips", () => {
  it("finds both endpoints within one frame on at least 90% of clean 60 FPS clips", () => {
    const { rate, bounceRate } = score("clean", 20, {});
    expect(rate).toBeGreaterThanOrEqual(0.9);
    expect(bounceRate).toBeGreaterThanOrEqual(0.8);
  });

  it("copes with sensor noise", () => {
    expect(score("noise", 8, { noise: 8 }).rate).toBeGreaterThanOrEqual(0.75);
  });

  it("copes with camera shake", () => {
    expect(score("shake", 8, { shake: 5 }).rate).toBeGreaterThanOrEqual(0.75);
  });

  it("handles a full toss without inventing a bounce", () => {
    const { path } = run(makeClip({ seed: 3, fullToss: true }));
    expect(path).not.toBeNull();
    expect(path!.bounce).toBeNull();
  });

  it("reports low confidence when there is no ball", () => {
    const { path, proposal } = run(makeClip({ seed: 2, noBall: true }));
    expect(path).toBeNull();
    expect(proposal.confidence).toBe("low");
    expect(proposal.arrivalSeen).toBe(false);
  });
});

describe("helpers", () => {
  it("measures a camera shift", () => {
    const clip = makeClip({ seed: 5, noBall: true });
    const base = clip.frames[0];
    const moved = { ...base, data: new Uint8Array(base.data.length) };
    for (let y = 0; y < base.height; y++) {
      for (let x = 0; x < base.width; x++) {
        const sx = Math.min(base.width - 1, Math.max(0, x - 7));
        const sy = Math.min(base.height - 1, Math.max(0, y - 3));
        moved.data[y * base.width + x] = base.data[sy * base.width + sx];
      }
    }
    expect(estimateShift(base, moved)).toEqual({ dx: 7, dy: 3 });
  });

  it("masks the body but keeps the bowling hand", () => {
    const body = [{ ax: 0, ay: 0, bx: 0, by: 100, r: 10 }];
    const candidates = [
      { x: 2, y: 50, score: 1 },
      { x: 3, y: 5, score: 1 },
      { x: 60, y: 50, score: 1 },
    ];
    expect(maskBody(candidates, body, { x: 0, y: 0, r: 12 })).toEqual([candidates[1], candidates[2]]);
  });
});
