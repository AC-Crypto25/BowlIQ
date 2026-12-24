# BowlSense

A browser-local cricket delivery analysis website. Film one delivery, get an estimated speed with a range,
and measurements of run-up, head movement, arms, release and length. BowlSense is a working name.

## What it does

- Video is analysed in the browser and never uploaded.
- Proposes the release and arrival frames; you can correct them frame by frame.
- Shows speed in km/h, mph and m/s, with a range and the working.
- Optional pitch marking gives distance, bounce, length and (for spin) rough turn.
- Body outline and 2D measurements.
- Neutral movement observations with no external coaching service.
- History saved in the browser, with a trend chart, export and delete.

## Limits

- **Not yet tried on real cricket footage.** See [docs/ACCURACY.md](docs/ACCURACY.md).
- Not tested on a real phone, or in Safari, Edge or Firefox. Automated tests run in Chromium.
- Speed is an average to the batter, so it reads lower than a broadcast speed gun.
- No spin rate, seam, swing, legality or injury judgements.

## Run it

Needs Node.js 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. No API keys are required.

## Checks

```bash
npm run lint && npm run typecheck && npm test
```

The browser tests also need ffmpeg and Chromium:

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

## Deploy to Vercel

Import this repository as a Next.js project. No API keys or environment variables are required.

## Training a ball model

Optional. See [ml/README.md](ml/README.md).

## Layout

```
app/          pages
components/   interface
lib/          timing, physics, pose, ball tracking, storage
workers/      pose and ball workers
ml/           training, export and evaluation
tests/        unit, browser and real-clip tests
docs/         decisions, accuracy, screenshots
```

## Credits

- [Mediabunny](https://mediabunny.dev/) (MPL-2.0)
- [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
  and its models, by Google
- [ONNX Runtime Web](https://onnxruntime.ai/) (MIT)
MIT licence.
