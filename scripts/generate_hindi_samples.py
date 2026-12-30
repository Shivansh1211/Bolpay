"""Generate only five audition clips with locally installed Indic Parler-TTS."""
from pathlib import Path

SAMPLES = [
    ("4721", 40),
    ("1000", 1),
    ("5836", 125),
    ("9064", 499),
    ("9999", 999),
]
DIGITS = ["शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ"]


def sample_text(token, amount):
    words = ", ".join(DIGITS[int(digit)] for digit in token)
    devanagari = str(amount).translate(str.maketrans("0123456789", "०१२३४५६७८९"))
    return f"टोकन {words}। टोकन {words}। {devanagari} रुपये मिले।"


def main():
    import soundfile as sf
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer

    model_id = "ai4bharat/indic-parler-tts"
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    model = ParlerTTSForConditionalGeneration.from_pretrained(model_id).to(device).eval()
    tokenizer = AutoTokenizer.from_pretrained(model_id)
    description_tokenizer = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    description = ("A clear Indian Hindi speaker with a moderate speaking rate. "
                   "The recording is clean and close, with no background noise.")
    description_ids = description_tokenizer(description, return_tensors="pt").to(device)
    output = Path(__file__).resolve().parents[1] / "frontend/public/audio/hi"
    output.mkdir(parents=True, exist_ok=True)
    with torch.inference_mode():
        for token, amount in SAMPLES:
            prompt_ids = tokenizer(sample_text(token, amount), return_tensors="pt").to(device)
            audio = model.generate(
                input_ids=description_ids.input_ids,
                attention_mask=description_ids.attention_mask,
                prompt_input_ids=prompt_ids.input_ids,
                prompt_attention_mask=prompt_ids.attention_mask,
            )
            sf.write(output / f"sample-{token}-{amount}.wav",
                     audio.cpu().numpy().squeeze(), model.config.sampling_rate)


if __name__ == "__main__":
    main()
