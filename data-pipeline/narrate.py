"""Build a mono narration from checked captions on this machine.

The caption and speech have the same words. Numeric expansion below is solely
for pronunciation. Cache each dry take by its input so adjustments to one line
cannot shift the timing of later lines.
"""

import hashlib
import io
import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import onnxruntime
from cache import RAW
from piper_tts import PiperVoice, SynthesisConfig
from piper_tts.config import PiperConfig
from voice import CONFIG_SHA256, MODEL_SHA256, VOICE

MEDIA = Path(".cache/media/release")
CLIPS = MEDIA / "speech"
RATE = 22050
SPEED = 0.97
EASE_IN = 0.12
EASE_OUT = 0.21

SMALL = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
]
TENS = [
    "zero",
    "ten",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
]


def words(number):
    if number < 20:
        return SMALL[number]
    if number < 100:
        return TENS[number // 10] + ("-" + words(number % 10) if number % 10 else "")
    for divisor, suffix in [(1000000, "million"), (1000, "thousand"), (100, "hundred")]:
        if number >= divisor:
            q, r = divmod(number, divisor)
            return words(q) + " " + suffix + (" " + words(r) if r else "")
    raise ValueError(number)


def pronounce(line):
    def number(m):
        integer, fraction = m.groups()
        value = words(int(integer.replace(",", "")))
        if fraction:
            value += " point " + " ".join(SMALL[int(v)] for v in fraction)
        return value

    s = line.replace("183rd", "one hundred eighty third")
    s = re.sub(r"\$([\d.]+) million", r"\1 million dollars", s)
    s = re.sub(r"(\d[\d,]*)(?:\.(\d+))?", number, s)
    s = s.replace("%", " percent").replace("Auto-design", "auto design")
    s = s.replace("Rainprint", "Rain print").replace("rainprint", "rain print")
    s = s.replace("CAD geometry", "cad geometry")
    if re.search(r"[0-9$%]", s):
        raise ValueError(s)
    return s


def synthesizer():
    model = RAW / VOICE
    config = RAW / (VOICE + ".json")
    for path, expected in [(model, MODEL_SHA256), (config, CONFIG_SHA256)]:
        if (
            not path.exists()
            or hashlib.sha256(path.read_bytes()).hexdigest() != expected
        ):
            raise RuntimeError("Run python data-pipeline/voice.py first")
    opts = onnxruntime.SessionOptions()
    opts.intra_op_num_threads = 2
    opts.inter_op_num_threads = 1
    onnxruntime.set_seed(17118)
    session = onnxruntime.InferenceSession(
        str(model), sess_options=opts, providers=["CPUExecutionProvider"]
    )
    return PiperVoice(
        session=session,
        config=PiperConfig.from_dict(json.loads(config.read_text("utf-8"))),
    )


def encode_wave(file, data):
    with wave.open(str(file), "wb") as out:
        out.setframerate(RATE)
        out.setnchannels(1)
        out.setsampwidth(2)
        out.writeframes(np.rint(data * 32767).astype("<i2").tobytes())


def clip(voice, text, speed):
    key = json.dumps([text, speed, MODEL_SHA256, 0.45, 0.45, 0.22])
    file = CLIPS / (hashlib.sha256(key.encode()).hexdigest() + ".wav")
    if not file.exists():
        audio = io.BytesIO()
        syn = SynthesisConfig(
            length_scale=speed,
            noise_scale=0.45,
            noise_w_scale=0.45,
            sentence_silence=0.22,
        )
        with wave.open(audio, "wb") as out:
            voice.synthesize_wav(text, out, syn_config=syn)
        file.write_bytes(audio.getvalue())
    with wave.open(str(file), "rb") as inp:
        assert (
            inp.getnchannels() == 1
            and inp.getframerate() == RATE
            and inp.getsampwidth() == 2
        )
        x = np.frombuffer(inp.readframes(inp.getnframes()), dtype="<i2") / 32768.0
    # Keep soft fricatives on both sides of the first and last voiced sample.
    high = np.flatnonzero(abs(x) > 0.002)
    if not len(high):
        raise ValueError(text)
    return x[max(0, high[0] - round(RATE * 0.07)) : high[-1] + round(RATE * 0.10)]


def tempo(x, ratio):
    if ratio <= 1.0:
        return x
    command = [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-loglevel",
        "error",
        "-threads",
        "1",
        "-f",
        "f32le",
        "-ar",
        str(RATE),
        "-ac",
        "1",
        "-i",
        "-",
        "-af",
        f"atempo={ratio:.6f}",
        "-f",
        "f32le",
        "-",
    ]
    data = subprocess.run(
        command, input=x.astype("<f4").tobytes(), capture_output=True, check=True
    ).stdout
    return np.frombuffer(data, dtype="<f4").astype("float64")


def narrate(draft=False):
    stem = "rehearsal" if draft else "voice"
    doc = json.loads((MEDIA / (stem + ".json")).read_text("utf-8"))
    CLIPS.mkdir(exist_ok=True, parents=True)
    sound = np.zeros(doc["seconds"] * RATE)
    voice = synthesizer()
    timing = []
    rejected = []
    for c in doc["cues"]:
        if not c["line"] and draft:
            continue
        text = pronounce(c["line"])
        assert text
        span = c["end"] - c["start"]
        budget = span - EASE_IN - EASE_OUT
        dry = clip(voice, text, SPEED)
        seconds = len(dry) / RATE
        shift = max(1.0, seconds / (budget - 0.025))
        if shift > 1.11:
            rejected.append(c["scene"])
        x = tempo(dry, shift)
        # Match level by phrase; leave headroom for lossy encoding.
        gain = min(0.82 / max(abs(x)), 0.105 / np.sqrt(np.mean(x * x)))
        x *= gain
        ramp = np.linspace(0, 1, round(0.007 * RATE))
        x[: len(ramp)] *= ramp
        x[-len(ramp) :] *= ramp[::-1]
        begin = round(
            (c["start"] + EASE_IN + min(0.23, max(0, budget - len(x) / RATE) * 0.21))
            * RATE
        )
        end = begin + len(x)
        if end > (c["end"] - 0.15) * RATE or np.any(sound[begin:end]):
            raise RuntimeError("Overlap or tight tail " + c["scene"])
        sound[begin:end] = x
        info = {
            "scene": c["scene"],
            "spoken": text,
            "raw": round(seconds, 3),
            "tempo": round(shift, 3),
            "begin": round(begin / RATE, 3),
            "end": round(end / RATE, 3),
            "tail": round(c["end"] - end / RATE, 3),
        }
        print(json.dumps(info), flush=True)
        timing.append(info)
    (MEDIA / (stem + "-timing.json")).write_text(
        json.dumps(timing, indent=2) + "\n", "utf-8"
    )
    if rejected:
        print("Rewrite for pace:", *rejected)
        if not draft:
            raise RuntimeError("Pacing exceeds the speech limit")
    assert np.isfinite(sound).all() and np.max(abs(sound)) < 0.9
    encode_wave(MEDIA / (stem + ".wav"), sound)
    print(len(timing), "cues.", len(sound) / RATE, "seconds.")


if __name__ == "__main__":
    narrate("--rehearse" in sys.argv)
