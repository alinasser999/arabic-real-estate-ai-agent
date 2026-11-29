import argparse
import base64
import binascii
import io
import json
import os
import sys


def send(payload):
    # Emit UTF-8 bytes directly. On Windows the default stdout encoding is a
    # legacy code page, which turns Arabic transcripts into unusable text.
    line = (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    stream = getattr(sys.stdout, "buffer", None)
    if stream is not None:
        stream.write(line)
        stream.flush()
    else:
        sys.stdout.write(line.decode("utf-8"))
        sys.stdout.flush()


def main():
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            try:
                reconfigure(encoding="utf-8", errors="strict")
            except (ValueError, OSError):
                pass
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", choices=("base", "small", "medium"), required=True)
    parser.add_argument("--model-dir", required=True)
    parser.add_argument("--language", default="ar")
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()

    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("OMP_NUM_THREADS", str(args.threads))
    try:
        from faster_whisper import WhisperModel

        model = WhisperModel(
            args.model,
            device="cpu",
            compute_type="int8",
            cpu_threads=args.threads,
            num_workers=1,
            download_root=args.model_dir,
        )
    except Exception:
        send({"type": "ready", "ok": False})
        return 2

    send({"type": "ready", "ok": True})
    for line in sys.stdin:
        try:
            request = json.loads(line)
            request_id = request.get("id")
            encoded = request.get("audio")
            if not isinstance(request_id, str) or not isinstance(encoded, str):
                continue
            try:
                audio = base64.b64decode(encoded, validate=True)
            except (binascii.Error, ValueError):
                send({"type": "result", "id": request_id, "error": "invalid_audio"})
                continue
            if len(audio) > 5 * 1024 * 1024 or len(audio) < 32 or not audio.startswith(b"OggS") or b"OpusHead" not in audio[:512]:
                send({"type": "result", "id": request_id, "error": "invalid_audio"})
                continue
            try:
                segments, _ = model.transcribe(
                    io.BytesIO(audio),
                    language=args.language,
                    task="transcribe",
                    beam_size=3,
                    condition_on_previous_text=False,
                    vad_filter=True,
                )
                transcript = " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()
                if not transcript:
                    send({"type": "result", "id": request_id, "error": "no_speech"})
                elif len(transcript) > 12000:
                    send({"type": "result", "id": request_id, "error": "transcription_failed"})
                else:
                    send({"type": "result", "id": request_id, "text": transcript})
            except Exception:
                send({"type": "result", "id": request_id, "error": "transcription_failed"})
        except Exception:
            continue
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
