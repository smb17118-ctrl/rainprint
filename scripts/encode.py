"""H.264/AAC master from deterministic Playwright frames. No network access."""

import subprocess
import sys
from pathlib import Path
import imageio_ffmpeg

frames, fps, seconds, output = sys.argv[1:5]
exe = imageio_ffmpeg.get_ffmpeg_exe()
count = int(fps) * int(seconds)
for n in range(count):
    if not (Path(frames) / f"{n:05}.jpg").is_file():
        raise RuntimeError(f"Missing frame {n}")
audio = (
    ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"]
    if len(sys.argv) == 5
    else ["-i", sys.argv[5]]
)
subprocess.run(
    [
        exe,
        "-loglevel",
        "error",
        "-y",
        "-framerate",
        fps,
        "-i",
        frames + "%05d.jpg",
        *audio,
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-t",
        seconds,
        "-threads",
        "3",
        "-vf",
        "scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p,fps=24",
        "-colorspace",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_primaries",
        "bt709",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        output,
    ],
    check=True,
)
subprocess.run([exe, "-hide_banner", "-i", output, "-f", "null", "-"], check=True)
