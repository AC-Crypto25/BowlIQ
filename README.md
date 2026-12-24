# BowlSense

A website for adult cricket bowlers. Film one delivery, get an estimated speed with a range,
and feedback on run-up, head, arms, release and length. BowlSense is a working name.

**For people aged 18 and over only.**

| Check the frames | Mark the pitch | Results |
|---|---|---|
| ![Choosing the release and arrival frames](docs/screenshots/frames.png) | ![Marking the creases](docs/screenshots/pitch.png) | ![Speed result](docs/screenshots/results.png) |

*Screenshots use a generated test clip, not real footage.*

## What it does

- Video is analysed in the browser and never uploaded.
- Proposes the release and arrival frames; you can correct them frame by frame.
- Shows speed in km/h, mph and m/s, with a range and the working.
- Optional pitch marking gives distance, bounce, length and (for spin) rough turn.
- Body outline and 2D measurements.
- Quick feedback on the device, or an optional AI coach (Gemini) after consent.
- History saved in the browser, with a trend chart, export and delete.

## Limits

- **Not yet tried on real cricket footage.** See [docs/ACCURACY.md](docs/ACCURACY.md).
- Not tested on a real phone, or in Safari, Edge or Firefox. Automated tests run in Chromium.
- The AI coach has been tested only with a stand-in for Gemini.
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

Open http://localhost:3000. Everything except the AI coach works without any keys.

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

## AI coach

Copy `.env.example` to `.env.local` and fill it in.

| Variable | Notes |
|---|---|
| `AI_COACH_ENABLED` | `true` to switch on |
| `GEMINI_API_KEY` | From Google AI Studio, on a project with **billing enabled** |
| `GEMINI_MODEL` | Default `gemini-3.8-flash` (unverified); check with `node scripts/list-models.mjs` |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Required in production |
| `RATE_LIMIT_SALT` | Any long random string; required in production |

- Billing matters: Google's terms allow content sent to the unpaid tier to be used to
  improve its products and read by reviewers.
- The Gemini API must not be used in apps for, or likely to be used by, people under 18. Do
  not market this site to schools or junior clubs.
- **Set a budget alert in Google Cloud.** Limits are 5 reports per visitor and 100 across
  the site per day (`lib/config.ts`).

## Deploy to Vercel

1. Push this repository to GitHub (keep it private until you are ready).
2. In Vercel, choose **Add New > Project** and import it. The defaults for Next.js work.
3. Add the variables above under **Settings > Environment Variables**, then redeploy.

Without them the site still deploys, with the AI coach hidden.

## Training a ball model

Optional. See [ml/README.md](ml/README.md).

## Layout

```
app/          pages and the one API route
components/   interface
lib/          timing, physics, pose, ball tracking, coaching, storage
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
- Coaching rules draw on [Worthington et al. 2013](https://dspace.lboro.ac.uk/2134/12151)
  and a [front-leg mechanics study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12899921/)

MIT licence.
