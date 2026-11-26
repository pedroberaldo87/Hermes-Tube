"""Code texts that rounds 2-3 made false (decisions D3 and D7, plan B3 follow-up).

- D3: cleanup approval comes only from the Desktop RPC (``cleanup.approve``) or the local Hermes
  CLI prompt (``/tube cleanup`` on surface ``cli``); no chat button approves, and the command is
  ``/tube cleanup`` (``faxina`` is only the Portuguese alias). The refusal text and the module
  docstring of ``core/cleanup.py`` must say so.
- D7: approving does not start anything on its own: one "Run now" click in the extension popup
  releases the current queue (up to 100 items, for 2 hours). The ``/tube cleanup`` confirmation and
  summary must say that in both languages.
- The contract files describe the code as it is now: ``ImportBody`` is ``{data}`` only (B9),
  ``contract/llm.md`` has the four tasks and the system-prompt + untrusted-block layout (B6, B10),
  and api.yaml / ext-protocol.md name the body caps (B11) and the D7 Run now release.
"""

from __future__ import annotations

import importlib
from pathlib import Path

import pytest
import yaml


def _cleanup():
    return importlib.import_module("tube_pkg.core.cleanup")


def test_refusal_names_the_two_real_approval_paths() -> None:
    cleanup = _cleanup()
    T = importlib.import_module("tube_pkg.core.types")
    with pytest.raises(T.ApprovalRefused) as info:
        cleanup.require_human("desktop_rpc")
    msg = str(info.value)
    assert "faxina" not in msg and "button" not in msg
    assert "cleanup.approve" in msg and "/tube cleanup" in msg and "CLI" in msg


def test_cleanup_docstring_has_no_chat_button() -> None:
    doc = _cleanup().__doc__ or ""
    head = doc.split("- **Scan**")[0]
    assert "/tube faxina" not in head
    assert "/tube cleanup" in head and "CLI" in head
    assert "Run now" in head


@pytest.mark.parametrize("lang", ["en", "pt"])
def test_cleanup_texts_say_run_now(lang: str) -> None:
    text = importlib.import_module("tube_pkg.commands")._TEXT[lang]
    run_now = {"en": "Run now", "pt": "Executar agora"}[lang]
    for key in ("cleanup_q2", "cleanup_summary"):
        assert run_now in text[key], (key, text[key])
    stale = {
        "en": ("runs it later", "(the extension runs it)"),
        "pt": ("executa depois", "(a extensão executa)"),
    }[lang]
    for key, value in text.items():
        for phrase in stale:
            assert phrase not in value, (key, value)


ROOT = Path(__file__).resolve().parents[1]


def test_contract_files_match_the_code() -> None:
    api_text = (ROOT / "contract" / "api.yaml").read_text(encoding="utf-8")
    body = yaml.safe_load(api_text)["components"]["schemas"]["ImportBody"]
    assert set(body["properties"]) == {"data"} and body["required"] == ["data"]
    assert body["additionalProperties"] is False
    assert "mytube-backup.json" not in api_text and "GET /extension/package" not in api_text
    assert "16 KiB for pairing" in api_text
    llm = (ROOT / "contract" / "llm.md").read_text(encoding="utf-8")
    assert "list_extract" not in llm and "`digest`" not in llm
    assert "system_prompt" in llm and "CALL_INSTRUCTIONS" in llm and "<untrusted-data" in llm
    ext = (ROOT / "contract" / "ext-protocol.md").read_text(encoding="utf-8")
    assert "A human click before each round" not in ext
    assert "16 KiB for pairing" in ext and "for 2 hours" in ext
