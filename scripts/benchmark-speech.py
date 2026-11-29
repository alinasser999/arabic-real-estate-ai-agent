#!/usr/bin/env python3
"""Compare local ASR candidates on the generated synthetic corpus."""

from __future__ import annotations

import argparse
import ctypes
import json
import os
import statistics
import sys
import time
from pathlib import Path

from speech_eval_metrics import character_error_rate, normalize_arabic, slot_accuracy, word_error_rate


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CORPUS = ROOT / "var" / "speech-eval" / "corpus"
MODEL_CACHE = ROOT / "var" / "speech-models"


def peak_rss_megabytes() -> float | None:
    try:
        class ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [("cb", ctypes.c_ulong), ("PageFaultCount", ctypes.c_ulong), ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]

        counters = ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(counters)
        process = ctypes.windll.kernel32.GetCurrentProcess()
        if ctypes.windll.psapi.GetProcessMemoryInfo(process, ctypes.byref(counters), counters.cb):
            return round(counters.PeakWorkingSetSize / (1024 * 1024), 1)
    except (AttributeError, OSError):
        pass
    try:
        import psutil
        return round(psutil.Process().memory_info().rss / (1024 * 1024), 1)
    except ImportError:
        return None


def load_recognizer(name: str, threads: int):
    if name.startswith("faster-whisper-"):
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise RuntimeError("Install faster-whisper in the selected isolated Python environment") from exc
        size = name.removeprefix("faster-whisper-")
        return ("faster-whisper", WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=threads, download_root=str(MODEL_CACHE / "faster-whisper")))
    if name == "qwen3-asr-0.6b":
        os.environ["HF_HOME"] = str(MODEL_CACHE / "huggingface")
        try:
            import torch
            from qwen_asr import Qwen3ASRModel
        except ImportError as exc:
            raise RuntimeError("Install qwen-asr and its PyTorch dependencies in an isolated Python 3.12 environment") from exc
        model = Qwen3ASRModel.from_pretrained("Qwen/Qwen3-ASR-0.6B", dtype=torch.float32, device_map="cpu", max_inference_batch_size=1, max_new_tokens=256)
        return ("qwen3-asr", model)
    raise ValueError(f"Unsupported ASR candidate: {name}")


def transcribe(engine: str, model, audio_path: Path) -> str:
    if engine == "faster-whisper":
        segments, _info = model.transcribe(str(audio_path), language="ar", beam_size=5, vad_filter=True)
        return " ".join(segment.text.strip() for segment in list(segments)).strip()
    results = model.transcribe(audio=str(audio_path), language="Arabic")
    if len(results) != 1:
        raise RuntimeError("Qwen3-ASR returned a result count different from one")
    return str(results[0].text).strip()


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, max(0, int((len(ordered) * p + 0.999999)) - 1))]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, choices=["faster-whisper-small", "faster-whisper-medium", "qwen3-asr-0.6b"])
    parser.add_argument("--corpus-dir", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    manifest_path = args.corpus_dir / "manifest.jsonl"
    if not manifest_path.is_file():
        print("Synthetic corpus manifest is missing. Generate it with scripts/generate-speech-corpus.py first.", file=sys.stderr)
        return 2
    rows = [json.loads(line) for line in manifest_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not rows or any(row.get("synthetic") is not True for row in rows):
        print("Refusing to evaluate a missing or non-synthetic corpus.", file=sys.stderr)
        return 2
    try:
        engine, model = load_recognizer(args.model, args.threads)
    except (ImportError, RuntimeError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    sample_results = []
    latencies: list[float] = []
    wer_values: list[float] = []
    cer_values: list[float] = []
    slot_hits = slot_total = 0
    cpu_start = time.process_time()
    wall_start = time.monotonic()
    for index, row in enumerate(rows, 1):
        audio_path = args.corpus_dir / row["audio_path"]
        if not audio_path.is_file():
            print(f"Missing synthetic audio file for {row['phrase_id']} variant {row['variant']}.", file=sys.stderr)
            return 2
        started = time.monotonic()
        transcript = transcribe(engine, model, audio_path)
        latency_ms = (time.monotonic() - started) * 1000
        matched, total = slot_accuracy(transcript, row["critical_slots"])
        sample_wer = word_error_rate(row["reference"], transcript)
        sample_cer = character_error_rate(row["reference"], transcript)
        latencies.append(latency_ms)
        wer_values.append(sample_wer)
        cer_values.append(sample_cer)
        slot_hits += matched
        slot_total += total
        sample_results.append({"phrase_id": row["phrase_id"], "variant": row["variant"], "wer": sample_wer, "cer": sample_cer, "critical_slots_correct": matched, "critical_slots_total": total, "latency_ms": round(latency_ms, 1), "reference_normalized": normalize_arabic(row["reference"]), "transcript": transcript})
        if index % 10 == 0 or index == len(rows):
            print(f"Evaluated {index}/{len(rows)} synthetic recordings")

    wall_seconds = time.monotonic() - wall_start
    cpu_seconds = time.process_time() - cpu_start
    by_variant = {}
    for variant in sorted({row["variant"] for row in sample_results}):
        subset = [row for row in sample_results if row["variant"] == variant]
        by_variant[variant] = {"count": len(subset), "mean_wer": round(statistics.mean(row["wer"] for row in subset), 4), "mean_cer": round(statistics.mean(row["cer"] for row in subset), 4), "slot_accuracy": round(sum(row["critical_slots_correct"] for row in subset) / max(1, sum(row["critical_slots_total"] for row in subset)), 4), "latency_ms_p50": round(percentile([row["latency_ms"] for row in subset], 0.50), 1), "latency_ms_p95": round(percentile([row["latency_ms"] for row in subset], 0.95), 1)}
    report = {"model": args.model, "runtime": "CPU int8" if engine == "faster-whisper" else "CPU float32", "sample_count": len(sample_results), "corpus_synthetic_only": True, "language_forced": "Arabic", "metrics": {"mean_wer": round(statistics.mean(wer_values), 4), "mean_cer": round(statistics.mean(cer_values), 4), "critical_slot_accuracy": round(slot_hits / max(1, slot_total), 4), "latency_ms_p50": round(percentile(latencies, 0.50), 1), "latency_ms_p95": round(percentile(latencies, 0.95), 1), "wall_seconds": round(wall_seconds, 2), "cpu_seconds": round(cpu_seconds, 2), "cpu_threads": args.threads, "peak_rss_mb": peak_rss_megabytes()}, "by_variant": by_variant, "samples": sample_results}
    output_path = args.output or ROOT / "var" / "speech-eval" / f"{args.model}-results.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({key: report[key] for key in ("model", "runtime", "sample_count", "metrics", "by_variant")}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
