"""Contract of the browser routes: folder favorites, browser preferences and the extension's
library routes.

- every route is declared (module, owner, schema, example) and its skeleton answers the example;
- the extension routes are Bearer-only, live in ``plugin/ext/library.py`` and their write bodies
  accept only the fields the browser may change;
- no extension route reaches the unsubscribe queue or the cleanup;
- every new field is additive: it has a default, and the optional ones stay optional in the
  generated schema (an older extension or plugin keeps working);
- ``contract/ext-protocol.md`` lists every route and states the server's guarantees.
"""

from __future__ import annotations

import dataclasses
import importlib
import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

import pytest

from tube_pkg.core import types as T

ROOT = Path(__file__).resolve().parents[1]


def _load_gen() -> Any:
    name = "_gen_types_browser_routes"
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

DESKTOP_ROUTES = {
    ("GET", "/prefs/browser"): ("plugin/api/prefs.py", "getBrowserPrefs"),
    ("PATCH", "/prefs/browser"): ("plugin/api/prefs.py", "patchBrowserPrefs"),
}

EXT_LIBRARY = "plugin/ext/library.py"
EXT_ROUTES = {
    ("GET", "/ext/library"): "get_library",
    ("GET", "/ext/channels/{id}"): "get_channel",
    ("PATCH", "/ext/channels/{id}"): "patch_channel",
    ("POST", "/ext/channels/follow"): "follow_channel",
    ("POST", "/ext/folders"): "create_folder",
    ("PATCH", "/ext/folders/{id}"): "patch_folder",
    ("POST", "/ext/folders/reorder"): "reorder_folders",
    ("POST", "/ext/changes/{id}/undo"): "undo_change",
    ("GET", "/ext/prefs"): "get_prefs",
    ("PATCH", "/ext/prefs"): "patch_prefs",
    ("GET", "/ext/playlists"): "get_playlists",
    ("POST", "/ext/playlists/{id}/items"): "add_playlist_items",
}

# body field → allowed for the browser (nothing else)
EXT_WRITE_FIELDS = {
    ("PATCH", "/ext/channels/{id}"): {"folder_id", "favorite"},
    ("PATCH", "/ext/folders/{id}"): {"favorite"},
    ("PATCH", "/ext/prefs"): {
        "bar_position",
        "only_favorites",
        "home_enabled",
        "home_replaces_youtube",
    },
}


def _resolved(schema: Any, doc: str = "contract/api.yaml") -> Any:
    return GEN.deref(CONTRACT, schema, doc)


def _props(schema: Any) -> set[str]:
    return GEN.collect_properties(_resolved(schema))


# --------------------------------------------------------------------------- declared


@pytest.mark.parametrize("key", sorted(DESKTOP_ROUTES), ids=lambda k: " ".join(k))
def test_desktop_prefs_routes_are_declared(key: tuple[str, str]) -> None:
    op = OPS.get(key)
    assert op is not None, key
    module, operation_id = DESKTOP_ROUTES[key]
    assert op.transport == "rest"
    assert op.module == module and op.operation_id == operation_id
    assert CONTRACT.owners["modules"].get(module) == op.unit
    assert op.example_data is not None
    GEN.validate_instance(op.data_schema, op.example_data, ROOT)


@pytest.mark.parametrize("key", sorted(EXT_ROUTES), ids=lambda k: " ".join(k))
def test_ext_library_routes_are_declared(key: tuple[str, str]) -> None:
    op = OPS.get(key)
    assert op is not None, key
    assert op.transport == "ext"
    assert op.module == EXT_LIBRARY
    assert op.raw.get("x-handler") == EXT_ROUTES[key]
    assert op.raw.get("security") == [{"deviceToken": []}]
    assert CONTRACT.owners["modules"].get(EXT_LIBRARY) == op.unit
    assert op.example_data is not None, "a success example (the skeleton answers it)"
    GEN.validate_instance(op.data_schema, op.example_data, ROOT)
    if op.body_schema is not None:
        assert op.example_body is not None
        GEN.validate_instance(op.body_schema, op.example_body, ROOT)
    else:
        assert key == ("POST", "/ext/changes/{id}/undo") or op.method == "GET", key
    handlers = CONTRACT.root / "contract" / "ext-protocol.md"
    assert f"    {EXT_ROUTES[key]}: Handler" in handlers.read_text(encoding="utf-8")


@pytest.mark.parametrize("key", sorted(EXT_WRITE_FIELDS), ids=lambda k: " ".join(k))
def test_ext_write_bodies_accept_only_the_browser_fields(key: tuple[str, str]) -> None:
    body = _resolved(OPS[key].body_schema)
    assert body.get("additionalProperties") is False
    assert set(body["properties"]) == EXT_WRITE_FIELDS[key]
    assert body.get("minProperties") == 1


# new body schemas of the browser routes are closed in the contract itself; the reused ones
# (``IdList``, ``PlaylistVideos``) are closed by the protocol rule "Closed bodies" (server: 422)
CLOSED_BODIES = {
    ("PATCH", "/ext/channels/{id}"),
    ("POST", "/ext/channels/follow"),
    ("POST", "/ext/folders"),
    ("PATCH", "/ext/folders/{id}"),
    ("PATCH", "/ext/prefs"),
}


@pytest.mark.parametrize("key", sorted(CLOSED_BODIES), ids=lambda k: " ".join(k))
def test_new_ext_bodies_do_not_accept_extra_fields(key: tuple[str, str]) -> None:
    op = OPS[key]
    assert _resolved(op.body_schema).get("additionalProperties") is False, key
    with pytest.raises(Exception):  # noqa: B017 — any validation error
        GEN.validate_instance(
            op.body_schema, {**op.example_body, "status": "approved"}, ROOT, strict=False
        )


