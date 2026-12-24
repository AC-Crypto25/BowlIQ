import { describe, expect, it } from "vitest";
import { bounceLength, lengthZone } from "../../lib/physics/length";
import { calibrateBehind, calibrateSide, measureDistance, sideS, sideU, toGround, toImage } from "../../lib/physics/pitch";
import { calculateSpeed, defaultDistance } from "../../lib/physics/speed";
import { estimateTurn } from "../../lib/physics/turn";
import { captureFpsFromTags, effectiveFps, elapsedSeconds, frameIndexAt, looksSpeedRamped, timeScale } from "../../lib/video/timing";

const even = (fps: number, count: number) => Array.from({ length: count }, (_, i) => i / fps);

describe("speed", () => {
  it("matches the required case: 31 frames at 60 FPS over 18.5 m", () => {
    const elapsed = elapsedSeconds(even(60, 100), 10, 41, { slowMotion: false, captureFps: null });
    const out = calculateSpeed({ distanceM: 18.5, elapsedS: elapsed, frames: 31, distanceErrorM: 0.5 });
    if (!out.ok) throw new Error(out.reason);
    expect(elapsed).toBeCloseTo(0.5167, 4);
    expect(out.result.ms).toBeCloseTo(35.81, 2);
    expect(out.result.kmh).toBeCloseTo(128.9, 1);
    expect(out.result.mph).toBeCloseTo(80.1, 1);
    expect(out.result.lowKmh).toBeCloseTo(121.5, 1);
    expect(out.result.highKmh).toBeCloseTo(136.8, 1);
    expect(out.result.plausible).toBe(true);
  });

  it("scales the default distance with the pitch length", () => {
    expect(defaultDistance(20.12)).toBeCloseTo(18.5, 6);
    expect(defaultDistance(18)).toBeCloseTo(16.38, 6);
  });

  it.each([30, 60, 120, 240])("gives the same speed for half a second at %i FPS", (fps) => {
    const frames = fps / 2;
    const out = calculateSpeed({ distanceM: 18.5, elapsedS: frames / fps, frames, distanceErrorM: 0.5 });
    expect(out.ok && out.result.kmh).toBeCloseTo(133.2, 1);
  });

  it("rejects fewer than three frames and flags implausible speeds without clamping", () => {
    expect(calculateSpeed({ distanceM: 18.5, elapsedS: 0.03, frames: 2, distanceErrorM: 0.5 }).ok).toBe(false);
    const fast = calculateSpeed({ distanceM: 18.5, elapsedS: 0.2, frames: 12, distanceErrorM: 0.5 });
    expect(fast.ok && fast.result.plausible).toBe(false);
    expect(fast.ok && fast.result.kmh).toBeCloseTo(333, 0);
  });
});

describe("timing", () => {
  it("uses real timestamps when frame spacing is uneven", () => {
    const stamps = [0, 0.016, 0.05, 0.066, 0.1, 0.117];
    expect(elapsedSeconds(stamps, 1, 5, { slowMotion: false, captureFps: null })).toBeCloseTo(0.101, 6);
  });

  it("uses the capture rate for a 240 FPS clip saved at 30 FPS", () => {
    const stamps = even(30, 300);
    const options = { slowMotion: true, captureFps: 240 };
    expect(elapsedSeconds(stamps, 100, 224, options)).toBeCloseTo(124 / 240, 8);
    expect(effectiveFps(stamps, options)).toBe(240);
    expect(timeScale(stamps, options)).toBeCloseTo(8, 6);
    expect(() => elapsedSeconds(stamps, 0, 5, { slowMotion: true, captureFps: null })).toThrow();
  });

  it("finds the frame on screen at a given time", () => {
    const stamps = [0, 0.016, 0.05, 0.066];
    expect(frameIndexAt(stamps, 0.049)).toBe(1);
    expect(frameIndexAt(stamps, 0.05)).toBe(2);
    expect(frameIndexAt(stamps, 9)).toBe(3);
  });

  it("notices a speed-ramped clip but not a single dropped frame", () => {
    const ramp = [...even(30, 60), ...even(240, 120).map((t) => t + 2)];
    expect(looksSpeedRamped(ramp)).toBe(true);
    const dropped = even(60, 200).filter((_, i) => i !== 50);
    expect(looksSpeedRamped(dropped)).toBe(false);
  });

  it("reads capture rate metadata to prefill the form", () => {
    expect(captureFpsFromTags({ "com.android.capture.fps": "240.000" })).toBe(240);
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setFloat32(0, 120);
    expect(captureFpsFromTags({ "com.android.capture.fps": bytes })).toBe(120);
    expect(captureFpsFromTags({ title: "nets" })).toBeNull();
  });
});

/** A simple pinhole camera: ground point (w, s) to pixels. */
function sideCamera(s: number, height = 0) {
  const depth = 12 + 0.15 * s;
  return { x: 960 + (1400 * (s - 10)) / depth, y: 540 + (1400 * (1.5 - height)) / depth };
}
function behindCamera(w: number, s: number, height = 0) {
  const depth = s + 6;
  return { x: 960 + (1600 * w) / depth, y: 400 + (1600 * (2.2 - height)) / depth };
}

