import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class SyntheticSpeechDatasetTests(unittest.TestCase):
    def test_dataset_is_twenty_synthetic_arabic_property_requests(self):
        dataset = json.loads((ROOT / "speech-eval" / "phrases.json").read_text(encoding="utf-8"))
        phrases = dataset["phrases"]
        self.assertTrue(dataset["synthetic_only"])
        self.assertEqual(dataset["locale"], "ar-EG")
        self.assertEqual(len(phrases), 20)
        self.assertEqual(len({phrase["id"] for phrase in phrases}), 20)
        self.assertTrue(all(phrase["text"].strip() and phrase["critical_slots"] for phrase in phrases))

    def test_corpus_variants_yield_sixty_recordings(self):
        dataset = json.loads((ROOT / "speech-eval" / "phrases.json").read_text(encoding="utf-8"))
        variants = dataset["variants"]
        self.assertEqual(variants, ["clean", "noise_20db", "noise_10db"])
        self.assertEqual(len(dataset["phrases"]) * len(variants), 60)


if __name__ == "__main__":
    unittest.main()
