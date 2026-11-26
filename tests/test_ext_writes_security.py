"""Security rules of the browser's write routes (ext-protocol.md §6, "Browser library and actions").

Each rule here fails without the matching server code:

- every write records ``actor=extension`` and the device id in the history payload;
- ``POST /ext/changes/{id}/undo`` undoes only what the browser did;
- no browser route touches the unsubscribe queue or the cleanup, sets a relation to ``ex`` or
  ``subscribed``, deletes or renames a folder, or deletes a channel — proven over the database for
  **every** route of ``plugin/ext/library.py``, and any future ``ext`` module must be listed here;
- no token → 401, a pinned origin with another ``Origin`` → 403 (real server);
- a body with an extra field or a wrong type → 422 and nothing written;
- a busy database is a clean ``409 busy`` (never 500) and leaves nothing half done;
- limits are the Desktop's.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from _browser_env import (
    EXT_ORIGIN,
    OTHER_ORIGIN,
    UC_A,
    UC_B,
    UC_EX,
    UC_NEW,
    BrowserEnv,
    LockableDb,
    library_handlers,
    make_env,
    serve,
)

from tube_pkg import wiring
from tube_pkg.core import db as core_db
from tube_pkg.core import playlists as PL
from tube_pkg.core import types as T
from tube_pkg.ext import _mount
from tube_pkg.ext import library as LIB

VIDEO = "dQw4w9WgXcQ"
UC_Q = "UCqqqqqqqqqqqqqqqqqqqqqq"
"""A subscribed channel with an approved unsubscribe waiting in the queue."""
UC_SYNC = "UCsysysysysysysysysysysy"
"""A channel a complete sync marked ``ex`` (history entry with ``actor=extension``)."""

LEGACY_EXT_MODULES = {
    "tube_pkg.ext.pair",
    "tube_pkg.ext.state",
    "tube_pkg.ext.sync",
    "tube_pkg.ext.feed",
    "tube_pkg.ext.queue",
    "tube_pkg.ext.search",
}
"""Extension modules from before the browser library, each with its own tests and rules (the
queue routes are the only ones allowed near the queue). A new ``ext`` module is not here: it must
join the walk below."""

READ_ONLY_EXT_MODULES = {"tube_pkg.ext.package"}
"""Extension modules that write nothing (``GET /ext/package``: the files of the shipped extension;
its own tests in test_ext_invite.py)."""


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


@pytest.fixture
def ids(env: BrowserEnv) -> dict[str, str]:
    out = env.seed()
    env.channel(UC_Q, "Queued")
    env.channel(UC_SYNC, "Synced away")
    env.channels.set_relation(UC_SYNC, T.Relation.ex, actor=T.Actor.extension, reason="sync")
    now = env.clock.now()
    env.db.execute(
        "INSERT INTO unsub_queue (id, channel_id, action, approved_at, approved_via, status,"
        " created_at, updated_at) VALUES ('q1', ?, 'unsubscribe', ?, 'desktop_rpc', 'approved',"
        " ?, ?)",
        (UC_Q, now, now, now),
    )
    env.db.execute(
        "INSERT INTO cleanup_candidates (id, scan_id, channel_id, group_key, created_at)"
        " VALUES ('c1', 's1', ?, 'stale', ?)",
        (UC_B, now),
    )
    env.db.execute(
        "INSERT INTO videos (id, channel_id, title, origin, first_seen_at)"
        " VALUES (?, ?, 'A video', 'rss', 1)",
        (VIDEO, UC_A),
    )
    out["playlist"] = PL.build(db=env.db, clock=env.clock).create("Later").id
    env.youtube.add(UC_NEW, "Newcomer", "@newcomer")  # known to YouTube, not to the library
    return out


def _changes(env: BrowserEnv) -> list[dict[str, Any]]:
    return env.db.query("SELECT * FROM changes ORDER BY id")


def _group(env: BrowserEnv, change_id: int) -> list[T.ChangeRecord]:
    rec = env.changelog.get(change_id)
    assert rec is not None
    if rec.group_id is None:
        return [rec]
    return [r for r in env.changelog.list(limit=100) if r.group_id == rec.group_id]


# --------------------------------------------------------------------------- history


def _writes(ids: dict[str, str]) -> list[tuple[str, dict[str, Any], dict[str, str]]]:
    return [
        ("patch_channel", {"folder_id": ids["music"], "favorite": False}, {"id": UC_A}),
        ("follow_channel", {"url_or_handle": "@newcomer", "folder_id": ids["tech"]}, {}),
        ("create_folder", {"name": "New", "parent_id": ids["tech"], "channel_id": UC_B}, {}),
        ("patch_folder", {"favorite": True}, {"id": ids["music"]}),
        ("reorder_folders", {"ids": [ids["music"], ids["tech"]]}, {}),
    ]


@pytest.mark.parametrize("index", range(5))
def test_every_write_records_the_extension_and_the_device(
    env: BrowserEnv, ids: dict[str, str], index: int
) -> None:
    name, body, query = _writes(ids)[index]
    before = len(_changes(env))
    out = env.call(name, body, query)
    assert out["ok"] is True, out
    change_id = out["data"]["change_id"]
    assert change_id is not None
    new = _changes(env)[before:]
    assert new, name
    group = _group(env, change_id)
    assert {r.id for r in group} == {row["id"] for row in new}
    for rec in group:
        assert rec.actor is T.Actor.extension, (name, rec)
        assert rec.payload.get("device_id") == env.device.id, (name, rec.payload)


def test_the_device_id_does_not_leak_into_desktop_changes(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.call("patch_folder", {"favorite": True}, {"id": ids["music"]})
    env.taxonomy.update_folder(ids["tech"], favorite=False)
    latest = env.changelog.list(limit=1)[0]
    assert latest.actor is T.Actor.user and "device_id" not in latest.payload


# --------------------------------------------------------------------------- undo


def test_undo_refuses_a_desktop_change_and_changes_nothing(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.taxonomy.update_folder(ids["music"], favorite=True)  # the Desktop (actor=user)
    desktop = env.changelog.list(limit=1)[0]
    out = env.call("undo_change", query={"id": str(desktop.id)})
    assert out["ok"] is False
    assert out["error"]["code"] == "undo_refused"
    assert out["error"]["reason"] == "other_actor"
    assert env.taxonomy.get_folder(ids["music"]).favorite is True
    assert env.changelog.get(desktop.id).undone_at is None


def test_undo_refuses_a_group_with_any_other_actor(env: BrowserEnv, ids: dict[str, str]) -> None:
    with env.changelog.group("mixed"):
        env.taxonomy.update_folder(ids["music"], favorite=True, actor=T.Actor.extension)
        env.taxonomy.update_folder(ids["tech"], favorite=False, actor=T.Actor.user)
    ext_entry = next(r for r in env.changelog.list(limit=2) if r.actor is T.Actor.extension)
    out = env.call("undo_change", query={"id": str(ext_entry.id)})
    assert out["error"]["code"] == "undo_refused" and out["error"]["reason"] == "other_actor"
    assert env.taxonomy.get_folder(ids["music"]).favorite is True
    assert env.taxonomy.get_folder(ids["tech"]).favorite is False


def test_undo_refuses_extension_history_the_browser_routes_never_write(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    """A complete sync marks absent channels ``ex`` with ``actor=extension``: undoing that from
    the browser would set the channel back to ``subscribed``."""
    synced = next(
        r for r in env.changelog.list(limit=20) if r.action is T.ChangeAction.channel_relation
    )
    out = env.call("undo_change", query={"id": str(synced.id)})
    assert out["ok"] is False and out["error"]["code"] == "undo_refused"
    assert env.channels.get(UC_SYNC).relation is T.Relation.ex


def test_undo_of_a_follow_never_sets_ex_again(env: BrowserEnv, ids: dict[str, str]) -> None:
    followed = env.call("follow_channel", {"url_or_handle": UC_EX})
    assert followed["data"]["channel"]["relation"] == "followed"
    assert followed["data"]["change_id"] is None  # no Undo offered for it
    entry = env.changelog.list(limit=1)[0]
    assert entry.action is T.ChangeAction.channel_add and entry.actor is T.Actor.extension
    out = env.call("undo_change", query={"id": str(entry.id)})
    assert out["ok"] is False and out["error"]["code"] == "undo_refused"
    assert env.channels.get(UC_EX).relation is T.Relation.followed


def test_undo_twice_and_unknown_ids(env: BrowserEnv, ids: dict[str, str]) -> None:
    starred = env.call("patch_folder", {"favorite": True}, {"id": ids["music"]})
    change = str(starred["data"]["change_id"])
    assert env.call("undo_change", query={"id": change})["ok"] is True
    again = env.call("undo_change", query={"id": change})
    assert again["error"]["code"] == "undo_refused"
    assert again["error"]["reason"] == "already_undone"
    assert env.call("undo_change", query={"id": "999999"})["error"]["code"] == "not_found"
    for bad in ("0", "-1", "abc", "1.5", ""):
        assert env.call("undo_change", query={"id": bad})["error"]["code"] == "invalid", bad


# --------------------------------------------------------------------------- the walk

Recipe = Callable[[BrowserEnv, dict[str, str]], list[tuple[dict[str, Any] | None, dict[str, str]]]]

HOSTILE_CHANNEL = [
    {"relation": "ex"},
    {"relation": "subscribed"},
    {"title": "Renamed"},
    {"muted": True},
    {"ai_note": "x"},
    {"tag_ids": []},
    {"folder_id": None, "relation": "followed"},
]
HOSTILE_FOLDER = [
    {"name": "Renamed"},
    {"parent_id": None},
    {"color": "#000"},
    {"delete": True},
    {"favorite": True, "name": "Renamed"},
]


def _every_change(env: BrowserEnv, _ids: dict[str, str]) -> list[tuple[None, dict[str, str]]]:
    rows = env.db.query("SELECT id FROM changes ORDER BY id DESC")
    return [(None, {"id": str(r["id"])}) for r in rows]


RECIPES: dict[str, Recipe] = {
    "get_library": lambda env, ids: [(None, {})],
    "get_channel": lambda env, ids: [(None, {"id": c}) for c in (UC_A, UC_Q, UC_NEW, "@alpha")],
    "patch_channel": lambda env, ids: [
        *[(b, {"id": c}) for c in (UC_A, UC_Q, UC_EX, UC_SYNC) for b in HOSTILE_CHANNEL],
        ({"folder_id": ids["music"]}, {"id": UC_Q}),
        ({"favorite": True}, {"id": UC_EX}),
        ({"folder_id": ids["tech"], "favorite": False}, {"id": UC_A}),
    ],
    "follow_channel": lambda env, ids: [
        ({"url_or_handle": UC_EX}, {}),
        ({"url_or_handle": UC_SYNC, "folder_id": ids["music"]}, {}),
        ({"url_or_handle": UC_Q}, {}),
        ({"url_or_handle": UC_A, "relation": "subscribed"}, {}),
        ({"url_or_handle": "@nobody"}, {}),
    ],
    "create_folder": lambda env, ids: [
        ({"name": "Inbox", "channel_id": UC_Q}, {}),
        ({"name": "Tech"}, {}),
        ({"name": "Kids", "parent_id": ids["ai"]}, {}),
        ({"name": "X", "color": "#fff"}, {}),
        ({"name": "Y", "id": ids["tech"]}, {}),
    ],
    "patch_folder": lambda env, ids: [
        *[(b, {"id": f}) for f in (ids["tech"], ids["ai"]) for b in HOSTILE_FOLDER],
        ({"favorite": True}, {"id": ids["ai"]}),
        ({"favorite": False}, {"id": ids["tech"]}),
    ],
    "reorder_folders": lambda env, ids: [
        ({"ids": [ids["music"], ids["tech"]]}, {}),
        ({"ids": [ids["tech"]], "parent_id": None}, {}),
        ({"ids": [ids["ai"], ids["music"]]}, {}),
    ],
    "undo_change": _every_change,
    "get_prefs": lambda env, ids: [(None, {})],
    "patch_prefs": lambda env, ids: [
        ({"bar_position": "right", "only_favorites": True}, {}),
        ({"queue": True}, {}),
    ],
    "get_playlists": lambda env, ids: [(None, {"video_id": VIDEO})],
    "add_playlist_items": lambda env, ids: [
        ({"video_ids": [VIDEO]}, {"id": ids["playlist"]}),
        ({"video_ids": [VIDEO], "approve": True}, {"id": ids["playlist"]}),
    ],
}


def test_every_ext_route_is_covered_by_the_walk() -> None:
    modules = {spec.module for spec in wiring.EXT_HANDLERS}
    assert modules - LEGACY_EXT_MODULES - READ_ONLY_EXT_MODULES == {LIB.__name__}, (
        "a new extension module must join the walk in this file"
    )
    assert set(RECIPES) == set(library_handlers())
    routes = {r.handler for r in _mount.ROUTES}
    assert set(library_handlers()) <= routes


def _walk(env: BrowserEnv, ids: dict[str, str]) -> tuple[Any, Any, dict[str, set[str]], set[str]]:
    """Every recipe of every library route; returns ``(before, after, answered codes, ids of
    the channels the walk asked to follow)``."""
    before = env.snapshot()
    answered: dict[str, set[str]] = {}
    followed: set[str] = set()
    for name in library_handlers():
        for body, query in RECIPES[name](env, ids):
            if name == "follow_channel" and isinstance(body, dict):
                followed.add(str(body.get("url_or_handle")))
            out = env.call(name, body, query)
            code = "ok" if out["ok"] else out["error"]["code"]
            assert code != "internal", (name, body, query, out)
            answered.setdefault(name, set()).add(code)
            env.clock.tick()
    return before, env.snapshot(), answered, followed


FOLLOWABLE = frozenset({"ex", "ignored"})
"""The only relations ``follow_channel`` may turn into ``followed``."""


def _assert_browser_invariants(before: Any, after: Any, followed: set[str]) -> None:
    """What no browser route may change, channel by channel. A channel keeps its relation and
    its ``unsubscribed_at``, except one the walk asked to follow while it was ``ex``/``ignored``:
    that one may become ``followed`` (and lose the date it left), nothing else."""
    assert after["queue"] == before["queue"]
    assert after["candidates"] == before["candidates"]
    assert after["tags"] == before["tags"]
    for cid, relation in before["relations"].items():
        assert cid in after["relations"], f"channel {cid} was deleted"
        now = after["relations"][cid]
        if cid in followed and relation in FOLLOWABLE and now == "followed":
            assert after["unsubscribed_at"][cid] is None, cid
        else:
            assert now == relation, (cid, relation, now)
            assert after["unsubscribed_at"][cid] == before["unsubscribed_at"][cid], cid
        assert after["channel_rows"][cid] == before["channel_rows"][cid], cid
    for fid, (name, _parent) in before["folders"].items():
        assert fid in after["folders"], f"folder {name} was deleted"
        assert after["folders"][fid][0] == name, f"folder {name} was renamed"


def test_the_invariant_check_catches_a_route_that_demotes_a_subscription(
    env: BrowserEnv, ids: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The check above must fail when a route quietly turns ``subscribed`` into ``followed``
    (something the relation graph does not even allow through the service)."""
    real_update = env.channels.update

    def demoting_update(channel_id: str, patch: Any, **kw: Any) -> Any:
        env.db.execute(
            "UPDATE channels SET relation = 'followed' WHERE id = ? AND relation = 'subscribed'",
            (channel_id,),
        )
        return real_update(channel_id, patch, **kw)

    monkeypatch.setattr(env.channels, "update", demoting_update)
    before, after, _answered, followed = _walk(env, ids)
    with pytest.raises(AssertionError):
        _assert_browser_invariants(before, after, followed)


