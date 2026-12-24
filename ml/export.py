"""Export runs/best.pt to ONNX and quantise it to 8 bits.

    python export.py                      # writes runs/ball.onnx
    python export.py --install            # also copies it to public/models/ball.onnx
"""
from __future__ import annotations

import argparse
import random
import shutil
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import CalibrationDataReader, QuantFormat, QuantType, quantize_static
from onnxruntime.quantization.shape_inference import quant_pre_process

from data import TILE_H, TILE_W, to_input
from model import BallNet
from synth import backgrounds, ball_crops, make_sample

HERE = Path(__file__).resolve().parent
RUNS = HERE / "runs"
MAX_BYTES = 5 * 1024 * 1024


class Calibration(CalibrationDataReader):
    def __init__(self, count: int):
        rng = random.Random(3)
        runs, crops = backgrounds(), ball_crops()
        self.items = iter({"frames": to_input(make_sample(runs, crops, rng)[0])[None]} for _ in range(count))

    def get_next(self):
        return next(self.items, None)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--calibration", type=int, default=64)
    args = parser.parse_args()

    model = BallNet()
    model.load_state_dict(torch.load(RUNS / "best.pt", map_location="cpu", weights_only=True))
    model.eval()
    full, prepared, final = RUNS / "ball.float.onnx", RUNS / "ball.prepared.onnx", RUNS / "ball.onnx"
    torch.onnx.export(
        model,
        torch.zeros(1, 9, TILE_H, TILE_W),
        str(full),
        input_names=["frames"],
        output_names=["heatmap"],
        opset_version=17,
        dynamo=False,
    )
    quant_pre_process(str(full), str(prepared))
    quantize_static(
        str(prepared),
        str(final),
        Calibration(args.calibration),
        quant_format=QuantFormat.QDQ,
        activation_type=QuantType.QUInt8,
        weight_type=QuantType.QInt8,
        per_channel=True,
    )
    session = ort.InferenceSession(str(final), providers=["CPUExecutionProvider"])
    out = session.run(None, {"frames": np.zeros((1, 9, TILE_H, TILE_W), np.float32)})[0]
    assert out.shape == (1, 1, TILE_H, TILE_W), out.shape
    size = final.stat().st_size
    print(f"{final} is {size / 1e6:.2f} MB")
    if size > MAX_BYTES:
        raise SystemExit("Larger than the 5 MB target.")
    if args.install:
        target = HERE.parent / "public" / "models" / "ball.onnx"
        shutil.copy(final, target)
        print(f"Copied to {target}. Do not switch the app to it until evaluate.py says so.")


if __name__ == "__main__":
    main()
