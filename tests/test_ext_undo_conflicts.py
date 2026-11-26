"""The browser's undo never restores stale state and never undoes another browser's change.

``POST /ext/changes/{id}/undo`` refuses (``undo_refused``, nothing changes):

- ``not_undoable`` when a **later** history entry, not undone and outside the group, touches the
  same channel or folder (the Desktop or another request changed it since): the undo would bring
  back an old state over a newer choice, and undoing a follow would delete a channel the user
  already organized;
- ``other_actor`` when the entry was written by another paired device;

and a follow the browser could never undo (a channel that was ``ex``) answers ``change_id: null``.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from _browser_env import UC_A, UC_B, UC_EX, UC_NEW, BrowserEnv, make_env

from tube_pkg.core import types as T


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


def _undo(env: BrowserEnv, change_id: Any, *, device: T.Device | None = None) -> dict[str, Any]:
    return env.call("undo_change", query={"id": str(change_id)}, device=device)


def _refused(out: dict[str, Any], reason: str) -> None:
    assert out["ok"] is False, out
    assert out["error"]["code"] == "undo_refused", out
    assert out["error"]["reason"] == reason, out


# --------------------------------------------------------------------------- later changes


def test_undo_of_a_follow_keeps_a_channel_the_desktop_organized_since(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.youtube.add(UC_NEW, "Newcomer", "@newcomer")
    follow = _ok(env.call("follow_channel", {"url_or_handle": "@newcomer"}))
    env.clock.tick()
    # the Desktop curates it: title, star, mute, note
    env.channels.update(
        UC_NEW,
        T.ChannelPatch(title="Curated", favorite=True, muted=True, ai_note="keep"),
        actor=T.Actor.user,
    )
    _refused(_undo(env, follow["change_id"]), "not_undoable")
    channel = env.channels.get(UC_NEW)
    assert channel is not None, "the curated channel was deleted"
    assert (channel.title, channel.favorite, channel.muted, channel.ai_note) == (
        "Curated",
        True,
        True,
        "keep",
    )
    assert env.changelog.get(follow["change_id"]).undone_at is None


def test_undo_of_a_move_does_not_override_a_later_desktop_move(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    moved = _ok(env.call("patch_channel", {"folder_id": ids["music"]}, {"id": UC_A}))
    env.clock.tick()
    env.channels.move([UC_A], ids["tech"], actor=T.Actor.user)
    _refused(_undo(env, moved["change_id"]), "not_undoable")
    assert env.channels.get(UC_A).folder_id == ids["tech"]


def test_undo_of_a_reorder_does_not_override_a_later_desktop_reorder(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    zed = env.taxonomy.create_folder("Zed")
    reordered = _ok(env.call("reorder_folders", {"ids": [zed.id, ids["music"], ids["tech"]]}))
    env.clock.tick()
    env.taxonomy.reorder_folders([ids["music"], ids["tech"], zed.id], actor=T.Actor.user)
    desktop = [(f.name, f.sort) for f in env.taxonomy.list_folders() if f.parent_id is None]
    _refused(_undo(env, reordered["change_id"]), "not_undoable")
    assert [(f.name, f.sort) for f in env.taxonomy.list_folders() if f.parent_id is None] == (
        desktop
    )
    sorts = [f.sort for f in env.taxonomy.list_folders() if f.parent_id is None]
    assert len(set(sorts)) == len(sorts), "two siblings with the same sort"


def test_undo_of_a_new_folder_keeps_it_once_the_desktop_used_it(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    created = _ok(env.call("create_folder", {"name": "Inbox"}))
    folder_id = created["folder"]["id"]
    env.clock.tick()
    env.taxonomy.update_folder(folder_id, favorite=True, actor=T.Actor.user)
    _refused(_undo(env, created["change_id"]), "not_undoable")
    assert env.taxonomy.get_folder(folder_id) is not None


def test_a_later_browser_change_on_the_same_channel_also_blocks(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.youtube.add(UC_NEW, "Newcomer", "@newcomer")
    follow = _ok(env.call("follow_channel", {"url_or_handle": "@newcomer"}))
    starred = _ok(env.call("patch_channel", {"favorite": True}, {"id": UC_NEW}))
    _refused(_undo(env, follow["change_id"]), "not_undoable")
    # the newest change itself can still be undone, and then the follow too
    _ok(_undo(env, starred["change_id"]))
    _ok(_undo(env, follow["change_id"]))
    assert env.channels.get(UC_NEW) is None


def test_a_later_change_that_was_undone_does_not_block(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    moved = _ok(env.call("patch_channel", {"folder_id": ids["music"]}, {"id": UC_A}))
    env.channels.move([UC_A], ids["tech"], actor=T.Actor.user)
    desktop = env.changelog.list(limit=1)[0]
    env.changelog.undo(desktop.id, targets=T.UndoTargets(channels=env.channels))
    _ok(_undo(env, moved["change_id"]))
    assert env.channels.get(UC_A).folder_id == ids["ai"]


def test_later_changes_on_other_objects_do_not_block(env: BrowserEnv, ids: dict[str, str]) -> None:
    moved = _ok(env.call("patch_channel", {"folder_id": ids["music"]}, {"id": UC_A}))
    env.channels.update(UC_B, T.ChannelPatch(favorite=True), actor=T.Actor.user)
    env.taxonomy.update_folder(ids["ai"], favorite=True, actor=T.Actor.user)
    _ok(_undo(env, moved["change_id"]))
    assert env.channels.get(UC_A).folder_id == ids["ai"]


def test_an_undo_right_away_still_works(env: BrowserEnv, ids: dict[str, str]) -> None:
    env.youtube.add(UC_NEW, "Newcomer", "@newcomer")
    follow = _ok(env.call("follow_channel", {"url_or_handle": "@newcomer"}))
    _ok(_undo(env, follow["change_id"]))
    assert env.channels.get(UC_NEW) is None


# --------------------------------------------------------------------------- other device


def test_another_paired_browser_cannot_undo_the_change(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    other = T.Device(id="dev-2", name="Edge", created_at=env.clock.now())
    starred = _ok(env.call("patch_folder", {"favorite": True}, {"id": ids["music"]}))
    _refused(_undo(env, starred["change_id"], device=other), "other_actor")
    assert env.taxonomy.get_folder(ids["music"]).favorite is True
    _ok(_undo(env, starred["change_id"]))  # the device that made it
    assert env.taxonomy.get_folder(ids["music"]).favorite is False


def test_an_extension_entry_without_a_device_is_not_undone_by_the_browser(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.taxonomy.update_folder(ids["music"], favorite=True, actor=T.Actor.extension)
    entry = env.changelog.list(limit=1)[0]
    assert "device_id" not in entry.payload
    _refused(_undo(env, entry.id), "other_actor")
    assert env.taxonomy.get_folder(ids["music"]).favorite is True


# --------------------------------------------------------------------------- no false undo offer


def test_following_an_ex_channel_offers_no_undo(env: BrowserEnv, ids: dict[str, str]) -> None:
    data = _ok(env.call("follow_channel", {"url_or_handle": UC_EX}))
    assert data["channel"]["relation"] == "followed"
    assert data["change_id"] is None
    assert env.refresher.kicks == [UC_EX]  # it did change: the first videos are fetched
    # the change is in the history and the Desktop can still undo it
    entry = env.changelog.list(limit=1)[0]
    assert entry.action is T.ChangeAction.channel_add and entry.actor is T.Actor.extension
    env.changelog.undo(entry.id, targets=T.UndoTargets(channels=env.channels))
    assert env.channels.get(UC_EX).relation is T.Relation.ex


def test_following_a_new_channel_still_offers_the_undo(
    env: BrowserEnv, ids: dict[str, str]
) -> None:
    env.youtube.add(UC_NEW, "Newcomer", "@newcomer")
    data = _ok(env.call("follow_channel", {"url_or_handle": "@newcomer"}))
    assert isinstance(data["change_id"], int)
