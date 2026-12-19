"""Make a seekable Pages copy from the reviewed, narrated H.264 master.

Preserve the full frame size, timing, captions and AAC track. Encode in the
media workspace. The operator can review the result before publication.
"""
import hashlib
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / ".cache/media/release"
FOLDER = MEDIA / "web"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
LIMIT = 50_000_000


def seconds(stamp):
    minutes, rest = stamp.split(":")
    return int(minutes) * 60 + int(rest)


def audio_id(file):
    return subprocess.check_output(
        [FFMPEG, "-loglevel", "error", "-nostdin", "-i", str(file), "-map", "0:a:0",
         "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-"],
        text=True,
    ).strip()


def inspect(file, frames):
    result = subprocess.check_output(
        [FFMPEG, "-nostdin", "-loglevel", "error", "-xerror", "-threads", "2",
         "-progress", "pipe:1", "-nostats", "-i", str(file), "-f", "null", "-"],
        text=True,
    )
    counts = [int(row.split("=")[1]) for row in result.splitlines() if row.startswith("frame=")]
    if not counts or counts[-1] != frames:
        raise RuntimeError(f"Expected {frames} frames in {file}")
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def compress(script, master, target):
    # Leave room for the AAC stream and MP4 index. Place keyframes at the
    # chapter starts to make jumping from a transcript line responsive.
    rate = math.floor((LIMIT - 2_000_000) * 8 / script["seconds"] / 1000 - 180)
    starts = ",".join(str(seconds(cue["start"])) for cue in script["cues"])
    for turn in (1, 2):
        dest = ["-f", "null", "-"] if turn == 1 else ["-movflags", "+faststart", str(target)]
        sound = ["-an"] if turn == 1 else ["-map", "0:a:0", "-c:a", "copy"]
        print(f"Web pass {turn}, {rate} kb/s", flush=True)
        subprocess.run(
            [FFMPEG, "-y", "-nostdin", "-loglevel", "error", "-xerror", "-threads", "2",
             "-i", str(master), "-map", "0:v:0", *sound, "-c:v", "libx264", "-preset", "slow",
             "-threads:v", "3", "-pix_fmt", "yuv420p", "-profile:v", "high", "-level:v", "4.1",
             "-b:v", f"{rate}k", "-g", str(4 * script["fps"]), "-force_key_frames", starts,
             "-pass", str(turn), "-passlogfile", str(FOLDER / "video"), *dest],
            check=True,
        )


def main():
    script = json.loads((ROOT / "results/film.json").read_text("utf-8"))
    frames = script["seconds"] * script["fps"]
    FOLDER.mkdir(parents=True, exist_ok=True)
    master = (MEDIA / "cuts" if "--stage" in sys.argv else ROOT / "submission") / "rainprint_demo.mp4"
    target = FOLDER / "demo.mp4"
    source = inspect(master, frames)
    if master.stat().st_size < LIMIT:
        shutil.copyfile(master, target)
    else:
        compress(script, master, target)
    size = target.stat().st_size
    if not 0 < size < LIMIT:
        raise RuntimeError(f"Web copy is {size} bytes")
    if audio_id(master) != audio_id(target):
        raise RuntimeError("AAC narration changed")
    result = dict(master=source, web=inspect(target, frames), frames=frames, bytes=size)
    (FOLDER / "check.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print("Verified", target, result)


if __name__ == "__main__":
    main()
