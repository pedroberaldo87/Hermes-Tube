"""``GET /cleanup`` serves the real ex-subscription retention (plan B16, U07-F4).

The Desktop's unsubscribe approval card and the Ex-subscriptions section say how many days a
cancelled channel stays there to resubscribe. That number is the ``ex_retention_days`` setting
(min 1, default 30), which maintenance applies. The route sends the value the cleanup service
itself uses, so the screen never shows a fixed "30 days".

Unit R2DSK.
"""

from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeSettings

from tube_pkg import wiring
from tube_pkg.api import _common
from tube_pkg.api import cleanup as api_cleanup

ROOT = Path(__file__).resolve().parents[1]


def _load_gen() -> types.ModuleType:
    name = "_gen_types_cleanup_retention"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GEN = _load_gen()
CONTRACT = GEN.load_contract(ROOT)
OPS = {(op.method, op.path): op for op in GEN.iter_operations(CONTRACT)}


class _Cleanup:
    def __init__(self, settings: Any) -> None:
        self.settings = settings

    def latest_scan(self) -> None:
        return None


@pytest.mark.parametrize(("value", "expected"), [(45, 45), (7, 7), (30, 30)])
def test_get_cleanup_serves_the_retention_setting(
    monkeypatch: pytest.MonkeyPatch, value: int, expected: int
) -> None:
    monkeypatch.setattr(
        wiring, "get_cleanup", lambda: _Cleanup(FakeSettings(ex_retention_days=value))
    )
    env = _common.call_rest(api_cleanup.get_cleanup, None, {})
    assert env["ok"] is True, env
    assert env["data"]["ex_retention_days"] == expected
    assert "ex_retention_days" in CONTRACT.api["components"]["schemas"]["CleanupView"]["properties"]
    GEN.validate_instance(OPS[("GET", "/cleanup")].data_schema, env["data"], ROOT)


def test_unreadable_retention_falls_back_to_the_default(monkeypatch: pytest.MonkeyPatch) -> None:
    broken = types.SimpleNamespace(get=lambda key, default=None: "not a number")
    monkeypatch.setattr(wiring, "get_cleanup", lambda: _Cleanup(broken))
    env = _common.call_rest(api_cleanup.get_cleanup, None, {})
    assert env["data"]["ex_retention_days"] == 30
