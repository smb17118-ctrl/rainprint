"""Optional, cached public-domain source voice for the offline video narration."""

import hashlib
import json

from cache import download

BASE = (
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/high/"
)
VOICE = "en_US-ljspeech-high.onnx"
CONFIG_SHA256 = "7e1f4634af596d83cca997fb7a931ba80b70f8a316a2655ee69c55365e0ace14"
MODEL_SHA256 = "5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a"


def fetch():
    def digest(file):
        return hashlib.sha256(file.read_bytes()).hexdigest()

    config = download(VOICE + ".json", BASE + VOICE + ".json")
    settings = json.loads(config.read_text(encoding="utf-8"))
    assert (
        settings["dataset"] == "ljspeech" and settings["audio"]["sample_rate"] == 22050
    )
    if digest(config) != CONFIG_SHA256:
        raise RuntimeError("Unexpected speech settings checksum")
    print("Config", digest(config))
    model = download(VOICE, BASE + VOICE, timeout=240)
    if digest(model) != MODEL_SHA256:
        raise RuntimeError("Unexpected voice model checksum")
    print("Model", model.name, MODEL_SHA256)


if __name__ == "__main__":
    fetch()
