"""Apply the switch rule: does the learned detector beat the motion detector on TEST clips?

    python evaluate.py

Both detectors run through the app's own path fitter (the TypeScript in lib/ball), so the
numbers describe what users would get. Results are appended to docs/ACCURACY.md.
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

from data import clips, label_for, split_by_clip

REPO = Path(__file__).resolve().parent.parent


def main() -> None:
    split = split_by_clip()
    test = [c for c in clips() if split.get(c.name) == "test" and (label_for(c) or {}).get("arrival") is not None]
    if not test:
        raise SystemExit("No labelled test clips yet. Add clips to data/raw and run label.py.")
    env = {**os.environ, "EVAL_CLIPS": json.dumps([str(c) for c in test])}
    subprocess.run(["npx", "vitest", "run", "--config", "vitest.eval.config.mts"], cwd=REPO, env=env, check=True)


if __name__ == "__main__":
    main()
