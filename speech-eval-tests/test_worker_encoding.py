import importlib.util
import io
import json
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
WORKER = ROOT / "integrations" / "speech" / "faster_whisper_worker.py"


def load_worker():
    spec = importlib.util.spec_from_file_location("faster_whisper_worker", WORKER)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


class _ByteSink:
    def __init__(self):
        self.buffer = io.BytesIO()
        self.text_writes = 0

    def write(self, value):
        self.text_writes += 1
        self.buffer.write(value.encode("utf-8"))

    def flush(self):
        pass


class WorkerEncodingTests(unittest.TestCase):
    def test_send_writes_utf8_arabic_bytes_without_replacement_characters(self):
        worker = load_worker()
        sink = _ByteSink()
        original = sys.stdout
        sys.stdout = sink
        try:
            worker.send({"type": "result", "id": "probe", "text": "هات تفاصيل الوحدة M-01"})
        finally:
            sys.stdout = original
        raw = sink.buffer.getvalue()
        decoded = raw.decode("utf-8")
        payload = json.loads(decoded)
        self.assertEqual(payload["text"], "هات تفاصيل الوحدة M-01")
        self.assertNotIn("\ufffd", decoded)
        self.assertIn("M-01", payload["text"])
        # The worker must bypass the Windows legacy code page entirely.
        self.assertEqual(sink.text_writes, 0)


if __name__ == "__main__":
    unittest.main()
