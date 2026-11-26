"""Docstrings that state what the code does (V01-F4, V02-F6).

- the AI status probes read only the outcome of the adapter's own calls
  (``HermesLLMBackend._route_details``: "Never reads core's configuration", plan A10), so no
  docstring of ``core/ai.py`` may say they read ``config.yaml`` or "config only";
- the TLS context is the system store only where Hermes core installed ``truststore`` in the
  same process: the plugin host (``plugins.isolation: host``) never does at v0.23.1
  (``plugin_host_child.main``), so there it is OpenSSL's default paths. Both ``core/http.py``
  docstrings must say so instead of an unqualified "like Hermes core".
"""

from __future__ import annotations

import inspect

import pytest

from tube_pkg.core import ai, http

_AI_DOCS = {
    "_backend_provider": ai._backend_provider,
    "_backend_route": ai._backend_route,
    "HermesLLM.status": ai.HermesLLM.status,
}


@pytest.mark.parametrize("name", sorted(_AI_DOCS))
def test_ai_probe_docstrings_name_call_outcomes_not_config(name: str) -> None:
    doc = inspect.getdoc(_AI_DOCS[name]) or ""
    lowered = " ".join(doc.lower().split())
    for claim in ("config.yaml", "config only", "from the configuration", "configuration probe"):
        assert claim not in lowered, f"{name}: {claim!r}"
    assert "outcome" in lowered, name


def test_adapter_still_reads_call_outcomes_only() -> None:
    from tube_pkg.adapters import hermes_llm

    doc = inspect.getdoc(hermes_llm.HermesLLMBackend._route_details) or ""
    assert "Never reads core's configuration" in " ".join(doc.split())


@pytest.mark.parametrize("where", ["module", "_ssl_context"])
def test_tls_docstrings_say_where_the_system_store_applies(where: str) -> None:
    doc = http.__doc__ if where == "module" else http._ssl_context.__doc__
    text = " ".join((doc or "").split())
    if where == "module":
        start = text.index("**TLS trust**")
        text = text[start : text.index("**Body limits**")]
    assert "plugin host" in text, where
    assert "OpenSSL" in text, where
