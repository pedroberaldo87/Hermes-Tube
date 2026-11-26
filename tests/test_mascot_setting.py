"""``mascot_favorites``: a plugin option (Settings form) that turns off the mascot's note about new
videos from ⭐ channels.

- on by default, flat key in ``SETTINGS_DEFAULTS`` / ``SettingsSnapshot`` and in the form
  (``config_schema``), with an English label and description;
- ``GET /status`` passes it on as ``mascot_favorites`` (additive, optional in the contract: an
  older backend does not send it and the screen then keeps the mascot on);
- the generated TypeScript type carries it.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any

import pytest
import yaml
from fakes import build_fake_world

from tube_pkg import wiring
from tube_pkg.api import _common
from tube_pkg.api import status as api_status
from tube_pkg.core import types as T

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = yaml.safe_load((ROOT / "plugin" / "plugin.yaml").read_text(encoding="utf-8"))


def _load_gen_types() -> Any:
    name = "_gen_types_mascot"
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


def test_option_is_on_by_default() -> None:
    assert T.SETTINGS_DEFAULTS["mascot_favorites"] is True
    assert T.SettingsSnapshot().mascot_favorites is True


def test_option_is_in_the_settings_form() -> None:
    spec = MANIFEST["config_schema"]["mascot_favorites"]
    assert spec["type"] == "bool" and spec["default"] is True
    assert spec["label"] and spec["description"]
    assert spec["label"].isascii() and spec["description"].isascii()  # English text
    assert "mascot" in (spec["label"] + spec["description"]).lower()


def test_settings_adapter_reads_and_validates_it() -> None:
    from tube_pkg.adapters.settings import build

    settings = build(home=None)
    assert settings.get("mascot_favorites") is True
    settings.set("mascot_favorites", False)
    assert settings.get("mascot_favorites") is False
    assert settings.snapshot().mascot_favorites is False
    with pytest.raises(T.ValidationError):
        settings.set("mascot_favorites", "sometimes")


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


def test_status_passes_the_option_on(status_world: Any) -> None:
    assert _status()["mascot_favorites"] is True
    status_world.settings.set("mascot_favorites", False)
    api_status.reset()
    assert _status()["mascot_favorites"] is False


def test_status_contract_declares_it_as_optional() -> None:
    op = GEN.get_operation(CONTRACT, "getStatus")
    schema = GEN.deref(CONTRACT, op.data_schema, op.doc)
    props: dict[str, Any] = dict(schema.get("properties", {}))
    required: set[str] = set(schema.get("required", []))
    for part in schema.get("allOf", []):
        part = GEN.deref(CONTRACT, part, op.doc)
        props.update(part.get("properties", {}))
        required |= set(part.get("required", []))
    assert props["mascot_favorites"]["type"] == "boolean"
    assert "mascot_favorites" not in required
    assert "mascot_favorites" in api_status.OPTIONAL_FIELDS


def test_generated_types_carry_it() -> None:
    text = (ROOT / "shared" / "api-types.ts").read_text(encoding="utf-8")
    assert "mascot_favorites?: boolean" in text
