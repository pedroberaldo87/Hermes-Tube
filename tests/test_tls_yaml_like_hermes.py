"""Plan B25 (U00-R1, U00-R2): TLS trust and YAML parsing the way Hermes core does them.

- TLS: core takes trust from the OS store (``agent/ssl_verify.py`` installs ``truststore`` into
  ``ssl.SSLContext`` process-wide). That module is not in ``hermes_cli/data/plugin_api.json`` at
  v0.23.1, so the plugin does not import it: it builds ``ssl.create_default_context()`` with no
  ``cafile``, which inside Hermes inherits the platform store, and never pins ``certifi``'s bundle
  (a corporate root that works for Hermes must work here too).
- YAML: read the same safe YAML 1.1 data without calling a private host API.
"""

from __future__ import annotations

import importlib
import sys
import types
from pathlib import Path
from typing import Any

import pytest

from tube_pkg._id import PLUGIN_ID


def _http() -> Any:
    return importlib.import_module("tube_pkg.core.http")


def _yaml() -> Any:
    return importlib.import_module("tube_pkg._yaml")


def test_ssl_context_uses_system_store(monkeypatch: pytest.MonkeyPatch) -> None:
    H = _http()
    calls: list[dict[str, Any]] = []
    real = H.ssl.create_default_context

    def spy(*args: Any, **kwargs: Any) -> Any:
        calls.append({"args": args, **kwargs})
        return real()

    def certifi_where() -> str:
        return "/nonexistent/certifi/cacert.pem"  # a pinned bundle would show up as cafile=

    monkeypatch.setattr(H.ssl, "create_default_context", spy)
    monkeypatch.setitem(sys.modules, "certifi", types.SimpleNamespace(where=certifi_where))
    context = H._ssl_context()
    assert calls == [{"args": ()}], calls  # no cafile / capath / cadata: the default store
    assert context.verify_mode is H.ssl.CERT_REQUIRED and context.check_hostname is True
    H.UrllibTransport()  # the default transport builds its context the same way
    assert len(calls) == 2 and calls[1] == {"args": ()}
    src = Path(H.__file__).read_text(encoding="utf-8")
    assert "import certifi" not in src and "certifi.where" not in src


def test_yaml_independent_of_private_host_api(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(stream: Any) -> Any:
        pytest.fail("private YAML API called")

    monkeypatch.setitem(sys.modules, "hermes_yaml", types.SimpleNamespace(safe_load=forbidden))
    assert _yaml().safe_load("a: 1") == {"a": 1}


def test_yaml_falls_back_without_hermes_yaml(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(sys.modules, "hermes_yaml", None)  # import raises ImportError
    assert _yaml().safe_load("a: 1\nb: [x, 'y']\n") == {"a": 1, "b": ["x", "y"]}
    assert _yaml().safe_load("") is None


def test_yaml_11_settings() -> None:
    lines = ["plugins:", "  entries:", f"    {PLUGIN_ID}:", "      settings: {rss: 45, x: yes}"]
    text = "\n".join(lines) + "\n"
    data = _yaml().safe_load(text)
    assert data["plugins"]["entries"][PLUGIN_ID]["settings"] == {
        "rss": 45,
        "x": True,  # YAML 1.1 booleans, the same policy as before
    }


def test_duplicate_keys_are_not_silently_replaced(monkeypatch: pytest.MonkeyPatch) -> None:
    from ruamel.yaml.constructor import DuplicateKeyError

    monkeypatch.setitem(sys.modules, "hermes_yaml", None)
    with pytest.raises(DuplicateKeyError):
        _yaml().safe_load("language: en\nlanguage: pt-BR\n")
