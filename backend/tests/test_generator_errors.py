"""Tests for LLM provider error classification and default Gemini model configuration."""

import database as db
from services.generator import CopilotGenerator, NoProviderError


class _FailingBackend:
    is_available = True

    def __init__(self, exc: Exception):
        self._exc = exc

    def generate(self, prompt: str) -> str:
        raise self._exc


def test_default_gemini_models_are_current():
    assert "gemini-2.5-flash" in db.DEFAULT_GEMINI_MODELS
    assert "gemini-3.5-flash" not in db.DEFAULT_GEMINI_MODELS


def test_expired_key_error_is_surfaced():
    gen = CopilotGenerator(gemini_api_keys=["expired-key"])
    gen._gemini = _FailingBackend(RuntimeError("400 API_KEY_INVALID: API key expired. Please renew the API key."))
    try:
        gen.analyze_job("Robotics Engineer at DLR")
        assert False, "Expected NoProviderError"
    except NoProviderError as exc:
        assert "expired or invalid" in str(exc).lower()


def test_quota_error_is_surfaced():
    gen = CopilotGenerator(gemini_api_keys=["quota-key"])
    gen._gemini = _FailingBackend(RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded"))
    try:
        gen.analyze_job("Robotics Engineer at DLR")
        assert False, "Expected NoProviderError"
    except NoProviderError as exc:
        assert "quota or rate limit" in str(exc).lower()


def test_unreachable_error_is_surfaced():
    gen = CopilotGenerator(gemini_api_keys=["valid-key"])
    gen._gemini = _FailingBackend(RuntimeError("Connection timed out: network unreachable"))
    try:
        gen.analyze_job("Robotics Engineer at DLR")
        assert False, "Expected NoProviderError"
    except NoProviderError as exc:
        assert "unreachable" in str(exc).lower()


def test_heuristic_extract_works_without_keys():
    gen = CopilotGenerator()
    meta = gen.extract_job_details("Robotics Engineer\nDLR\nMunich, Germany\nBuild autonomous systems.")
    assert meta["description"]
