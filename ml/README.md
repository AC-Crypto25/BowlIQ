# Ball model

The site works without this. It trains detector B, a small U-Net that is used only if it
beats the motion detector on real clips it never saw.

## Steps

1. Put 10–20 clips in `ml/data/raw/`. **Use only clips where the people filmed have agreed.**
   `ml/data/` is ignored by git.
2. `pip install -r ml/requirements.txt` (use a virtual environment).
3. `python ml/label.py` to click the ball in each frame and mark F1 and F2.
4. `python ml/synth.py --preview 8` to check the synthetic samples look reasonable.
5. Train on a GPU: `python ml/train.py --epochs 40`, or use `train_colab.ipynb`.
6. `python ml/export.py --install` writes `public/models/ball.onnx` (quantised, under 5 MB).
7. `python ml/evaluate.py` scores both detectors on the test clips and appends to
   `docs/ACCURACY.md`. It needs `npm install` and ffmpeg.
8. Switch `BALL_DETECTOR` in `lib/config.ts` to `"onnx"` only if it has a lower median
   arrival-frame error without losing usable paths.

Clips are split **by clip** (about 70/15/15), never by frame, and the split is saved in
`data/split.json` so a clip never changes sides.

`python ml/train.py --smoke` runs three steps on noise to check the code. The model it
produces detects nothing useful.

## Extra ball images (optional)

Transparent PNG crops of balls in `ml/data/ball_crops/` are used for their colour.
Roboflow Universe has datasets such as
[cricket-2rxrt/cricket-ball-detection](https://universe.roboflow.com/cricket-2rxrt/cricket-ball-detection).
Check that each dataset is marked CC BY 4.0 before using it and credit it in the main
README. None is included in this repository.
