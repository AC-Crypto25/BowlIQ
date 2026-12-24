"""Shared data handling: clips, labels and the split by clip."""
from __future__ import annotations

import json
import random
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent / "data"
RAW = ROOT / "raw"
LABELS = ROOT / "labels"
SPLIT = ROOT / "split.json"
TILE_W, TILE_H = 960, 540


def clips() -> list[Path]:
    return sorted(p for p in RAW.glob("*") if p.suffix.lower() in {".mp4", ".mov", ".webm"})


def read_frames(path: Path) -> list[np.ndarray]:
    """All frames as BGR. OpenCV applies the rotation metadata."""
    capture = cv2.VideoCapture(str(path))
    frames = []
    while True:
        ok, frame = capture.read()
        if not ok:
            return frames
        frames.append(frame)


def label_for(clip: Path) -> dict | None:
    path = LABELS / f"{clip.stem}.json"
    return json.loads(path.read_text()) if path.exists() else None


def split_by_clip(seed: int = 7) -> dict[str, str]:
    """About 70% train, 15% validation, 15% test, by clip and never by frame.

    Assignments are saved, so a clip never moves between sets when more are added.
    """
    saved: dict[str, str] = json.loads(SPLIT.read_text()) if SPLIT.exists() else {}
    new = [c.name for c in clips() if c.name not in saved]
    random.Random(seed).shuffle(new)
    for name in new:
        total = len(saved) + 1
        counts = {s: sum(v == s for v in saved.values()) for s in ("train", "val", "test")}
        shortfall = {s: share * total - counts[s] for s, share in (("train", 0.7), ("val", 0.15), ("test", 0.15))}
        saved[name] = max(shortfall, key=shortfall.get)
    if saved:
        SPLIT.parent.mkdir(parents=True, exist_ok=True)
        SPLIT.write_text(json.dumps(saved, indent=2))
    return saved


def to_input(three: list[np.ndarray]) -> np.ndarray:
    """Three BGR tiles to the model's 9 x H x W RGB input in 0..1, matching the browser."""
    return np.concatenate([f[:, :, ::-1].transpose(2, 0, 1) for f in three]).astype(np.float32) / 255.0


def heatmap(x: float, y: float, sigma: float = 3.0) -> np.ndarray:
    ys, xs = np.mgrid[0:TILE_H, 0:TILE_W]
    return np.exp(-((xs - x) ** 2 + (ys - y) ** 2) / (2 * sigma**2)).astype(np.float32)[None]


def tile_around(frames: list[np.ndarray], x: float, y: float, rng: random.Random):
    """Cut the same 960x540 window from three frames with the ball somewhere inside it."""
    h, w = frames[0].shape[:2]
    left = int(np.clip(x - rng.uniform(0.15, 0.85) * TILE_W, 0, max(0, w - TILE_W)))
    top = int(np.clip(y - rng.uniform(0.15, 0.85) * TILE_H, 0, max(0, h - TILE_H)))
    tiles = []
    for frame in frames:
        tile = np.zeros((TILE_H, TILE_W, 3), np.uint8)
        part = frame[top : top + TILE_H, left : left + TILE_W]
        tile[: part.shape[0], : part.shape[1]] = part
        tiles.append(tile)
    return tiles, x - left, y - top
