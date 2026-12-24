# Decisions made while building

The build plan settled the product. These are the choices it left open, or where following
it to the letter was not possible.

## Tooling

- **TypeScript 7.1** type-checks the project. The linter still needs the TypeScript 6 API,
  so both are installed side by side, as the Next.js documentation describes.
- Next.js `cacheComponents` and `partialPrefetching` (on in the new-project template) were
  removed; the site does not need them.
- Turbopack builds classic workers, so MediaPipe loads its non-module WASM.
- Pose tracking uses the CPU when the only GPU is emulated in software, which was about
  twice as fast in testing.
- The pose models are committed. WASM runtimes are copied from `node_modules` on install.

## Analysis

- In slow motion, real time is `frame number ÷ capture FPS` everywhere.
- The first pass runs Pose Lite at 10 FPS. The close pass uses Full on desktop and Lite on
  phones (chosen from the browser's user agent), from 2 s before release (the plan said
  about 1.5) to 0.6 s after, so there are enough steps to judge rhythm.
- The One Euro filter is run forwards and backwards and averaged, so it adds no lag.
- If no bowling action is found, the ball is searched for only in clips of 6 s or less.
- Release is the first frame where the ball is about 1.1 ball diameters clear of the hand.
  Ball diameter is taken as 0.041 × the bowler's height in the picture.
- "Path ends near the batter": within 3.5 m of the batter's stumps when a side-on pitch is
  marked; otherwise at least 0.35 s of flight across 15% of the picture.
- Marking the pitch never moves a chosen frame silently. If the path crosses the marked
  crease elsewhere, the results page offers that frame.

## Confidence

- Section 4.6 says a release not seen near the hand is low confidence, while its
  confidence list allows medium with one estimated endpoint. The stricter rule applies to
  release; the medium case applies to an estimated arrival.
- At low confidence, confirming both frames shows the speed, labelled medium. A confirmed
  frame stays confirmed while it is fine-tuned.

## Distance, length and turn

- From behind the bowler, the ground mapping cannot place a ball in the air, so the speed
  keeps the default distance. Length and turn still use the marks.
- A two-point side-on calibration keeps the 0.5 m distance error.
- A marked distance under 60% of the pitch length, or over it by 1.5 m, is rejected.
- Turn is shown only for spin, from behind, with a marked pitch and better than low
  automatic confidence.

## Browser-local observations

- Measurements describe individual deliveries; they are not training prescriptions.
- A result is saved when the user presses Save result.
- No external coaching API is included.

## Ball model

- `ml/evaluate.py` scores both detectors through the app's own TypeScript path fitter, via
  `tests/eval/`.
- No real clips were provided, so no model was trained and the motion detector is in use.
