"""Review B-10 (decision PR-06): when this computer is set to send web requests some other way,
HermesTube makes no request at all (the SSRF defence of ``core/http`` stays), and it now says so.

- ``GET /status`` carries ``rss_unreachable``, a readable reason, while direct requests are not
  possible, and leaves it out otherwise (optional in the contract);
- ``tube_status`` carries the same reason under ``refresh.unreachable``;
- the request error says the same text;
- the text never names the kind of program in the way (rule R1): a test fails if it does.
"""

from __future__ import annotations

import importlib.util
import json
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeCtx, build_fake_world

from tube_pkg import wiring
from tube_pkg.api import _common
from tube_pkg.api import status as api_status
from tube_pkg.core import http as H
from tube_pkg.core import types as T

ROOT = Path(__file__).resolve().parents[1]
_NETWORK_WORDS = re.compile(r"\bprox(y|ies)\b|\btunnels?\b|\bvpn\b|port.forward", re.IGNORECASE)


def _load_gen_types() -> Any:
    name = "_gen_types_unreachable"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GEN = _load_gen_types()
CONTRACT = GEN.load_contract(ROOT)


@pytest.fixture
def status_world(db: Any, wire: Any, monkeypatch: pytest.MonkeyPatch) -> Any:
    world = build_fake_world(db)
    wire.use_world(world)
    monkeypatch.setattr(wiring, "ensure_ext_server", lambda *, role=None: None)
    monkeypatch.setattr(world.refresher, "kick_if_due", lambda *a, **k: "skipped")
    api_status.reset()
    yield world
    api_status.reset()


def _status() -> dict[str, Any]:
    env = api_status.get_status(None, {})
    assert _common.is_envelope(env) and env["ok"] is True, env
    op = GEN.get_operation(CONTRACT, "getStatus")
    GEN.validate_instance(op.data_schema, env["data"], ROOT, current=op.doc, strict=True)
    return env["data"]


def test_status_gives_the_reason_with_https_proxy_set(
    status_world: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("HTTPS_PROXY", "http://192.0.2.10:3128")
    reason = _status()["rss_unreachable"]
    assert "YouTube could not be reached from this computer" in reason


def test_status_says_nothing_when_direct_requests_work(
    status_world: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(urllib.request, "getproxies", lambda: {})
    assert "rss_unreachable" not in _status()


def test_the_reason_never_names_a_network_program(monkeypatch: pytest.MonkeyPatch) -> None:
    assert not _NETWORK_WORDS.search(H.UNREACHABLE_MESSAGE), H.UNREACHABLE_MESSAGE
    monkeypatch.setattr(urllib.request, "getproxies", lambda: {"https": "set"})
    transport = H.UrllibTransport()
    client = H.Client(transport=transport, sleep=lambda _: pytest.fail("retried"))
    with pytest.raises(T.HttpError) as err:
        client.get("https://www.youtube.com/")
    assert str(err.value) == H.UNREACHABLE_MESSAGE
    assert not _NETWORK_WORDS.search(str(err.value))


def test_tube_status_gives_the_same_reason(
    status_world: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("HTTPS_PROXY", "http://192.0.2.10:3128")
    plugin_init = importlib.util.spec_from_file_location(
        "_tube_plugin_init_unreachable", ROOT / "plugin" / "__init__.py"
    )
    assert plugin_init is not None and plugin_init.loader is not None
    module = importlib.util.module_from_spec(plugin_init)
    plugin_init.loader.exec_module(module)
    ctx = FakeCtx()
    module.register(ctx)
    data = json.loads(ctx.dispatch_tool("tube_status", {}))
    assert data["refresh"]["unreachable"] == H.UNREACHABLE_MESSAGE
