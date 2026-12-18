"""Assemble the app's frozen-camera frames and verify the looping animation."""

import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
from PIL import Image

root = Path(sys.argv[1])
frames = root / "loop"
out = root / "trace.gif"
for i in range(100):
    with Image.open(frames / f"{i:03}.png") as src:
        assert src.size == (960, 540)

for width in (960, 864, 800):
    filters = (
        f"scale={width}:-2:flags=lanczos,split[s][p];"
        "[p]palettegen=max_colors=256:stats_mode=full[colors];"
        "[s][colors]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle"
    )
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-loglevel",
            "error",
            "-y",
            "-framerate",
            "25/2",
            "-i",
            str(frames / "%03d.png"),
            "-an",
            "-filter_threads",
            "2",
            "-vf",
            filters,
            "-loop",
            "0",
            "-frames:v",
            "100",
            str(out),
        ],
        check=True,
    )
    if out.stat().st_size < 5_000_000:
        break

with Image.open(out) as gif:
    assert gif.info["loop"] == 0
    assert gif.width == width
    assert gif.n_frames == 100
    duration = 0
    for i in range(gif.n_frames):
        gif.seek(i)
        gif.load()
        duration += gif.info["duration"]
    assert duration == 8_000
    print("Loop verified", gif.size, gif.n_frames, duration, "ms", out.stat().st_size, "bytes")
assert out.stat().st_size < 5_000_000
