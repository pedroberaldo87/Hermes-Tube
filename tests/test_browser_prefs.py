"""Browser preferences: ``core/prefs.py`` over ``meta.browser_prefs`` and its three surfaces.

- reading is tolerant: missing, unreadable, unknown keys or a bad value → that field's default;
- writing is partial, validated (nothing written on any error) and stamped with the server clock;
- ``GET/PATCH /prefs/browser`` (Desktop), ``GET/PATCH /ext/prefs`` and ``GET /ext/state`` read
  and write the same record.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from _browser_env import BrowserEnv, make_env

from tube_pkg.core import prefs as P
from tube_pkg.core import types as T

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = {
    "bar_position": "left",
    "only_favorites": False,
    "home_enabled": False,
    "home_replaces_youtube": False,
    "updated_at": None,
}


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


def _svc(env: BrowserEnv) -> Any:
    return P.build(db=env.db, clock=env.clock)


def _store(env: BrowserEnv, raw: str | None) -> None:
    env.db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (T.META_BROWSER_PREFS, raw),
    )


def _stored(env: BrowserEnv) -> Any:
    row = env.db.query_one("SELECT value FROM meta WHERE key = ?", (T.META_BROWSER_PREFS,))
    return None if row is None else row["value"]


# --------------------------------------------------------------------------- reading


def test_missing_record_gives_the_defaults(env: BrowserEnv) -> None:
    assert T.to_jsonable(_svc(env).get()) == DEFAULTS


@pytest.mark.parametrize(
    "raw", [None, "", "{not json", "[1, 2]", '"left"', "42", "null", json.dumps({"x": 1})]
)
def test_unreadable_record_gives_the_defaults(env: BrowserEnv, raw: Any) -> None:
    _store(env, raw)
    assert T.to_jsonable(_svc(env).get()) == DEFAULTS


def test_each_bad_field_falls_back_alone(env: BrowserEnv) -> None:
    _store(
        env,
        json.dumps(
            {
                "bar_position": "top",
                "only_favorites": True,
                "home_enabled": "yes",
                "home_replaces_youtube": 1,
                "updated_at": "soon",
                "from_the_future": {"a": 1},
            }
        ),
    )
    assert T.to_jsonable(_svc(env).get()) == {**DEFAULTS, "only_favorites": True}


def test_a_good_record_is_read_back(env: BrowserEnv) -> None:
    stored = {
        "bar_position": "off",
        "only_favorites": True,
        "home_enabled": False,
        "home_replaces_youtube": False,
        "updated_at": 1762700100,
    }
    _store(env, json.dumps(stored))
    assert T.to_jsonable(_svc(env).get()) == stored


# B-12: the home on youtube.com is not part of this version. Its two keys stay in the shape (an
# extension already sends them) but are reserved: accepted, never stored, always read as false.


def test_reserved_keys_read_as_false_from_an_old_record(env: BrowserEnv) -> None:
    _store(env, json.dumps({"home_enabled": True, "home_replaces_youtube": True}))
    assert T.to_jsonable(_svc(env).get()) == DEFAULTS


def test_reserved_keys_are_accepted_and_ignored(env: BrowserEnv) -> None:
    svc = _svc(env)
    out = svc.update({"home_enabled": True, "only_favorites": True})
    assert out.home_enabled is False and out.only_favorites is True
    stored = _stored(env)
    assert "home_enabled" not in json.loads(stored) or json.loads(stored)["home_enabled"] is False
    env.clock.tick(5)
    again = svc.update({"home_enabled": True, "home_replaces_youtube": True})
    assert again == out, "a write of reserved keys only changes nothing, not even updated_at"
    assert _stored(env) == stored


def test_contract_marks_the_reserved_keys() -> None:
    import yaml

    api = yaml.safe_load((ROOT / "contract" / "api.yaml").read_text(encoding="utf-8"))
    props = api["components"]["schemas"]["BrowserPrefsPatch"]["properties"]
    for key in P.RESERVED_FIELDS:
        assert props[key]["description"].startswith("Reserved"), key
    assert set(P.RESERVED_FIELDS) == {"home_enabled", "home_replaces_youtube"}


# --------------------------------------------------------------------------- writing


def test_partial_write_keeps_the_other_fields_and_stamps_the_server_time(
    env: BrowserEnv,
) -> None:
    svc = _svc(env)
    first = svc.update({"only_favorites": True})
    assert first.only_favorites is True and first.updated_at == env.clock.now()
    env.clock.tick(5)
    second = svc.update({"bar_position": "right"})
    assert T.to_jsonable(second) == {
        **DEFAULTS,
        "bar_position": "right",
        "only_favorites": True,
        "updated_at": env.clock.now(),
    }
    assert T.to_jsonable(svc.get()) == T.to_jsonable(second)
    assert json.loads(_stored(env))["bar_position"] == "right"


def test_write_over_an_unreadable_record_starts_from_the_defaults(env: BrowserEnv) -> None:
    _store(env, "{broken")
    out = _svc(env).update({"only_favorites": True})
    assert T.to_jsonable(out) == {**DEFAULTS, "only_favorites": True, "updated_at": env.clock.now()}


def test_write_drops_unknown_stored_keys(env: BrowserEnv) -> None:
    _store(env, json.dumps({"bar_position": "right", "legacy": 1}))
    _svc(env).update({"only_favorites": True})
    assert "legacy" not in json.loads(_stored(env))


@pytest.mark.parametrize(
    ("patch", "field"),
    [
        ({"bar_position": "top"}, "bar_position"),
        ({"bar_position": 1}, "bar_position"),
        ({"bar_position": None}, "bar_position"),
        ({"only_favorites": 1}, "only_favorites"),
        ({"home_enabled": "true"}, "home_enabled"),
        ({"home_replaces_youtube": None}, "home_replaces_youtube"),
        ({"updated_at": 1}, "updated_at"),
        ({"only_favorites": True, "colour": "red"}, "colour"),
    ],
)
def test_invalid_write_changes_nothing(env: BrowserEnv, patch: dict, field: str) -> None:
    svc = _svc(env)
    svc.update({"bar_position": "right"})
    before = _stored(env)
    with pytest.raises(T.ValidationError) as info:
        svc.update(patch)
    assert info.value.details.get("field") == field
    assert _stored(env) == before


@pytest.mark.parametrize("patch", [{}, None, [], "left"])
def test_empty_or_non_object_write_is_invalid(env: BrowserEnv, patch: Any) -> None:
    with pytest.raises(T.ValidationError):
        _svc(env).update(patch)
    assert _stored(env) is None


def test_prefs_are_not_history(env: BrowserEnv) -> None:
    _svc(env).update({"bar_position": "off"})
    assert env.changelog.list(limit=5) == []


# --------------------------------------------------------------------------- surfaces


def test_desktop_routes_read_and_write_the_record(env: BrowserEnv, wire: Any) -> None:
    from tube_pkg.api import prefs as api_prefs

    wire.set_many(db=env.db, clock=env.clock)
    assert T.to_jsonable(api_prefs.get_browser_prefs(None, {})) == {"ok": True, "data": DEFAULTS}
    out = T.to_jsonable(api_prefs.patch_browser_prefs({"only_favorites": True}, {}))
    assert out["ok"] is True and out["data"]["only_favorites"] is True
    assert out["data"]["updated_at"] == env.clock.now()
    bad = T.to_jsonable(api_prefs.patch_browser_prefs({"bar_position": "top"}, {}))
    assert bad["ok"] is False and bad["error"]["code"] == "invalid"
    empty = T.to_jsonable(api_prefs.patch_browser_prefs({}, {}))
    assert empty["ok"] is False and empty["error"]["code"] == "invalid"
    assert json.loads(_stored(env))["only_favorites"] is True


def test_desktop_and_extension_share_the_record(env: BrowserEnv, wire: Any) -> None:
    from tube_pkg.api import prefs as api_prefs

    wire.set_many(db=env.db, clock=env.clock)
    api_prefs.patch_browser_prefs({"bar_position": "right"}, {})
    seen = env.call("get_prefs")
    assert seen["ok"] is True and seen["data"]["bar_position"] == "right"
    env.clock.tick()
    env.call("patch_prefs", {"only_favorites": True})
    back = T.to_jsonable(api_prefs.get_browser_prefs(None, {}))["data"]
    assert back["bar_position"] == "right" and back["only_favorites"] is True
    assert back["updated_at"] == env.clock.now()


def test_ext_patch_prefs_refuses_bad_bodies(env: BrowserEnv) -> None:
    for body in ({}, {"bar_position": "middle"}, {"only_favorites": "yes"}, {"x": True}):
        out = env.call("patch_prefs", body)
        assert out["ok"] is False and out["error"]["code"] == "invalid", body
    assert _stored(env) is None


class _Sync:
    """``SyncIngest`` that answers a state built the way an older core does (no ⭐/sort/prefs)."""

    def __init__(self, folders: tuple[T.FolderCount, ...]) -> None:
        self.folders = folders

    def ext_state(self, device_id: str | None = None) -> T.ExtState:
        return T.ExtState(
            new_total=0,
            tabs=(),
            folders=self.folders,
            search_pending=0,
            queue_pending=0,
            home_on_youtube=False,
            extras_honest_thumbnails=False,
            extras_hn_lens=False,
            extras_hn_channels=False,
            extras_import_lists=False,
            device_id=device_id,
        )


def test_ext_state_carries_the_prefs_and_the_folder_order(env: BrowserEnv) -> None:
    from tube_pkg.ext import state as ext_state

    tech = env.taxonomy.create_folder("Tech")
    music = env.taxonomy.create_folder("Music")
    env.taxonomy.update_folder(music.id, favorite=True)
    env.taxonomy.reorder_folders([music.id, tech.id])
    _svc(env).update({"bar_position": "right", "only_favorites": True})
    sync = _Sync(tuple(T.FolderCount(folder_id=f.id, name=f.name, count=0) for f in (tech, music)))
    out = T.to_jsonable(
        ext_state.get_state(env.device, None, {}, sync=sync, taxonomy=env.taxonomy, db=env.db)
    )
    assert out["ok"] is True
    assert out["data"]["prefs"]["bar_position"] == "right"
    assert out["data"]["prefs"]["only_favorites"] is True
    got = {f["name"]: (f["favorite"], f["sort"]) for f in out["data"]["folders"]}
    assert got == {"Music": (True, 0), "Tech": (False, 1)}


def test_ext_state_survives_unreadable_prefs(env: BrowserEnv) -> None:
    from tube_pkg.ext import state as ext_state

    _store(env, "{broken")
    out = T.to_jsonable(
        ext_state.get_state(env.device, None, {}, sync=_Sync(()), taxonomy=env.taxonomy, db=env.db)
    )
    assert out["ok"] is True and out["data"]["prefs"] == DEFAULTS
