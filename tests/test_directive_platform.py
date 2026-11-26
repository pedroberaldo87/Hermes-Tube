"""Plan C8 (U06-F9): the calling session's platform decides whether a tool answer carries cards.

A gateway serves many sessions from one process, so a process-wide ``HERMES_PLATFORM`` says
nothing about the session that called the tool. The session value (``gateway.session_context``
contextvars, published) wins; the process variable is not read at all.
"""

from __future__ import annotations

import contextvars
import importlib
from typing import Any

import pytest


def _directive() -> Any:
    return importlib.import_module("tube_pkg.tools.directive")


def _in_session(platform: str, fn: Any) -> Any:
    session_context = pytest.importorskip("gateway.session_context")

    def run() -> Any:
        tokens = session_context.set_session_vars(platform=platform)
        try:
            return fn()
        finally:
            session_context.clear_session_vars(tokens)

    return contextvars.copy_context().run(run)


def test_session_platform_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HERMES_PLATFORM", "desktop")
    monkeypatch.delenv("HERMES_SESSION_PLATFORM", raising=False)
    monkeypatch.delenv("HERMES_SESSION_SOURCE", raising=False)
    d = _directive()
    assert _in_session("telegram", d.session_platform)[0] == "telegram"
    assert _in_session("telegram", d.renders_cards) is False
    assert _in_session("desktop", d.renders_cards) is True


def test_process_platform_alone_decides_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HERMES_PLATFORM", "desktop")
    monkeypatch.delenv("HERMES_SESSION_PLATFORM", raising=False)
    monkeypatch.delenv("HERMES_SESSION_SOURCE", raising=False)
    d = _directive()
    assert _in_session("", d.renders_cards) is False
    # an explicit platform in the call kwargs still wins (if Hermes ever passes one)
    assert _in_session("telegram", lambda: d.renders_cards({"platform": "desktop"})) is True
