"""AI availability comes from the public ``ctx.llm`` route, not from core's config (plan A10).

- ``ctx.llm`` raises the host's "no provider configured" error → the status screen
  (``GET /ai/status``) says the AI is unavailable (``no_model``), and nothing reads
  ``hermes_cli.config`` (no ``model`` / ``auxiliary.<task>`` parsing);
- a configured model keeps showing "available", and after an answer the status names the
  provider and model that answered (``result.provider`` / ``result.model``);
- "Try again" after picking a model: the "no model" mark expires and a success clears it.
"""

from __future__ import annotations

from typing import Any

import pytest
from fakes import FakeCtx, FakeSettings

from tube_pkg import wiring
from tube_pkg.adapters import hermes_llm
from tube_pkg.api import ai as ai_api
from tube_pkg.core import ai
from tube_pkg.core import types as T


class AuxiliaryClientUnavailable(RuntimeError):
    """Shape of ``agent.auxiliary_unavailable.AuxiliaryClientUnavailable`` (matched by name)."""


NOT_CONFIGURED = (
    "No LLM provider configured for task=hermes_tube_curator provider=auto. Run: hermes setup"
)


def organize_payload() -> dict[str, Any]:
    return {
        "items": [{"channel_id": "UC" + "a" * 22, "title": "Channel"}],
        "folders": ["Science"],
        "language": "en",
    }


def organize_answer() -> dict[str, Any]:
    return {
        "items": [
            {
                "channel_id": "UC" + "a" * 22,
                "folder": "Science",
                "new_folder": True,
                "tags": [],
                "confidence": 0.9,
                "why": "Science channel.",
            }
        ]
    }


@pytest.fixture
def no_core_config(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """``hermes_cli.config`` readers explode and are recorded when called."""
    config = pytest.importorskip("hermes_cli.config")
    called: list[str] = []
    for name in ("load_config_readonly", "load_config", "read_user_config_raw"):

        def boom(*args: Any, _name: str = name, **kwargs: Any) -> Any:
            called.append(_name)
            raise AssertionError(f"hermes_cli.config.{_name} called")

        monkeypatch.setattr(config, name, boom)
    return called


def _status_screen(monkeypatch: pytest.MonkeyPatch, llm: Any) -> dict[str, Any]:
    """What the Desktop status screen gets: ``GET /ai/status`` over this ``LLM``."""
    monkeypatch.setattr(wiring, "get_llm", lambda: llm)
    envelope = ai_api.get_ai_status(None, {})
    assert envelope["ok"] is True
    return envelope["data"]


def test_not_configured_error_shows_unavailable(
    monkeypatch: pytest.MonkeyPatch, no_core_config: list[str]
) -> None:
    ctx = FakeCtx()
    ctx.llm.script(AuxiliaryClientUnavailable(NOT_CONFIGURED))
    llm = ai.build(settings=FakeSettings(), llm_backend=hermes_llm.build(ctx=ctx))
    with pytest.raises(T.LLMUnavailable) as info:
        llm.complete_structured(T.AiTask.organize, organize_payload())
    assert info.value.details.get("reason") == ai.NO_MODEL
    status = _status_screen(monkeypatch, llm)
    assert status["available"] is False
    assert status["reason"] == ai.NO_MODEL
    assert no_core_config == []


def test_configured_model_shows_available(
    monkeypatch: pytest.MonkeyPatch, no_core_config: list[str]
) -> None:
    ctx = FakeCtx()
    ctx.llm.provider, ctx.llm.model = "openrouter", "some-model"
    ctx.llm.script(organize_answer())
    llm = ai.build(settings=FakeSettings(), llm_backend=hermes_llm.build(ctx=ctx))
    before = _status_screen(monkeypatch, llm)
    assert before["available"] is True and before["reason"] is None
    out = llm.complete_structured(T.AiTask.organize, organize_payload())
    assert out["items"][0]["folder"] == "Science"
    after = _status_screen(monkeypatch, llm)
    assert after["available"] is True
    assert after["model"] == "some-model" and after["provider"] == "openrouter"
    assert len(ctx.llm.calls) == 1, "the status screen never calls the model"
    assert no_core_config == []


def test_no_model_mark_expires_and_try_again_works(
    monkeypatch: pytest.MonkeyPatch, no_core_config: list[str]
) -> None:
    now = [1000.0]
    monkeypatch.setattr(hermes_llm.time, "monotonic", lambda: now[0])
    ctx = FakeCtx()
    ctx.llm.script(AuxiliaryClientUnavailable(NOT_CONFIGURED), organize_answer())
    llm = ai.build(settings=FakeSettings(), llm_backend=hermes_llm.build(ctx=ctx))
    with pytest.raises(T.LLMUnavailable):
        llm.complete_structured(T.AiTask.organize, organize_payload())
    assert llm.available() is False
    now[0] += hermes_llm.NO_MODEL_TTL_S + 1  # the person picked a model meanwhile
    assert llm.available() is True
    assert llm.complete_structured(T.AiTask.organize, organize_payload())["items"]
    assert ai.status_of(llm).available is True
    assert no_core_config == []


def test_no_ctx_is_unavailable_without_reading_config(no_core_config: list[str]) -> None:
    backend = hermes_llm.build(ctx=None)
    assert backend.available() is False
    assert no_core_config == []
