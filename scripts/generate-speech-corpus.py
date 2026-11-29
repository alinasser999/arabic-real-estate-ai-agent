#!/usr/bin/env python3
"""Generate 20 synthetic Arabic property utterances in clean and noisy Telegram OGG variants."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
PHRASES = ROOT / "speech-eval" / "phrases.json"
DEFAULT_OUT = ROOT / "var" / "speech-eval" / "corpus"


def make_noise(samples: np.ndarray, rng: np.random.Generator, snr_db: float) -> np.ndarray:
    speech = np.asarray(samples, dtype=np.float32).reshape(-1)
    rms = float(np.sqrt(np.mean(np.square(speech), dtype=np.float64)))
    if rms < 1e-6:
        raise ValueError("Chatterbox produced silent audio")
    noise = rng.normal(0.0, 1.0, size=speech.shape).astype(np.float32)
    noise_rms = float(np.sqrt(np.mean(np.square(noise), dtype=np.float64)))
    noise *= (rms / (10.0 ** (snr_db / 20.0))) / max(noise_rms, 1e-9)
    mixed = speech + noise
    peak = float(np.max(np.abs(mixed)))
    return (mixed / max(peak, 1.0)).astype(np.float32)


def encode_telegram_ogg(ffmpeg: str, source: Path, destination: Path) -> None:
    command = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(source), "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "24k", str(destination)]
    subprocess.run(command, check=True, capture_output=True, text=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--limit", type=int, default=20, help="Use fewer phrases only for a generation smoke check")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("ffmpeg is required to encode Telegram OGG/Opus audio.", file=sys.stderr)
        return 2
    try:
        import soundfile as sf
        import torch
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    except ImportError as exc:
        print(f"Missing test-only generator dependency ({exc.name}). See docs/speech-eval.md; no audio was generated.", file=sys.stderr)
        return 2
    phrase_data = json.loads(PHRASES.read_text(encoding="utf-8"))
    phrases = phrase_data["phrases"][:max(0, min(args.limit, len(phrase_data["phrases"]))) ]
    if not phrases:
        print("No phrases selected.", file=sys.stderr)
        return 2
    args.out_dir.mkdir(parents=True, exist_ok=True)
    temp_dir = args.out_dir / "wav-temp"
    temp_dir.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(20261116)
    model = ChatterboxMultilingualTTS.from_pretrained(device=args.device, t3_model="v3")
    manifest_path = args.out_dir / "manifest.jsonl"
    rng = np.random.default_rng(20261116)
    with manifest_path.open("w", encoding="utf-8", newline="\n") as manifest:
        for index, phrase in enumerate(phrases):
            with torch.inference_mode():
                audio = model.generate(phrase["text"], language_id="ar")
            samples = audio.detach().float().cpu().numpy().squeeze()
            sample_rate = int(model.sr)
            source = temp_dir / f"{phrase['id']}.wav"
            sf.write(source, samples, sample_rate, subtype="PCM_16")
            variants = [("clean", samples), ("noise_20db", make_noise(samples, rng, 20.0)), ("noise_10db", make_noise(samples, rng, 10.0))]
            for variant, waveform in variants:
                variant_wav = temp_dir / f"{phrase['id']}-{variant}.wav"
                if variant != "clean":
                    sf.write(variant_wav, waveform, sample_rate, subtype="PCM_16")
                else:
                    variant_wav = source
                audio_path = args.out_dir / f"{phrase['id']}-{variant}.ogg"
                encode_telegram_ogg(ffmpeg, variant_wav, audio_path)
                row = {"phrase_id": phrase["id"], "variant": variant, "reference": phrase["text"], "critical_slots": phrase["critical_slots"], "audio_path": audio_path.relative_to(args.out_dir).as_posix(), "synthetic": True}
                manifest.write(json.dumps(row, ensure_ascii=False) + "\n")
            print(f"Generated {index + 1}/{len(phrases)} synthetic phrases")
    shutil.rmtree(temp_dir, ignore_errors=True)
    print(json.dumps({"phrases": len(phrases), "audio_files": len(phrases) * 3, "manifest": str(manifest_path)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
