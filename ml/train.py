"""Train the ball model. Needs a GPU for a real run (see train_colab.ipynb).

    python train.py --epochs 40
    python train.py --smoke        # a few steps on noise, only to check the code runs
"""
from __future__ import annotations

import argparse
import random
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader, Dataset

from data import TILE_H, TILE_W, clips, heatmap, label_for, read_frames, split_by_clip, tile_around, to_input
from model import BallNet, focal_loss
from synth import backgrounds, ball_crops, make_sample

RUNS = Path(__file__).resolve().parent / "runs"


def labelled_samples(which: str) -> list[tuple[list[np.ndarray], float, float]]:
    """Real labelled frames from one side of the split (by clip)."""
    split = split_by_clip()
    out = []
    for clip in clips():
        label = label_for(clip)
        if split.get(clip.name) != which or not label:
            continue
        frames = read_frames(clip)
        for key, (x, y) in label["balls"].items():
            i = int(key)
            if 0 < i < len(frames) - 1:
                out.append((frames[i - 1 : i + 2], x, y))
    return out


class Samples(Dataset):
    """Half synthetic, half real when real labels exist."""

    def __init__(self, length: int, real, runs, crops, seed: int):
        self.length, self.real, self.runs, self.crops, self.seed = length, real, runs, crops, seed
        self.epoch = 0

    def __len__(self) -> int:
        return self.length

    def __getitem__(self, i: int):
        rng = random.Random(self.seed * 1_000_003 + self.epoch * 100_003 + i)
        if self.real and i % 2 == 0:
            frames, x, y = rng.choice(self.real)
            tiles, tx, ty = tile_around(frames, x, y, rng)
        else:
            tiles, tx, ty = make_sample(self.runs, self.crops, rng)
        target = heatmap(tx, ty) if tx is not None else np.zeros((1, TILE_H, TILE_W), np.float32)
        return torch.from_numpy(to_input(tiles)), torch.from_numpy(target)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--steps", type=int, default=500, help="batches per epoch")
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    if args.smoke:
        args.epochs, args.steps, args.batch = 1, 3, 1

    device = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(0)
    real, val_real = labelled_samples("train"), labelled_samples("val")
    runs, crops = backgrounds(), ball_crops()
    if not runs and not args.smoke:
        raise SystemExit("No training clips in data/raw. Add and label clips first (see README).")
    train = Samples(args.steps * args.batch, real, runs, crops, seed=1)
    # Validation uses real labelled frames from validation clips when there are any.
    val = Samples(max(2, len(val_real) * 2), val_real, runs, crops, seed=2)

    model = BallNet().to(device)
    optimiser = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-4)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, max_lr=2e-3, total_steps=args.epochs * args.steps)
    RUNS.mkdir(exist_ok=True)
    best = float("inf")
    for epoch in range(args.epochs):
        train.epoch = epoch
        model.train()
        total = 0.0
        for x, y in DataLoader(train, batch_size=args.batch, shuffle=False, num_workers=0 if args.smoke else 4):
            optimiser.zero_grad()
            loss = focal_loss(model.logits(x.to(device)), y.to(device))
            loss.backward()
            optimiser.step()
            schedule.step()
            total += loss.item()
        model.eval()
        with torch.no_grad():
            losses = [focal_loss(model.logits(x.to(device)), y.to(device)).item() for x, y in DataLoader(val, batch_size=args.batch)]
        score = float(np.mean(losses))
        print(f"epoch {epoch + 1}/{args.epochs}  train {total / args.steps:.4f}  val {score:.4f}", flush=True)
        if score < best:
            best = score
            torch.save(model.state_dict(), RUNS / "best.pt")


if __name__ == "__main__":
    main()
