# Local synthetic speech evaluation

This workflow compares transcription models on synthetic Arabic real-estate requests only. It does not change production speech settings, generate voice replies, or establish accuracy on employees' real Egyptian Arabic voices.

## Corpus

`speech-eval/phrases.json` contains 20 fictional requests about property codes, projects, prices, area, sale/rent, searches, and changes. The generator creates one clean file and two controlled-noise variants per phrase (20 dB and 10 dB SNR), for 60 Telegram-compatible OGG/Opus files. Chatterbox is a test-fixture generator only; no model weights or audio are committed. Files and downloaded weights stay under ignored `var/`. The upstream repository currently labels itself retired research, so this use is isolated to local synthetic fixtures and does not make it a production dependency.

Install FFmpeg separately and confirm `ffmpeg -version` works. Keep each speech stack isolated from the Node agent and from the other Python stacks:

```powershell
uv venv --python 3.11 .venv-chatterbox
uv pip install --python .venv-chatterbox\Scripts\python.exe -r requirements-speech-generator.txt
uv venv --python 3.11 .venv-speech-eval
uv pip install --python .venv-speech-eval\Scripts\python.exe -r requirements-speech.txt
uv python install 3.12
uv venv --python 3.12 .venv-qwen
uv pip install --python .venv-qwen\Scripts\python.exe -r requirements-qwen-asr.txt
```

Run the corpus generator with the Chatterbox environment, then run each recognizer in the environment where it is installed:

```powershell
.venv-chatterbox\Scripts\python.exe scripts\generate-speech-corpus.py
.venv-speech-eval\Scripts\python.exe scripts\benchmark-speech.py --model faster-whisper-small
.venv-speech-eval\Scripts\python.exe scripts\benchmark-speech.py --model faster-whisper-medium
.venv-qwen\Scripts\python.exe scripts\benchmark-speech.py --model qwen3-asr-0.6b
```

The benchmark downloads model files on first use into `var/speech-models/`; the 60 recordings go into `var/speech-eval/corpus/`. Both locations are ignored by Git. These downloads can be large and consume local CPU, RAM, disk, and time. Do not run Qwen 1.7B on this machine without rechecking available memory first. The existing host has 16 GB RAM and an entry-level MX230 GPU, so comparisons are CPU-first and the 1.7B model is excluded.

The report stores normalized WER/CER, critical-slot accuracy for codes, amounts and project names, p50/p95 per-recording latency, wall/CPU time, threads, peak RSS, and sanitized-by-purpose synthetic transcript results. The report itself is local synthetic QA data and stays in ignored `var/`.

## What has run in this checkout

`npm run speech:eval:unit` passed five tests for the phrase set, its 20 × 3 recording plan, Arabic normalization, WER/CER, and critical-slot scoring. The full corpus has not been generated, and there are no ASR WER/CER, critical-slot, or latency comparison results.

At the time of the implementation run, the host had 15.8 GB total RAM with 1.8 GB free and 30.7 GB free disk space. To avoid competing with the currently running desktop workload, Chatterbox and Qwen were not installed and no model weights were downloaded. The existing `.venv-speech` contains faster-whisper, but no comparison can run until synthetic audio exists. Continue only when adequate free memory is available; do not treat the currently configured faster-whisper transcription path as accurate for Egyptian dialect.

## Interpretation limits

- This corpus uses synthesized speech, so it does not cover real employees, accents, microphones, Telegram compression variations, or conversational overlap.
- Arabic-language support does not prove Egyptian dialect accuracy. Human review of a safe, separately approved Egyptian Arabic test set would be needed before production selection.
- The plan uses Chatterbox to produce fixtures only. Text-to-speech remains outside this evaluation and does not change production bot behavior.
- DeepFilterNet is deferred until the clean/noise comparison shows that noise reduction is needed and can be measured without harming clean speech or latency.
- Qwen 1.7B and any production ASR switch require a new resource and acceptance review.
