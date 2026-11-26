"""The contract says what the browser routes really do.

- the reorder body is closed and capped like the server (``additionalProperties: false``,
  ``maxItems: MAX_REORDER_IDS``);
- the undo route names every refusal reason the server gives (``other_actor``, ``not_undoable``,
  ``already_undone``);
- ``extPatchChannel`` names only the service call it makes (``ChannelService.update``);
- adding to a playlist reads the videos through the video service (``video_store`` in
  ``x-deps``), with no SQL of its own in the handler;
- ``GET /ext/state`` declares the optional ``v`` query parameter and ``favorites_new_total``;
  ``GET /devices`` declares ``ext_version``; ``GET /extension/setup`` keeps ``bundled_version``.
"""

from __future__ import annotations

import importlib.util
import inspect
import sys
from pathlib import Path
from typing import Any

from tube_pkg import wiring
from tube_pkg.ext import library as LIB

ROOT = Path(__file__).resolve().parents[1]


def _load_gen() -> Any:
    name = "_gen_types_contract_matches_code"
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


def _resolved(schema: Any) -> Any:
    return GEN.deref(CONTRACT, schema, "contract/api.yaml")


def test_reorder_body_is_closed_and_capped() -> None:
    op = OPS[("POST", "/ext/folders/reorder")]
    body = _resolved(op.body_schema)
    assert body.get("additionalProperties") is False
    ids = _resolved(body["properties"]["ids"])
    assert ids.get("maxItems") == LIB.MAX_REORDER_IDS
    assert ids.get("minItems") == 1
    GEN.validate_instance(op.body_schema, {"ids": ["f_a"]}, ROOT)
    for bad in ({"ids": ["f_a"], "parent_id": None}, {"ids": ["f"] * (LIB.MAX_REORDER_IDS + 1)}):
        try:
            GEN.validate_instance(op.body_schema, bad, ROOT, strict=False)
        except Exception:  # noqa: BLE001 — any validation error
            continue
        raise AssertionError(f"accepted: {str(bad)[:60]}")


def test_desktop_routes_keep_their_own_id_list() -> None:
    """Only the browser's reorder changed: the Desktop routes keep ``IdList``."""
    reorder = OPS[("POST", "/ext/folders/reorder")].raw["requestBody"]
    assert "ExtIdList" in str(reorder)
    others = [
        op.key
        for op in OPS.values()
        if op.transport == "rest" and "ExtIdList" in str(op.raw.get("requestBody"))
    ]
    assert others == []


def test_undo_names_every_refusal_reason() -> None:
    text = OPS[("POST", "/ext/changes/{id}/undo")].raw["description"]
    for reason in ("other_actor", "not_undoable", "already_undone"):
        assert reason in text, reason


def test_patch_channel_names_only_update() -> None:
    text = OPS[("PATCH", "/ext/channels/{id}")].raw["description"]
    assert "ChannelService.update" in text
    assert "ChannelService.move" not in text and "move /" not in text


def test_add_playlist_items_reads_videos_through_the_service() -> None:
    op = OPS[("POST", "/ext/playlists/{id}/items")]
    assert "video_store" in op.raw["x-deps"]
    spec = next(s for s in wiring.EXT_HANDLERS if s.handler == "add_playlist_items")
    assert "video_store" in spec.deps
    source = inspect.getsource(LIB)
    assert "FROM videos" not in source and "_known_videos(db" not in source


def test_follow_says_when_no_undo_is_offered() -> None:
    text = OPS[("POST", "/ext/channels/follow")].raw["description"]
    assert "the browser cannot undo it" in text


def test_ext_state_declares_the_version_and_the_favorites_total() -> None:
    op = OPS[("GET", "/ext/state")]
    params = {p["name"]: p for p in op.raw.get("parameters") or []}
    assert params["v"]["in"] == "query" and params["v"].get("required") is False
    props = GEN.collect_properties(_resolved(op.data_schema))
    assert "favorites_new_total" in props
    assert isinstance(op.example_data["favorites_new_total"], int)


def test_devices_declare_the_extension_version() -> None:
    op = OPS[("GET", "/devices")]
    for item in op.example_data["items"]:
        assert "ext_version" in item
    domain = CONTRACT.domain["$defs"]["Device"]
    assert "ext_version" in domain["properties"]
    assert "ext_version" not in domain["required"]  # additive


def test_extension_setup_keeps_the_shipped_version() -> None:
    op = OPS[("GET", "/extension/setup")]
    assert "bundled_version" in _resolved(op.data_schema)["required"]


def test_ext_protocol_states_the_new_rules() -> None:
    text = " ".join((ROOT / "contract" / "ext-protocol.md").read_text(encoding="utf-8").split())
    for needle in (
        "favorites_new_total",
        "`GET /ext/state?v=",
        "`ext_version`",
        "reason: not_undoable",
        "another paired browser",
        "video_store",
        f"at most {LIB.MAX_FOLDER_DEPTH} levels",
    ):
        assert needle in text, needle