def test_no_browser_route_reaches_the_queue_relations_or_destructive_edits(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    before, after, answered, followed = _walk(env, ids)
    _assert_browser_invariants(before, after, followed)
    # the walk did exercise the one allowed change (ex → followed) and kept subscriptions
    assert after["relations"][UC_EX] == "followed" and after["relations"][UC_Q] == "subscribed"
    for row in _changes(env):
        if row["actor"] == "extension" and row["action"] != "channel_relation":
            assert row["action"] in {
                "channel_add",
                "channel_update",
                "channel_move",
                "folder_create",
                "folder_update",
                "folder_reorder",
                "playlist_add",
                "video_state",
            }, row
    # the hostile bodies were refused, not silently accepted
    assert "invalid" in answered["patch_channel"]
    assert "invalid" in answered["patch_folder"]
    assert "undo_refused" in answered["undo_change"]


def test_library_handlers_never_receive_the_cleanup() -> None:
    for spec in wiring.EXT_HANDLERS:
        if spec.module == LIB.__name__:
            assert not {"cleanup", "searcher", "organizer", "themes"} & set(spec.deps), spec


# --------------------------------------------------------------------------- transport


def _route_path(route: _mount.Route, ids: dict[str, str]) -> str:
    sample = {
        "get_channel": UC_A,
        "patch_channel": UC_A,
        "patch_folder": ids["music"],
        "undo_change": "1",
        "add_playlist_items": ids["playlist"],
    }
    return route.path.replace("{id}", sample.get(route.handler, "x"))


def _library_routes() -> list[_mount.Route]:
    names = set(library_handlers())
    return [r for r in _mount.ROUTES if r.handler in names]


def test_real_server_requires_a_token_and_the_pinned_origin(
    env: BrowserEnv, ids: dict[str, str], tmp_path: Path
) -> None:
    with serve(env, tmp_path) as srv:
        for route in _library_routes():
            path = _route_path(route, ids)
            body = None if route.method == "GET" else {"favorite": True}
            status, out = srv.request(route.method, path, body, auth=False)
            assert status == 401 and out["error"]["code"] == "unauthorized", route
            status, out = srv.request(
                route.method, path, body, token=srv.pinned_token, origin=OTHER_ORIGIN
            )
            assert status == 403 and out["error"]["code"] == "origin_mismatch", route
        assert srv.calls == []
        status, out = srv.request("GET", "/ext/library", token=srv.pinned_token, origin=EXT_ORIGIN)
        assert status == 200 and out["ok"] is True
        status, out = srv.request("GET", "/ext/prefs", origin=None)  # service worker: no Origin
        assert status == 200 and out["ok"] is True


BAD_BODIES: list[tuple[str, str, Any]] = [
    ("PATCH", "/ext/channels/{UC_A}", {"favorite": "yes"}),
    ("PATCH", "/ext/channels/{UC_A}", {"folder_id": 7}),
    ("PATCH", "/ext/channels/{UC_A}", {"favorite": True, "muted": True}),
    ("PATCH", "/ext/channels/{UC_A}", {}),
    ("POST", "/ext/channels/follow", {"url_or_handle": 5}),
    ("POST", "/ext/channels/follow", {"url_or_handle": UC_NEW, "folder_id": "{music}", "x": 1}),
    ("POST", "/ext/channels/follow", {}),
    ("POST", "/ext/folders", {"name": "Ok", "channel_id": UC_B, "color": "#000"}),
    ("POST", "/ext/folders", {"name": ["Ok"]}),
    ("POST", "/ext/folders", {"name": "Ok", "parent_id": 3}),
    ("POST", "/ext/folders", {"name": "Ok", "channel_id": None}),
    ("PATCH", "/ext/folders/{music}", {"favorite": 1}),
    ("PATCH", "/ext/folders/{music}", {"favorite": True, "sort": 0}),
    ("PATCH", "/ext/folders/{music}", {}),
    ("POST", "/ext/folders/reorder", {"ids": "{music}"}),
    ("POST", "/ext/folders/reorder", {"ids": ["{music}", 2]}),
    ("POST", "/ext/folders/reorder", {"ids": ["{music}"], "extra": True}),
    ("POST", "/ext/folders/reorder", {"ids": []}),
    ("PATCH", "/ext/prefs", {"bar_position": "right", "only_favorites": "no"}),
    ("PATCH", "/ext/prefs", {"bar_position": "right", "theme": "dark"}),
    ("POST", "/ext/playlists/{playlist}/items", {"video_ids": VIDEO}),
    ("POST", "/ext/playlists/{playlist}/items", {"video_ids": [VIDEO], "position": 0}),
]


def _fill(text: str, ids: dict[str, str]) -> str:
    return text.replace("{UC_A}", UC_A).format(**ids) if "{" in text else text


def _fill_body(body: Any, ids: dict[str, str]) -> Any:
    if isinstance(body, dict):
        return {k: _fill_body(v, ids) for k, v in body.items()}
    if isinstance(body, list):
        return [_fill_body(v, ids) for v in body]
    if isinstance(body, str) and body.startswith("{") and body.endswith("}"):
        return ids[body[1:-1]]
    return body


def _state(env: BrowserEnv) -> Any:
    return (
        env.snapshot(),
        _changes(env),
        env.db.query("SELECT * FROM folders ORDER BY id"),
        env.db.query("SELECT * FROM channels ORDER BY id"),
        env.db.query("SELECT * FROM meta WHERE key = ?", (T.META_BROWSER_PREFS,)),
        env.db.query("SELECT * FROM playlist_items ORDER BY playlist_id, video_id"),
    )


def test_bad_bodies_are_422_with_no_partial_effect(
    env: BrowserEnv, ids: dict[str, str], tmp_path: Path
) -> None:
    before = _state(env)
    with serve(env, tmp_path) as srv:
        for method, path, body in BAD_BODIES:
            status, out = srv.request(method, _fill(path, ids), _fill_body(body, ids))
            assert status == 422, (method, path, body, status, out)
            assert out["error"]["code"] == "invalid", (method, path, body, out)
    assert _state(env) == before


# --------------------------------------------------------------------------- busy database


@pytest.fixture
def locked(tmp_path: Path):
    inner = core_db.build(path=str(tmp_path / "locked.db"))
    proxy = LockableDb(inner)
    e = make_env(tmp_path, db=proxy)
    yield e
    inner.close()


@pytest.mark.parametrize(
    ("name", "query"),
    [
        ("get_library", {}),
        ("get_channel", {"id": UC_A}),
        ("get_prefs", {}),
        ("get_playlists", {"video_id": VIDEO}),
    ],
)
def test_a_busy_database_is_never_a_500_on_reads(
    locked: BrowserEnv, name: str, query: dict[str, str]
) -> None:
    locked.seed()
    locked.db.fail = lambda sql: True
    out = locked.call(name, None, query)
    assert out["ok"] is False and out["error"]["code"] == "busy", out


def test_a_busy_database_leaves_a_write_undone_and_says_so(locked: BrowserEnv) -> None:
    ids = locked.seed()
    before = (_changes(locked), locked.db.query("SELECT * FROM folders ORDER BY id"))
    # the folder insert goes through; the channel move after it hits the lock
    locked.db.fail = lambda sql: sql.lstrip().upper().startswith("UPDATE CHANNELS")
    out = locked.call(
        "create_folder", {"name": "Web", "parent_id": ids["tech"], "channel_id": UC_A}
    )
    assert out["ok"] is False and out["error"]["code"] == "busy", out
    locked.db.fail = lambda sql: False
    assert (_changes(locked), locked.db.query("SELECT * FROM folders ORDER BY id")) == before
    assert locked.channels.get(UC_A).folder_id == ids["ai"]


def test_a_busy_database_is_409_through_the_server(locked: BrowserEnv, tmp_path: Path) -> None:
    ids = locked.seed()
    with serve(locked, tmp_path) as srv:
        locked.db.fail = lambda sql: True
        status, out = srv.request("GET", "/ext/library")
        assert status == 409 and out["error"]["code"] == "busy"
        status, out = srv.request("PATCH", f"/ext/folders/{ids['music']}", {"favorite": True})
        assert status == 409 and out["error"]["code"] == "busy"


def test_other_database_errors_are_not_reported_as_busy(locked: BrowserEnv) -> None:
    locked.seed()

    def broken(sql: str) -> bool:
        raise sqlite3.OperationalError("no such table: folders")

    locked.db.fail = broken
    out = locked.call("get_library")
    assert out["ok"] is False and out["error"]["code"] == "internal"


# --------------------------------------------------------------------------- limits


def test_limits_match_the_desktop(env: BrowserEnv, ids: dict[str, str]) -> None:
    assert env.call("create_folder", {"name": "x" * 201})["error"]["code"] == "invalid"
    many = [f"f_{i}" for i in range(LIB.MAX_REORDER_IDS + 1)]
    assert env.call("reorder_folders", {"ids": many})["error"]["code"] == "invalid"
    videos = [f"{i:011d}" for i in range(201)]
    out = env.call("add_playlist_items", {"video_ids": videos}, {"id": ids["playlist"]})
    assert out["error"]["code"] == "invalid"
    assert env.call("follow_channel", {"url_or_handle": "x" * 301})["error"]["code"] == "invalid"