def test_ext_writes_return_a_change_id() -> None:
    for key in (
        ("PATCH", "/ext/channels/{id}"),
        ("POST", "/ext/channels/follow"),
        ("POST", "/ext/folders"),
        ("PATCH", "/ext/folders/{id}"),
        ("POST", "/ext/folders/reorder"),
    ):
        assert "change_id" in _props(OPS[key].data_schema), key


def test_folder_patch_accepts_favorite() -> None:
    op = OPS[("PATCH", "/folders/{id}")]
    assert _resolved(op.body_schema)["properties"]["favorite"] == {"type": "boolean"}
    GEN.validate_instance(op.body_schema, {"favorite": True}, ROOT)


def test_get_folders_returns_favorite() -> None:
    op = OPS[("GET", "/folders")]
    for item in op.example_data["items"]:
        assert isinstance(item["favorite"], bool)


# --------------------------------------------------------------------------- invariants


def test_no_ext_route_reaches_queue_or_cleanup() -> None:
    for op in OPS.values():
        if op.transport != "ext":
            continue
        text = json.dumps(op.raw).lower()
        if op.path.startswith("/ext/queue"):
            continue  # the existing executor routes (a human releases each round)
        for word in ("approve", "cleanup", "unsub_queue", "resubscribe"):
            assert word not in op.path.lower(), (op.key, word)
        assert "cleanup" not in (op.raw.get("x-deps") or []), op.key
        if op.module == EXT_LIBRARY:
            assert "approved_via" not in text, op.key


def test_library_handlers_never_get_the_cleanup_service() -> None:
    for key in EXT_ROUTES:
        deps = set(OPS[key].raw.get("x-deps") or [])
        assert not deps & {"cleanup", "organizer", "themes", "llm", "jobs"}, key


# --------------------------------------------------------------------------- domain types


def test_browser_prefs_defaults() -> None:
    prefs = T.BrowserPrefs()
    assert T.to_jsonable(prefs) == {
        "bar_position": "left",
        "only_favorites": False,
        "home_enabled": False,
        "home_replaces_youtube": False,
        "updated_at": None,
    }
    assert [p.value for p in T.BarPosition] == ["left", "right", "off"]
    assert T.META_BROWSER_PREFS == "browser_prefs"


def test_new_fields_are_additive_and_optional() -> None:
    defs = CONTRACT.domain["$defs"]
    for type_name, fields in (
        ("Folder", ("favorite",)),
        ("FolderCount", ("favorite", "sort")),
        ("ExtState", ("prefs",)),
    ):
        props = defs[type_name]["properties"]
        for name in fields:
            assert name in props, (type_name, name)
            assert name not in defs[type_name]["required"], (type_name, name)
    assert T.Folder("f", "F").favorite is False
    count = T.FolderCount("f", "F", 0)
    assert (count.favorite, count.sort) == (False, 0)
    state = T.ExtState(0, (), (), 0, 0, True, False, False, False, False)
    assert state.prefs == T.BrowserPrefs()
    assert T.to_jsonable(state)["prefs"]["bar_position"] == "left"


def test_ext_state_example_carries_prefs_and_folder_order() -> None:
    op = OPS[("GET", "/ext/state")]
    data = op.example_data
    assert data["prefs"]["bar_position"] in ("left", "right", "off")
    for folder in data["folders"]:
        assert isinstance(folder["favorite"], bool) and isinstance(folder["sort"], int)


def test_an_old_ext_state_still_validates() -> None:
    """A 0.2 extension reading a 0.1 plugin: no ``prefs``, folders without favorite/sort."""
    op = OPS[("GET", "/ext/state")]
    old = dict(op.example_data)
    old.pop("prefs")
    old["folders"] = [
        {k: v for k, v in f.items() if k not in ("favorite", "sort")} for f in old["folders"]
    ]
    GEN.validate_instance(op.data_schema, old, ROOT)


# --------------------------------------------------------------------------- skeletons


def test_prefs_service_skeleton_returns_defaults(tmp_path: Path) -> None:
    prefs = importlib.import_module("tube_pkg.core.prefs")
    from tube_pkg.core import db as core_db

    db = core_db.build(path=str(tmp_path / "prefs.db"))
    try:
        service = prefs.build(db=db)
        assert isinstance(service, T.BrowserPrefsService)
        assert service.get() == T.BrowserPrefs()
    finally:
        db.close()


def test_ext_handlers_cover_the_new_routes() -> None:
    mount = importlib.import_module("tube_pkg.ext._mount")
    fields = {f.name for f in dataclasses.fields(mount.ExtHandlers)}
    assert set(EXT_ROUTES.values()) <= fields
    routes = {(r.method, r.path): (r.handler, r.auth) for r in mount.ROUTES}
    for key, handler in EXT_ROUTES.items():
        assert routes.get(key) == (handler, True), key


# --------------------------------------------------------------------------- prose


def test_ext_protocol_lists_routes_and_guarantees() -> None:
    text = " ".join((ROOT / "contract" / "ext-protocol.md").read_text(encoding="utf-8").split())
    for method, path in EXT_ROUTES:
        assert f"`{method} {path}" in text, (method, path)
    for needle in (
        "actor=extension",
        "only undoes a change made by the extension",
        "never creates, approves or changes an item of the unsubscribe queue",
        "does not delete or rename a folder and does not delete a channel",
        "content scripts only send messages to the background",
        "unknown field, a wrong type or a value out of range → `422 invalid`",
    ):
        assert needle in text, needle
