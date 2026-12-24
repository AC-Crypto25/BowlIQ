# BowlIQ

Experimental, privacy-first cricket bowling video analysis. Version 0.1.0.

## Run

No build step, paid API, or backend required. Clone this repository, then:

```sh
cd BowlIQ
python3 -m http.server 8000
```

Open http://localhost:8000 in a modern browser. For a hosted version, deploy these static files to an HTTPS static host. This private repository is not automatically a deployed website. Browser-side inference needs internet access on first use to fetch MediaPipe assets. Video is decoded and processed on-device; the app does not upload videos. Model asset hosts receive ordinary download requests.

## Workflow

1. Upload a supported video no longer than 60 seconds and up to 500 MB (browser codec support varies; H.264 MP4 is recommended).
2. Set style, bowling arm, capture frame rate, and slowdown factor. For normal speed footage use 1×.
3. Scrub or step by approximate frame intervals. Mark the release and arrival; optionally mark bounce. Enter the actual estimated horizontal travel distance. Default 18.5 m assumes a standard pitch and approximate release/batter positions; adjust for practice pitches and selected endpoint.
4. Optional assisted tracking: mark release, pick the visible ball and a vertical target line from a stationary side-on view. Color/motion tracking may lose the ball. Review the proposed crossing before acceptance. This is not a trained ball model and does not automatically find release.
5. Select Analyze action to run MediaPipe Pose Landmarker (33 landmarks). Review the skeleton and visible-joint observations. Mark release first for event-specific metrics. Pace and spin share core timing and pose measurements; spin RPM, swing, turn and automatic pitch bounce location are not supported.
6. Save delivery summaries locally or export JSON. Clearing the clip releases the video object URL.

## Physics

For constant-rate footage: n = F2 − F1; t = n / FPS; v = d / t. The browser uses selected video timestamps and adjusts for user-supplied slow-motion playback factor. Approximate frame count is t × capture FPS. km/h = m/s × 3.6; mph = m/s × 2.236936. Example: 31 frames at 60 fps and 18.5 m yields about 128.9 km/h and 80.1 mph. The timing-only range varies travel time by ± one capture frame. Distance calibration, variable frame rates, video editing, camera angle, and ball tracking introduce additional error not reflected in this range. Browser seek timestamps and frame stepping are approximate; results are not radar-equivalent release speeds.

## Scope and limitations

- Browser-local static app with responsive interface. No credentials or uploaded video storage. Local session summaries contain observed metrics and timestamps.
- The pose model is downloaded from Google/CDN when requested. Its outputs are sampled at up to 15 Hz with a maximum of 240 samples. A side-on full-body view helps pose analysis; a wide view helps ball tracking; separate clips may work better.
- Pose observations are projected 2D metrics; they are not proof of limb legality, ball spin, injury risk, loading or coaching diagnoses. A qualified coach should interpret technique.
- The seeded heuristic checks color similarity and frame-to-frame motion. It can confuse similar objects, blur, or occlusion. It aborts when evidence is weak; manually verify all predictions. No fabricated metrics, confidence scores, or model training claims.
- No fully automatic multi-delivery or release detection yet. Future work: timestamp-accurate demuxing, independently measured calibration clips, labeled cricket-ball training dataset, validated detection, pitch-plane calibration and sport-specific feedback. Use recordings you have permission to process.

## Tests

```sh
npm test
```

Includes physics, invalid input, slow-motion correction, pose geometry, interpolation, and synthetic motion tracking tests. Real cricket footage is required to establish accuracy; no empirical claim is made today.
