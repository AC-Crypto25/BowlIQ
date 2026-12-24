"""Paste blurred balls along realistic paths onto real backgrounds.

Preview a few samples:  python synth.py --preview 8
"""
from __future__ import annotations

import argparse
import random
from pathlib import Path

import cv2
import numpy as np

from data import ROOT, TILE_H, TILE_W, clips, read_frames, split_by_clip, tile_around

# Cricket balls are red, white or pink. BGR.
COLOURS = [(30, 30, 160), (225, 232, 238), (150, 110, 235)]


def backgrounds(every: int = 20) -> list[list[np.ndarray]]:
    """Runs of three consecutive real frames, from TRAINING clips only."""
    split = split_by_clip()
    out = []
    for clip in clips():
        if split.get(clip.name) != "train":
            continue
        frames = read_frames(clip)
        out += [frames[i : i + 3] for i in range(0, len(frames) - 2, every)]
    return out


def random_background(rng: random.Random) -> list[np.ndarray]:
    """Noise textures, for smoke tests when no real clips exist. Not for a real model."""
    small = np.random.default_rng(rng.randrange(1 << 30)).integers(50, 170, (TILE_H // 12, TILE_W // 12, 3), np.uint8)
    base = cv2.resize(small, (TILE_W, TILE_H), interpolation=cv2.INTER_LINEAR)
    return [base.copy() for _ in range(3)]


def ball_crops() -> list[np.ndarray]:
    """Optional RGBA crops in data/ball_crops/ (see README for licensed sources)."""
    out = []
    for path in sorted((ROOT / "ball_crops").glob("*.png")):
        image = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
        if image is not None and image.ndim == 3 and image.shape[2] == 4:
            out.append(image)
    return out


def draw_ball(frame, x, y, dx, dy, radius, colour, crop, rng) -> None:
    """A ball smeared along its motion (dx, dy) during the exposure."""
    layer = np.zeros(frame.shape[:2], np.float32)
    steps = max(2, int(np.hypot(dx, dy) / max(1.0, radius / 2)))
    exposure = rng.uniform(0.15, 0.55)
    for k in range(steps):
        t = (k / (steps - 1) - 0.5) * exposure
        cv2.circle(layer, (int((x + dx * t) * 16), int((y + dy * t) * 16)), int(radius * 16), 1.0, -1, cv2.LINE_AA, 4)
    layer = cv2.GaussianBlur(layer, (0, 0), rng.uniform(0.5, 1.2))
    alpha = layer[:, :, None] * rng.uniform(0.7, 1.0)
    paint = np.array(colour, np.float32)
    if crop is not None:
        paint = crop[:, :, :3][crop[:, :, 3] > 128].mean(axis=0)
    paint = paint * rng.uniform(0.75, 1.15)
    frame[:] = np.clip(frame * (1 - alpha) + paint * alpha, 0, 255).astype(np.uint8)


def make_sample(runs: list[list[np.ndarray]], crops: list[np.ndarray], rng: random.Random):
    """Returns (three tiles, x, y) with the ball in the middle frame, or x = None for no ball."""
    run = rng.choice(runs) if runs else random_background(rng)
    h, w = run[1].shape[:2]
    x, y = rng.uniform(0.05, 0.95) * w, rng.uniform(0.05, 0.95) * h
    frames = [f.copy() for f in run]
    if rng.random() > 0.15:
        speed = rng.uniform(0.008, 0.05) * w
        angle = rng.uniform(-0.6, 0.6) + (np.pi if rng.random() < 0.5 else 0.0)
        vx, vy = speed * np.cos(angle), speed * np.sin(angle)
        gravity = rng.uniform(0.0, 0.0015) * w
        radius = rng.uniform(2.0, 9.0) * w / 1920
        colour = rng.choice(COLOURS)
        crop = rng.choice(crops) if crops else None
        for i, frame in enumerate(frames):
            t = i - 1
            draw_ball(frame, x + vx * t, y + vy * t + gravity * t * t / 2, vx, vy + gravity * t, radius, colour, crop, rng)
        present = True
    else:
        present = False
    gain, shift = rng.uniform(0.75, 1.25), rng.uniform(-20, 20)
    frames = [np.clip(f * gain + shift, 0, 255).astype(np.uint8) for f in frames]
    tiles, tx, ty = tile_around(frames, x, y, rng)
    return tiles, (tx if present else None), ty


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", type=int, default=8)
    parser.add_argument("--out", type=Path, default=ROOT / "preview")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    rng = random.Random(1)
    runs, crops = backgrounds(), ball_crops()
    if not runs:
        print("No training clips in data/raw: previewing on noise backgrounds.")
    for i in range(args.preview):
        tiles, x, y = make_sample(runs, crops, rng)
        image = tiles[1].copy()
        if x is not None:
            cv2.circle(image, (int(x), int(y)), 18, (0, 255, 255), 1)
        cv2.imwrite(str(args.out / f"sample_{i}.jpg"), image)
    print(f"Wrote {args.preview} samples to {args.out}")
