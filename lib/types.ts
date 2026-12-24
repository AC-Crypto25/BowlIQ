export type Arm = "left" | "right";
export type Style = "pace" | "spin";
export type View = "side" | "behind";
export type Confidence = "low" | "medium" | "high";

/** A point in source-video display pixels (rotation already applied). */
export interface Point {
  x: number;
  y: number;
}

export interface Setup {
  arm: Arm;
  style: Style;
  view: View;
  pitchLengthM: number;
  slowMotion: boolean;
  /** Capture frame rate, only when the clip plays in slow motion. */
  captureFps: number | null;
}

export interface VideoInfo {
  width: number;
  height: number;
  /** Presentation timestamp of every frame, in seconds, ascending. */
  timestamps: number[];
  playbackFps: number;
  codec: string | null;
  captureFpsHint: number | null;
}
