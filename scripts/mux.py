"""Reuse the exact reviewed H.264 frames with a local narration track."""

import subprocess
import sys
import wave

import imageio_ffmpeg

movie, speech, output, seconds = sys.argv[1:]
with wave.open(speech, "rb") as inp:
    assert inp.getnframes() == int(seconds) * inp.getframerate()

subprocess.run(
    [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-loglevel",
        "error",
        "-y",
        "-i",
        movie,
        "-i",
        speech,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-af",
        "loudnorm=I=-16:LRA=8:TP=-1.5,aresample=48000",
        "-c:a",
        "aac",
        "-ac",
        "1",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        "-t",
        seconds,
        output,
    ],
    check=True,
)
