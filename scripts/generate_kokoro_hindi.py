"""Generate BolPay's Hindi announcement clips locally with Kokoro-82M.

Requires kokoro==0.9.4, numpy, soundfile, lameenc and eSpeak NG.
Run with --output frontend/public/audio/hi. Existing files are skipped.
"""
import argparse
from pathlib import Path

import lameenc
import numpy as np
from kokoro import KPipeline

# Hindi numbers have irregular names below 100.
SMALL = """
शून्य एक दो तीन चार पाँच छह सात आठ नौ
दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस
बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस
तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस
चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास
पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ
साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर
सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्नासी
अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी
नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे
""".split()
assert len(SMALL) == 100


def hindi_number(n):
    if not 0 <= n <= 999:
        raise ValueError(n)
    if n < 100:
        return SMALL[n]
    hundreds, remainder = divmod(n, 100)
    return f"{SMALL[hundreds]} सौ" + (f" {SMALL[remainder]}" if remainder else "")


def save_mp3(path, audio):
    pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16)
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(64)
    encoder.set_in_sample_rate(24000)
    encoder.set_channels(1)
    encoder.set_quality(2)
    data = encoder.encode(pcm.tobytes()) + encoder.flush()
    path.write_bytes(data)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--speed", type=float, default=0.8)
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--start", type=int, default=1)
    parser.add_argument("--end", type=int, default=999)
    args = parser.parse_args()
    if not 1 <= args.start <= args.end <= 999:
        parser.error("Expected 1 <= start <= end <= 999")
    args.output.mkdir(parents=True, exist_ok=True)
    clips = [("token.mp3", "टोकन।")]
    clips += [(f"digit-{n}.mp3", f"{SMALL[n]}।") for n in range(10)]
    amounts = [1, 40, 125] if args.preview else range(args.start, args.end + 1)
    clips += [(f"amount-{n}.mp3", f"{hindi_number(n)} रुपये मिले।") for n in amounts]
    pipeline = KPipeline(lang_code="h", repo_id="hexgrad/Kokoro-82M")
    for index, (name, text) in enumerate(clips, 1):
        path = args.output / name
        if path.exists() and path.stat().st_size > 0:
            continue
        parts = [audio for _, _, audio in pipeline(text, voice="hf_alpha", speed=args.speed)]
        if not parts:
            raise RuntimeError(f"No audio for {name}")
        save_mp3(path, np.concatenate(parts))
        if index % 50 == 0 or index == len(clips):
            print(f"{index}/{len(clips)}", flush=True)


if __name__ == "__main__":
    main()
