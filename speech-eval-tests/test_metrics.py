import unittest

from scripts.speech_eval_metrics import character_error_rate, normalize_arabic, slot_accuracy, word_error_rate


class SpeechEvaluationMetricsTests(unittest.TestCase):
    def test_normalizes_arabic_digits_and_diacritics_without_erasing_letters(self):
        self.assertEqual(normalize_arabic("مَدِينَتِي ٣٤٠٠٠٠٠"), "مدينتي 3400000")

    def test_word_and_character_error_rates_have_expected_denominators(self):
        self.assertAlmostEqual(word_error_rate("هات M-05 تفاصيل", "هات M-05 الوحدة"), 1 / 3)
        self.assertAlmostEqual(character_error_rate("abc", "adc"), 1 / 3)

    def test_slot_accuracy_uses_explicit_expected_variants(self):
        expected = {"unit_code": ["M-05"], "price": ["3400000", "٣٤٠٠٠٠٠"]}
        self.assertEqual(slot_accuracy("سعر الوحدة M-05 هو ٣٤٠٠٠٠٠ جنيه", expected), (2, 2))
        self.assertEqual(slot_accuracy("سعر الوحدة M-05 هو ٣٢٠٠٠٠٠ جنيه", expected), (1, 2))


if __name__ == "__main__":
    unittest.main()
