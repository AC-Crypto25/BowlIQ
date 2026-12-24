# Accuracy

**No real cricket clips have been tested yet.** Nothing here says how close BowlSense is to
a radar gun, or how well it finds a real ball or body. Do not publish an accuracy claim.

## Synthetic clips (unit tests)

Generated grayscale clips: a bright disc with motion blur over a blocky background, with a
drawn "bowler". They check the logic, not real-world performance.

| Clips | Release and arrival both within 1 frame | Bounce within 2 frames |
|---|---|---|
| Clean, 60 FPS | 20 of 20 | 20 of 20 |
| Sensor noise | 8 of 8 | 8 of 8 |
| Camera shake up to 5 px | 7 of 8 | 7 of 8 |

In the one shake failure the path was lost and arrival was 7 frames early. Release was
tested with the true hand position supplied; in the app the hand comes from pose tracking.

## Other checks

- Required speed case (31 frames at 60 FPS, 18.5 m): 128.9 km/h, range 121.5–136.8. Passes
  in unit tests and through the whole app in the browser.
- Pitch calibration on projected points without noise: within 0.05 m.
- Body events (back-foot contact, front-foot contact, release): within 2 frames on a drawn
  stick figure only.
- A 60-second 1920×1080 60 FPS clip analysed in 43 s on a 4-core Linux machine without a
  GPU. Not measured on any phone.

## Still to do with real clips

1. Label F1 and F2 by hand (`python ml/label.py`).
2. `npm run eval` appends median arrival-frame error and the share of usable paths below.
3. Compare BFC, FFC and release by eye; target within 2 frames at 60 FPS.
4. Compare with a radar gun if one becomes available, remembering that guns read release
   speed and BowlSense reads the average to the batter.
