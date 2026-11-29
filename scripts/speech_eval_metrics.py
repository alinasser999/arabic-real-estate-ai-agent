"""Dependency-free text and critical-slot metrics for synthetic ASR evaluation."""

from __future__ import annotations

import re
import unicodedata
from typing import Iterable

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_DIACRITICS = re.compile(r"[\u064B-\u065F\u0670\u0640]")
_SEPARATORS = re.compile(r"[^\w-]+", re.UNICODE)


def normalize_arabic(value: str) -> str:
    text = unicodedata.normalize("NFKC", value).translate(_DIGITS)
    text = _DIACRITICS.sub("", text).lower()
    text = text.translate(str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه"}))
    return " ".join(_SEPARATORS.sub(" ", text).split())


def _edit_distance(reference: Iterable[str], hypothesis: Iterable[str]) -> int:
    left = list(reference)
    right = list(hypothesis)
    previous = list(range(len(right) + 1))
    for row, left_item in enumerate(left, 1):
        current = [row]
        for column, right_item in enumerate(right, 1):
            current.append(min(
                current[column - 1] + 1,
                previous[column] + 1,
                previous[column - 1] + (left_item != right_item),
            ))
        previous = current
    return previous[-1]


def word_error_rate(reference: str, hypothesis: str) -> float:
    ref = normalize_arabic(reference).split()
    hyp = normalize_arabic(hypothesis).split()
    return _edit_distance(ref, hyp) / max(1, len(ref))


def character_error_rate(reference: str, hypothesis: str) -> float:
    ref = list(normalize_arabic(reference).replace(" ", ""))
    hyp = list(normalize_arabic(hypothesis).replace(" ", ""))
    return _edit_distance(ref, hyp) / max(1, len(ref))


def slot_accuracy(transcript: str, expected_slots: dict[str, list[str]]) -> tuple[int, int]:
    normalized = f" {normalize_arabic(transcript)} "
    matched = 0
    for variants in expected_slots.values():
        if any(f" {normalize_arabic(variant)} " in normalized for variant in variants if variant.strip()):
            matched += 1
    return matched, len(expected_slots)
