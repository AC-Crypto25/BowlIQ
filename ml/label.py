"""Label clips: ball centres, the release frame and the arrival frame.

    python label.py                 # works through unlabelled clips in data/raw
Keys: a/d back/forward one frame, A/D ten, click the ball to label it (and step on),
      x remove the label, r mark release (F1), f mark arrival (F2), s save, q quit.
"""
from __future__ import annotations

import json

import cv2

from data import LABELS, clips, label_for, read_frames


def label(path) -> bool:
    frames = read_frames(path)
    data = label_for(path) or {"release": None, "arrival": None, "balls": {}}
    state = {"i": data["release"] or 0}
    scale = min(1.0, 1600 / frames[0].shape[1], 900 / frames[0].shape[0])

    def click(event, x, y, _flags, _param):
        if event == cv2.EVENT_LBUTTONDOWN:
            data["balls"][str(state["i"])] = [round(x / scale, 1), round(y / scale, 1)]
            state["i"] = min(len(frames) - 1, state["i"] + 1)

    cv2.namedWindow("label")
    cv2.setMouseCallback("label", click)
    while True:
        i = state["i"]
        view = cv2.resize(frames[i], None, fx=scale, fy=scale)
        if str(i) in data["balls"]:
            x, y = data["balls"][str(i)]
            cv2.circle(view, (int(x * scale), int(y * scale)), 10, (0, 255, 255), 1)
        text = f"{path.name}  frame {i}/{len(frames) - 1}  F1={data['release']}  F2={data['arrival']}"
        cv2.putText(view, text, (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)
        cv2.imshow("label", view)
        key = cv2.waitKey(30) & 0xFF
        step = {ord("a"): -1, ord("d"): 1, ord("A"): -10, ord("D"): 10}.get(key)
        if step:
            state["i"] = max(0, min(len(frames) - 1, i + step))
        elif key == ord("x"):
            data["balls"].pop(str(i), None)
        elif key == ord("r"):
            data["release"] = i
        elif key == ord("f"):
            data["arrival"] = i
        elif key == ord("s"):
            LABELS.mkdir(parents=True, exist_ok=True)
            (LABELS / f"{path.stem}.json").write_text(json.dumps(data, indent=1))
            return True
        elif key == ord("q"):
            return False


if __name__ == "__main__":
    todo = [c for c in clips() if label_for(c) is None]
    print(f"{len(todo)} clip(s) to label")
    for clip in todo:
        if not label(clip):
            break
    cv2.destroyAllWindows()
