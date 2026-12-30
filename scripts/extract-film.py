"""Gör lokalt testmaterial av filmen. Resultatet hamnar i raw/ och ska aldrig publiceras.

  python3 -m venv /tmp/bilbana-venv && /tmp/bilbana-venv/bin/pip install av numpy
  /tmp/bilbana-venv/bin/python scripts/extract-film.py
"""
import json
from pathlib import Path

import av
import numpy as np

RAW = Path(__file__).resolve().parent.parent / "raw"
W, H = 180, 320

container = av.open(str(RAW / "IMG_4988.MOV"))
stream = container.streams.video[0]
times = []
with open(RAW / "film-180x320.rgb", "wb") as out:
    for frame in container.decode(stream):
        landscape = frame.reformat(width=H, height=W, format="rgb24").to_ndarray()
        out.write(np.rot90(landscape, -1).tobytes())  # filmen är vriden, gör den stående
        times.append(float(frame.pts * stream.time_base))
(RAW / "film-times.json").write_text(json.dumps(times))
print(len(times), "rutor")
