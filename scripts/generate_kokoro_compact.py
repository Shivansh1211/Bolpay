"""Generate short Hindi clips for the single-pass announcement."""
import argparse
from pathlib import Path

import numpy as np
from kokoro import KPipeline
from generate_kokoro_hindi import SMALL, save_mp3


def trim_silence(audio, rate=24000):
    indices = np.flatnonzero(np.abs(audio) > 0.012)
    if not len(indices):
        raise ValueError("Silent synthesis")
    start = max(0, indices[0] - int(rate * 0.025))
    end = min(len(audio), indices[-1] + int(rate * 0.055))
    return audio[start:end]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    clips = [("token-quick.mp3", "टोकन"), ("thanks.mp3", "धन्यवाद।")]
    clips += [(f"digit-quick-{n}.mp3", SMALL[n]) for n in range(10)]
    clips += [(f"digit-final-{n}.mp3", f"{SMALL[n]} से") for n in range(10)]
    pipeline = KPipeline(lang_code="h", repo_id="hexgrad/Kokoro-82M")
    for name, text in clips:
        parts = [audio for _, _, audio in pipeline(text, voice="hf_alpha", speed=1.0)]
        if not parts:
            raise RuntimeError(f"No audio for {name}")
        save_mp3(args.output / name, trim_silence(np.concatenate(parts)))
        print(name, flush=True)


if __name__ == "__main__":
    main()
