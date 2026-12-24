export interface BallCandidate {
  x: number;
  y: number;
  score: number;
  /** Approximate diameter in pixels. */
  size?: number;
}

export interface BallDetector {
  detect(prev: ImageData, current: ImageData, next: ImageData): Promise<BallCandidate[]>;
}
