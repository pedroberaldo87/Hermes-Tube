"""The browser's library routes (``plugin/ext/library.py``), on the real services.

Reads: ``GET /ext/library``, ``GET /ext/channels/{id}``, ``GET /ext/playlists``.
Writes: move/star a channel, follow, create/star/reorder folders, undo, playlist items. Each write
answers ``change_id`` (one history group per request) and the Desktop's next read sees it.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from _browser_env import UC_A, UC_B, UC_EX, UC_NEW, BrowserEnv, make_env

from tube_pkg.core import playlists as PL
from tube_pkg.core import types as T

VIDEO = "dQw4w9WgXcQ"


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


@pytest.fixture
def ids(env: BrowserEnv) -> dict[str, str]:
    return env.seed()


def _ok(out: dict[str, Any]) -> Any:
    assert out["ok"] is True, out
    return out["data"]


def _err(out: dict[str, Any], code: str) -> dict[str, Any]:
    assert out["ok"] is False, out
    assert out["error"]["code"] == code, out
    return out["error"]


def _group(env: BrowserEnv, change_id: int) -> list[T.ChangeRecord]:
    rec = env.changelog.get(change_id)
    assert rec is not None
    if rec.group_id is None:
        return [rec]
    return [r for r in env.changelog.list(limit=50) if r.group_id == rec.group_id]


# --------------------------------------------------------------------------- reads


def test_library_lists_folders_in_tree_order_with_counts(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.feed.counts = T.NewCounts(
        total=7,
        by_folder={ids["tech"]: 4, ids["ai"]: 4, "": 3},
        by_channel={UC_A: 4, UC_B: 3, UC_EX: 0},
    )
    data = _ok(env.call("get_library"))
    assert [(f["name"], f["parent_id"]) for f in data["folders"]] == [
        ("Tech", None),
        ("AI", ids["tech"]),
        ("Music", None),
    ]
    tech = data["folders"][0]
    assert tech == {
        "folder_id": ids["tech"],
        "name": "Tech",
        "count": 4,
        "parent_id": None,
        "favorite": True,
        "sort": 0,
    }
    assert [c["id"] for c in data["channels"]] == [UC_A, UC_B]  # no ex channel
    assert data["new_by_channel"] == {UC_A: 4, UC_B: 3}
    assert data["unfiled_new"] == 3
    assert data["new_total"] == 7


def test_library_follows_the_sibling_order(env: BrowserEnv, ids: dict[str, str]) -> None:
    env.taxonomy.reorder_folders([ids["music"], ids["tech"]])
    data = _ok(env.call("get_library"))
    assert [f["name"] for f in data["folders"]] == ["Music", "Tech", "AI"]


def test_channel_view_known_by_id_and_by_handle(env: BrowserEnv, ids: dict[str, str]) -> None:
    env.feed.counts = T.NewCounts(by_channel={UC_A: 2})
    by_id = _ok(env.call("get_channel", query={"id": UC_A}))
    by_handle = _ok(env.call("get_channel", query={"id": "@Alpha"}))
    assert by_id == by_handle
    assert by_id["known"] is True
    assert by_id["channel"]["folder_id"] == ids["ai"]
    assert [f["name"] for f in by_id["folder_path"]] == ["Tech", "AI"]
    assert by_id["new_count"] == 2


def test_channel_view_unknown_is_not_an_error(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("get_channel", query={"id": UC_NEW}))
    assert data == {"known": False, "channel": None, "folder_path": [], "new_count": 0}
    ex = _ok(env.call("get_channel", query={"id": UC_EX}))
    assert ex["known"] is True and ex["channel"]["relation"] == "ex"


@pytest.mark.parametrize("bad", ["", "x", "not a channel", "@", "UC" + "x" * 200])
def test_channel_view_refuses_a_malformed_id(env: BrowserEnv, bad: str) -> None:
    _err(env.call("get_channel", query={"id": bad}), "invalid")


def test_playlists_view(env: BrowserEnv) -> None:
    svc = PL.build(db=env.db, clock=env.clock)
    physics = svc.create("Physics")
    svc.create("Music")
    svc.add(physics.id, [VIDEO])
    data = _ok(env.call("get_playlists", query={"video_id": VIDEO}))
    assert {p["name"] for p in data["items"]} == {"Physics", "Music"}
    assert data["member_of"] == [physics.id]
    assert _ok(env.call("get_playlists"))["member_of"] == []
    _err(env.call("get_playlists", query={"video_id": "nope"}), "invalid")


# --------------------------------------------------------------------------- channel writes


def test_move_and_star_a_channel_is_one_change(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(
        env.call("patch_channel", {"folder_id": ids["music"], "favorite": False}, {"id": UC_A})
    )
    assert data["channel"]["folder_id"] == ids["music"]
    assert data["channel"]["favorite"] is False
    group = _group(env, data["change_id"])
    assert {r.actor for r in group} == {T.Actor.extension}
    _ok(env.call("undo_change", query={"id": str(data["change_id"])}))
    ch = env.channels.get(UC_A)
    assert (ch.folder_id, ch.favorite) == (ids["ai"], True)


def test_patch_channel_without_a_change_answers_null(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("patch_channel", {"favorite": True}, {"id": UC_A}))
    assert data["change_id"] is None


def test_patch_channel_unknown_channel_or_folder(env: BrowserEnv, ids: dict[str, str]) -> None:
    _err(env.call("patch_channel", {"favorite": True}, {"id": UC_NEW}), "not_found")
    _err(env.call("patch_channel", {"folder_id": "f_missing"}, {"id": UC_A}), "not_found")
    assert env.channels.get(UC_A).folder_id == ids["ai"]


def test_patch_channel_to_no_folder(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("patch_channel", {"folder_id": None}, {"id": UC_A}))
    assert data["channel"]["folder_id"] is None


def test_follow_by_id_of_a_known_channel_changes_nothing(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    data = _ok(env.call("follow_channel", {"url_or_handle": UC_A}))
    assert data["change_id"] is None
    assert data["channel"]["relation"] == "subscribed"
    assert env.refresher.kicks == []


def test_follow_brings_an_ex_channel_back_as_followed(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("follow_channel", {"url_or_handle": UC_EX, "folder_id": ids["music"]}))
    assert data["channel"]["relation"] == "followed"
    assert data["channel"]["folder_id"] == ids["music"]
    assert data["change_id"] is None  # recorded, but only Hermes can undo it (it was ex)
    assert env.refresher.kicks == [UC_EX]


def test_follow_a_new_channel_by_handle(env: BrowserEnv, ids: dict[str, str]) -> None:
    env.youtube.add(UC_NEW, "Newcomer", "@newcomer")
    data = _ok(env.call("follow_channel", {"url_or_handle": "@newcomer", "folder_id": ids["tech"]}))
    assert data["channel"]["id"] == UC_NEW
    assert data["channel"]["relation"] == "followed"
    assert data["channel"]["folder_id"] == ids["tech"]
    (rec,) = _group(env, data["change_id"])
    assert rec.actor is T.Actor.extension and rec.payload["device_id"] == env.device.id
    assert env.refresher.kicks == [UC_NEW]


def test_follow_unknown_on_youtube_is_a_clear_error(env: BrowserEnv, ids: dict[str, str]) -> None:
    _err(env.call("follow_channel", {"url_or_handle": "@nobody"}), "youtube_error")
    _err(env.call("follow_channel", {"url_or_handle": "hello world"}), "invalid")
    _err(env.call("follow_channel", {"url_or_handle": UC_A, "folder_id": "f_x"}), "not_found")


# --------------------------------------------------------------------------- folder writes


def test_create_folder_with_a_channel_is_one_undo(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(
        env.call("create_folder", {"name": "Web dev", "parent_id": ids["tech"], "channel_id": UC_B})
    )
    folder = data["folder"]
    assert (folder["name"], folder["parent_id"], folder["favorite"]) == (
        "Web dev",
        ids["tech"],
        False,
    )
    assert env.channels.get(UC_B).folder_id == folder["id"]
    actions = {r.action for r in _group(env, data["change_id"])}
    assert actions == {T.ChangeAction.folder_create, T.ChangeAction.channel_move}
    _ok(env.call("undo_change", query={"id": str(data["change_id"])}))
    assert env.taxonomy.get_folder(folder["id"]) is None
    assert env.channels.get(UC_B).folder_id is None


def test_create_folder_rules_match_the_desktop(env: BrowserEnv, ids: dict[str, str]) -> None:
    _err(env.call("create_folder", {"name": "tech"}), "conflict")
    _err(env.call("create_folder", {"name": "   "}), "invalid")
    _err(env.call("create_folder", {"name": "x" * 201}), "invalid")
    _ok(env.call("create_folder", {"name": "x" * 200}))
    _err(env.call("create_folder", {"name": "Child", "parent_id": "f_missing"}), "not_found")
    _err(env.call("create_folder", {"name": "Lost", "channel_id": UC_NEW}), "not_found")
    names = {f.name for f in env.taxonomy.list_folders()}
    assert "Lost" not in names and "Child" not in names


def test_star_a_folder(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("patch_folder", {"favorite": True}, {"id": ids["music"]}))
    assert data["folder"]["favorite"] is True and data["change_id"] is not None
    again = _ok(env.call("patch_folder", {"favorite": True}, {"id": ids["music"]}))
    assert again["change_id"] is None
    _ok(env.call("undo_change", query={"id": str(data["change_id"])}))
    assert env.taxonomy.get_folder(ids["music"]).favorite is False
    _err(env.call("patch_folder", {"favorite": True}, {"id": "f_missing"}), "not_found")


def test_reorder_sibling_folders(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("reorder_folders", {"ids": [ids["music"], ids["tech"]]}))
    assert data["count"] == 2 and data["change_id"] is not None
    assert [f.name for f in env.taxonomy.list_folders() if f.parent_id is None] == ["Music", "Tech"]
    same = _ok(env.call("reorder_folders", {"ids": [ids["music"]]}))
    assert same["change_id"] is None
    _err(env.call("reorder_folders", {"ids": [ids["music"], ids["ai"]]}), "invalid")
    _err(env.call("reorder_folders", {"ids": [ids["music"], ids["music"]]}), "invalid")
    _err(env.call("reorder_folders", {"ids": ["f_missing"]}), "not_found")
    _ok(env.call("undo_change", query={"id": str(data["change_id"])}))
    assert [f.name for f in env.taxonomy.list_folders() if f.parent_id is None] == ["Tech", "Music"]


# --------------------------------------------------------------------------- playlists


def test_add_the_page_video_to_a_playlist(env: BrowserEnv) -> None:
    env.db.execute(
        "INSERT INTO videos (id, channel_id, title, origin, first_seen_at)"
        " VALUES (?, ?, 'A video', 'rss', 1)",
        (VIDEO, UC_A),
    )
    svc = PL.build(db=env.db, clock=env.clock)
    physics = svc.create("Physics")
    data = _ok(env.call("add_playlist_items", {"video_ids": [VIDEO]}, {"id": physics.id}))
    assert data["changed"] == 1 and data["playlist"]["count"] == 1
    again = _ok(env.call("add_playlist_items", {"video_ids": [VIDEO]}, {"id": physics.id}))
    assert again["changed"] == 0
    _err(env.call("add_playlist_items", {"video_ids": [VIDEO]}, {"id": "pl_missing"}), "not_found")
    _err(env.call("add_playlist_items", {"video_ids": ["short"]}, {"id": physics.id}), "invalid")
    # the browser's add is history (one entry, only the video it added); the second add is not
    entries = env.changelog.list(limit=5)
    assert [(r.action, r.actor) for r in entries] == [
        (T.ChangeAction.playlist_add, T.Actor.extension)
    ]
    assert data["change_id"] == entries[0].id and again["change_id"] is None


def test_add_to_playlist_needs_a_video_the_library_knows(env: BrowserEnv) -> None:
    physics = PL.build(db=env.db, clock=env.clock).create("Physics")
    _err(env.call("add_playlist_items", {"video_ids": [VIDEO]}, {"id": physics.id}), "not_found")


# --------------------------------------------------------------------------- the Desktop sees it


def test_desktop_reads_see_browser_writes_on_the_next_call(
    env: BrowserEnv, ids: dict[str, str], wire: Any
) -> None:
    from tube_pkg.api import changes as api_changes
    from tube_pkg.api import channels as api_channels
    from tube_pkg.api import taxonomy as api_taxonomy

    wire.set_many(
        db=env.db,
        clock=env.clock,
        channels=env.channels,
        taxonomy=env.taxonomy,
        changelog=env.changelog,
    )
    # warm up every read first (a cache would now hold the old data)
    api_taxonomy.get_folders(None, {})
    api_channels.get_channel(None, {"id": UC_A})
    api_changes.get_changes(None, {})

    _ok(env.call("patch_folder", {"favorite": True}, {"id": ids["music"]}))
    moved = _ok(env.call("patch_channel", {"folder_id": ids["music"]}, {"id": UC_A}))

    folders = T.to_jsonable(api_taxonomy.get_folders(None, {}))["data"]["items"]
    assert {f["name"]: f["favorite"] for f in folders}["Music"] is True
    row = T.to_jsonable(api_channels.get_channel(None, {"id": UC_A}))["data"]
    assert row["channel"]["folder_id"] == ids["music"]
    history = T.to_jsonable(api_changes.get_changes(None, {}))["data"]["items"]
    assert history[0]["id"] == moved["change_id"]
    assert history[0]["actor"] == "extension"


def test_desktop_undo_still_undoes_browser_changes(
    env: BrowserEnv, ids: dict[str, str], wire: Any
) -> None:
    from tube_pkg.api import changes as api_changes

    wire.set_many(db=env.db, channels=env.channels, taxonomy=env.taxonomy, changelog=env.changelog)
    targets = T.UndoTargets(channels=env.channels, taxonomy=env.taxonomy)
    wire.set("undo_targets", targets)
    moved = _ok(env.call("patch_channel", {"folder_id": ids["music"]}, {"id": UC_A}))
    out = T.to_jsonable(api_changes.post_change_undo({}, {"id": str(moved["change_id"])}))
    assert out["ok"] is True, out
    assert env.channels.get(UC_A).folder_id == ids["ai"]