describe("side-on calibration", () => {
  const marks = {
    bowlerStumps: sideCamera(0),
    bowlerCrease: sideCamera(1.22),
    batterCrease: sideCamera(18.9),
    batterStumps: sideCamera(20.12),
  };

  it("recovers distances within 0.05 m from projected points", () => {
    const out = calibrateSide(marks, 20.12, 1920);
    if (!out.ok) throw new Error(out.reason);
    for (const s of [0, 1.5, 7, 12.3, 18.9]) expect(Math.abs(sideS(out.calibration, sideCamera(s).x) - s)).toBeLessThan(0.05);
    expect(sideU(out.calibration, 7)).toBeCloseTo(sideCamera(7).x, 3);
    expect(out.calibration.reducedConfidence).toBe(false);
  });

  it("works when the bowler runs right to left, with three or two marks", () => {
    const mirror = (p: { x: number; y: number }) => ({ x: 1920 - p.x, y: p.y });
    const three = calibrateSide(
      { bowlerStumps: mirror(marks.bowlerStumps), batterCrease: mirror(marks.batterCrease), batterStumps: mirror(marks.batterStumps) },
      20.12,
      1920,
    );
    expect(three.ok && sideS(three.calibration, 1920 - sideCamera(9).x)).toBeCloseTo(9, 1);
    const two = calibrateSide({ bowlerStumps: marks.bowlerStumps, batterStumps: marks.batterStumps }, 20.12, 1920);
    expect(two.ok && two.calibration.reducedConfidence).toBe(true);
  });

  it("rejects marks that are out of order, identical or inconsistent", () => {
    expect(calibrateSide({ ...marks, bowlerCrease: marks.batterCrease, batterCrease: marks.bowlerCrease }, 20.12, 1920).ok).toBe(false);
    expect(calibrateSide({ ...marks, bowlerCrease: marks.bowlerStumps }, 20.12, 1920).ok).toBe(false);
    expect(calibrateSide({ ...marks, bowlerCrease: { x: marks.bowlerCrease.x + 260, y: 0 } }, 20.12, 1920).ok).toBe(false);
    expect(calibrateSide({ bowlerStumps: marks.bowlerStumps }, 20.12, 1920).ok).toBe(false);
  });

  it("uses the marked distance in place of the default, with the smaller error", () => {
    const out = calibrateSide(marks, 20.12, 1920);
    if (!out.ok) throw new Error(out.reason);
    const errors = { defaultM: 0.5, markedM: 0.25 };
    const d = measureDistance(out.calibration, sideCamera(1.4, 2), sideCamera(18.2, 0.7), 18.5, errors);
    expect(d.source).toBe("marked");
    expect(d.errorM).toBe(0.25);
    expect(Math.abs(d.distanceM - 16.8)).toBeLessThan(0.3);
    expect(measureDistance(out.calibration, null, sideCamera(18), 18.5, errors).source).toBe("default");
    expect(measureDistance(null, null, null, 18.5, errors).distanceM).toBe(18.5);
  });
});

describe("behind-the-bowler calibration, length and turn", () => {
  const marks = {
    bowlerLeft: behindCamera(-1.525, 1.22),
    bowlerRight: behindCamera(1.525, 1.22),
    batterLeft: behindCamera(-1.525, 18.9),
    batterRight: behindCamera(1.525, 18.9),
  };
  const calibrated = () => {
    const out = calibrateBehind(marks, 20.12);
    if (!out.ok) throw new Error(out.reason);
    return out.calibration;
  };

  it("recovers ground points within 0.05 m", () => {
    const cal = calibrated();
    for (const [w, s] of [[0, 10], [-1, 14], [0.8, 3], [0.2, 19.5]]) {
      const g = toGround(cal, behindCamera(w, s));
      expect(Math.hypot(g.w - w, g.s - s)).toBeLessThan(0.05);
    }
    expect(toImage(cal, 0.5, 9).x).toBeCloseTo(behindCamera(0.5, 9).x, 3);
  });

  it("rejects swapped marks", () => {
    expect(calibrateBehind({ ...marks, bowlerLeft: marks.bowlerRight, bowlerRight: marks.bowlerLeft }, 20.12).ok).toBe(false);
    expect(calibrateBehind({ ...marks, batterLeft: marks.bowlerLeft, batterRight: marks.bowlerRight }, 20.12).ok).toBe(false);
    expect(calibrateBehind({ bowlerLeft: marks.bowlerLeft }, 20.12).ok).toBe(false);
  });

  it("does not use a behind-view calibration to place an airborne ball", () => {
    const d = measureDistance(calibrated(), { x: 1, y: 1 }, { x: 2, y: 2 }, 18.5, { defaultM: 0.5, markedM: 0.25 });
    expect(d.source).toBe("default");
  });

  it("classifies length, with thresholds scaled on a short pitch", () => {
    expect(lengthZone(1.9, "pace", 20.12)).toBe("yorker");
    expect(lengthZone(4, "pace", 20.12)).toBe("full");
    expect(lengthZone(7, "pace", 20.12)).toBe("good");
    expect(lengthZone(8.5, "pace", 20.12)).toBe("short");
    expect(lengthZone(5.5, "spin", 20.12)).toBe("short");
    expect(lengthZone(7.5, "pace", 16)).toBe("short");
    expect(bounceLength(13.02, "pace", 20.12)).toEqual({ lengthM: 7.1, zone: "good" });
    expect(bounceLength(25, "pace", 20.12)).toBeNull();
  });

  it("estimates turn to the nearest 5 cm with its direction", () => {
    const cal = calibrated();
    const sRel = 1.22, sBounce = 14, sArr = 18.9;
    for (const [turnM, direction] of [[0.3, "right"], [-0.25, "left"], [0.05, "none"]] as const) {
      const wRel = 0.3, wBounce = -0.1;
      const wArr = wRel + ((wBounce - wRel) * (sArr - sRel)) / (sBounce - sRel) + turnM;
      const out = estimateTurn(cal, behindCamera(wRel, sRel, 2), behindCamera(wBounce, sBounce), behindCamera(wArr, sArr, 0.6));
      expect(out?.direction).toBe(direction);
      expect(Math.abs(out!.cm - turnM * 100)).toBeLessThanOrEqual(5);
      expect(out!.cm % 5 === 0).toBe(true);
    }
  });
});
