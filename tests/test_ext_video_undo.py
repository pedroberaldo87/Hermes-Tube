""" "Watch later" and "Add to playlist" from the browser bar: authorship and undo.

Both writes, when they come from the extension, are recorded like the bar's other writes: one
history group with ``actor=extension`` and the device id in the payload, a ``change_id`` in the
answer, and the bar's Undo (``POST /ext/changes/{id}/undo``) under the same rules (only this
browser's changes; refused when the item changed since). The Desktop's own writes keep
``actor=user`` and the Desktop's Undo works for both.

Compatibility both ways: the answers only gain ``change_id`` (an older extension reads them as
before, the request bodies are unchanged), and an older server's answer without ``change_id``
still validates against the new schemas.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any

import pytest
from _browser_env import UC_A, BrowserEnv, Settings, make_env

from tube_pkg.core import playlists as PL
from tube_pkg.core import types as T
from tube_pkg.core import video_state as VS
from tube_pkg.ext import feed as ext_feed

ROOT = Path(__file__).resolve().parents[1]
VIDEO = "dQw4w9WgXcQ"
VIDEO_2 = "abcdefghijk"
VIDEO_3 = "ABCDEFGHIJK"


def _load_gen() -> Any:
    name = "_gen_types_ext_video_undo"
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


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


@pytest.fixture
def vs(env: BrowserEnv) -> Any:
    return VS.build(db=env.db, settings=Settings(), changelog=env.changelog, clock=env.clock)


def _ok(out: Any) -> Any:
    out = T.to_jsonable(out)
    assert out["ok"] is True, out
    return out["data"]


def _err(out: Any, code: str) -> dict[str, Any]:
    out = T.to_jsonable(out)
    assert out["ok"] is False, out
    assert out["error"]["code"] == code, out
    return out["error"]


def _later(env: BrowserEnv, vs: Any, ids: list[str], device: T.Device | None = None) -> Any:
    body = {"video_ids": ids, "state": "later"}
    return T.to_jsonable(ext_feed.post_videos_state(device or env.device, body, {}, video_state=vs))


def _undo(env: BrowserEnv, change_id: int, device: T.Device | None = None) -> dict[str, Any]:
    return env.call("undo_change", query={"id": str(change_id)}, device=device)


def _video(env: BrowserEnv, video_id: str) -> None:
    env.db.execute(
        "INSERT INTO videos (id, channel_id, title, origin, first_seen_at)"
        " VALUES (?, ?, 'A video', 'rss', 1)",
        (video_id, UC_A),
    )


def _playlist(env: BrowserEnv, name: str = "Physics", videos: tuple[str, ...] = ()) -> Any:
    svc = PL.build(db=env.db, clock=env.clock)
    pl = svc.create(name)
    if videos:
        svc.add(pl.id, list(videos))
    return pl


def _items(env: BrowserEnv, playlist_id: str) -> list[str]:
    return PL.build(db=env.db, clock=env.clock).item_ids(playlist_id)


def _desktop_targets(env: BrowserEnv, vs: Any) -> T.UndoTargets:
    return T.UndoTargets(channels=env.channels, taxonomy=env.taxonomy, video_state=vs)


def _validate(schema_name: str, data: Any) -> None:
    schema = {"$ref": f"#/components/schemas/{schema_name}"}
    GEN.validate_instance(schema, data, ROOT, strict=False)


# --------------------------------------------------------------------------- Watch later


def test_watch_later_from_the_browser_is_the_browsers_change(env: BrowserEnv, vs: Any) -> None:
    out = _later(env, vs, [VIDEO])
    data = _ok(out)
    assert data["changed"] == 1
    assert isinstance(data["change_id"], int)
    rec = env.changelog.get(data["change_id"])
    assert rec is not None
    assert rec.action is T.ChangeAction.video_state
    assert rec.actor is T.Actor.extension
    assert rec.payload["device_id"] == env.device.id
    assert vs.get([VIDEO])[VIDEO].state is T.VideoState.later


def test_undo_watch_later_from_the_bar_puts_back_no_row(env: BrowserEnv, vs: Any) -> None:
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    _ok(_undo(env, cid))
    assert vs.get([VIDEO]) == {}  # back to "new, no reaction" exactly: no row at all
    assert vs.list_by_state(T.VideoState.later) == []
    _err(_undo(env, cid), "undo_refused")  # already undone


def test_undo_watch_later_restores_the_exact_previous_state(env: BrowserEnv, vs: Any) -> None:
    vs.change([VIDEO], state=T.VideoState.seen, reaction=T.Reaction.up, actor=T.Actor.routine)
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    _ok(_undo(env, cid))
    row = vs.get([VIDEO])[VIDEO]
    assert (row.state, row.reaction) == (T.VideoState.seen, T.Reaction.up)


def test_watch_later_twice_makes_no_new_change(env: BrowserEnv, vs: Any) -> None:
    _ok(_later(env, vs, [VIDEO]))
    before = len(env.changelog.list(limit=50))
    data = _ok(_later(env, vs, [VIDEO]))
    assert data == {"changed": 0, "change_id": None}
    assert len(env.changelog.list(limit=50)) == before


def test_watch_later_undo_only_from_the_same_browser(env: BrowserEnv, vs: Any) -> None:
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    other = T.Device(id="dev-2", name="Firefox", created_at=1)
    err = _err(_undo(env, cid, other), "undo_refused")
    assert err.get("reason") == "other_actor"
    assert vs.get([VIDEO])[VIDEO].state is T.VideoState.later


def test_watch_later_undo_refused_when_changed_since(env: BrowserEnv, vs: Any) -> None:
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    env.clock.tick()
    vs.change([VIDEO], state=T.VideoState.seen, actor=T.Actor.user)  # the Desktop, afterwards
    err = _err(_undo(env, cid), "undo_refused")
    assert err.get("reason") == "not_undoable"
    assert vs.get([VIDEO])[VIDEO].state is T.VideoState.seen


def test_watch_later_undo_refused_after_a_change_outside_the_history(
    env: BrowserEnv, vs: Any
) -> None:
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    env.clock.tick()
    vs.set_state([VIDEO], T.VideoState.watched, actor=T.Actor.extension)  # watch-history sync
    err = _err(_undo(env, cid), "undo_refused")
    assert err.get("reason") == "not_undoable"
    assert vs.get([VIDEO])[VIDEO].state is T.VideoState.watched


def test_watch_later_undo_ignores_other_videos_changed_since(env: BrowserEnv, vs: Any) -> None:
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    vs.change([VIDEO_2], state=T.VideoState.seen, actor=T.Actor.user)
    _ok(_undo(env, cid))
    assert vs.get([VIDEO]) == {}
    assert vs.get([VIDEO_2])[VIDEO_2].state is T.VideoState.seen


def test_desktop_undo_of_the_browsers_watch_later(env: BrowserEnv, vs: Any) -> None:
    cid = _ok(_later(env, vs, [VIDEO]))["change_id"]
    env.changelog.undo(cid, targets=_desktop_targets(env, vs), actor=T.Actor.user)
    assert vs.get([VIDEO]) == {}


def test_desktop_video_state_keeps_the_users_authorship(env: BrowserEnv, vs: Any) -> None:
    changed = VS.change_from_body(vs, {"video_ids": [VIDEO], "state": "later"})
    assert changed == 1
    rec = env.changelog.list(limit=1)[0]
    assert rec.actor is T.Actor.user
    assert "device_id" not in rec.payload
    # and the bar cannot undo the Desktop's change
    err = _err(_undo(env, rec.id), "undo_refused")
    assert err.get("reason") == "other_actor"


def test_other_extension_writes_of_video_state_stay_out_of_the_history(
    env: BrowserEnv, vs: Any
) -> None:
    """The watch-history sync and imports write video state as the extension, with no history."""
    vs.set_state([VIDEO], T.VideoState.watched, actor=T.Actor.extension)
    assert env.changelog.list(limit=5) == []


def test_watch_later_answer_both_ways(env: BrowserEnv, vs: Any) -> None:
    data = _ok(_later(env, vs, [VIDEO]))
    # an older extension reads the old shape: every old field is still there, same meaning
    _validate("ChangedResult", data)
    # the new shape, and an older server's answer without change_id, both validate
    _validate("ExtVideoStateResult", data)
    _validate("ExtVideoStateResult", {"changed": 1})
    op = GEN.get_operation(CONTRACT, "extPostVideosState")
    GEN.validate_instance(op.data_schema, data, ROOT, current=op.doc, strict=True)


def test_watch_later_with_a_service_that_has_no_history(env: BrowserEnv) -> None:
    """A video state service without the history hooks still answers (no Undo offered)."""

    class Plain:
        def __init__(self) -> None:
            self.calls: list[Any] = []

        def set_state(self, ids: Any, state: Any, *, actor: Any = T.Actor.user) -> int:
            self.calls.append((list(ids), state, actor))
            return len(ids)

        def set_reaction(self, *a: Any, **k: Any) -> Any:  # pragma: no cover
            raise AssertionError

    svc = Plain()
    body = {"video_ids": [VIDEO], "state": "later"}
    data = _ok(ext_feed.post_videos_state(env.device, body, {}, video_state=svc))
    assert data == {"changed": 1, "change_id": None}
    assert svc.calls == [([VIDEO], T.VideoState.later, T.Actor.extension)]


# --------------------------------------------------------------------------- Add to playlist


def _add(env: BrowserEnv, playlist_id: str, ids: list[str], device: T.Device | None = None) -> Any:
    return env.call("add_playlist_items", {"video_ids": ids}, {"id": playlist_id}, device=device)


def test_add_to_playlist_from_the_browser_is_the_browsers_change(env: BrowserEnv) -> None:
    _video(env, VIDEO)
    pl = _playlist(env)
    data = _ok(_add(env, pl.id, [VIDEO]))
    assert data["changed"] == 1 and data["playlist"]["count"] == 1
    rec = env.changelog.get(data["change_id"])
    assert rec is not None
    assert rec.action is T.ChangeAction.playlist_add
    assert rec.actor is T.Actor.extension
    assert rec.payload["device_id"] == env.device.id
    assert rec.payload["label"] == "Physics"
    assert rec.payload["count"] == 1


def test_undo_add_to_playlist_removes_only_what_the_click_added(env: BrowserEnv) -> None:
    for v in (VIDEO, VIDEO_2, VIDEO_3):
        _video(env, v)
    pl = _playlist(env, videos=(VIDEO_3, VIDEO))
    data = _ok(_add(env, pl.id, [VIDEO, VIDEO_2]))
    assert data["changed"] == 1
    assert _items(env, pl.id) == [VIDEO_3, VIDEO, VIDEO_2]
    _ok(_undo(env, data["change_id"]))
    assert _items(env, pl.id) == [VIDEO_3, VIDEO]  # VIDEO was there before: it stays


def test_add_to_playlist_already_there_makes_no_change(env: BrowserEnv) -> None:
    _video(env, VIDEO)
    pl = _playlist(env, videos=(VIDEO,))
    data = _ok(_add(env, pl.id, [VIDEO]))
    assert data["changed"] == 0 and data["change_id"] is None
    assert env.changelog.list(limit=5) == []


def test_add_to_playlist_undo_only_from_the_same_browser(env: BrowserEnv) -> None:
    _video(env, VIDEO)
    pl = _playlist(env)
    cid = _ok(_add(env, pl.id, [VIDEO]))["change_id"]
    other = T.Device(id="dev-2", name="Firefox", created_at=1)
    err = _err(_undo(env, cid, other), "undo_refused")
    assert err.get("reason") == "other_actor"
    assert _items(env, pl.id) == [VIDEO]


def test_add_to_playlist_undo_refused_when_the_item_changed_since(env: BrowserEnv) -> None:
    _video(env, VIDEO)
    pl = _playlist(env)
    cid = _ok(_add(env, pl.id, [VIDEO]))["change_id"]
    svc = PL.build(db=env.db, clock=env.clock)
    svc.remove(pl.id, [VIDEO])  # taken out in Hermes...
    env.clock.tick(5)
    svc.add(pl.id, [VIDEO])  # ...and added again: not the click's item any more
    err = _err(_undo(env, cid), "undo_refused")
    assert err.get("reason") == "not_undoable"
    assert _items(env, pl.id) == [VIDEO]


def test_add_to_playlist_undo_refused_when_the_playlist_is_gone(env: BrowserEnv) -> None:
    _video(env, VIDEO)
    pl = _playlist(env)
    cid = _ok(_add(env, pl.id, [VIDEO]))["change_id"]
    PL.build(db=env.db, clock=env.clock).delete(pl.id)
    err = _err(_undo(env, cid), "undo_refused")
    assert err.get("reason") == "not_undoable"


def test_add_to_playlist_undo_ignores_watch_later_of_the_same_video(
    env: BrowserEnv, vs: Any
) -> None:
    _video(env, VIDEO)
    pl = _playlist(env)
    cid = _ok(_add(env, pl.id, [VIDEO]))["change_id"]
    _ok(_later(env, vs, [VIDEO]))
    _ok(_undo(env, cid))
    assert _items(env, pl.id) == []
    assert vs.get([VIDEO])[VIDEO].state is T.VideoState.later


def test_desktop_undo_of_the_browsers_playlist_add(env: BrowserEnv, vs: Any) -> None:
    for v in (VIDEO, VIDEO_2):
        _video(env, v)
    pl = _playlist(env, videos=(VIDEO,))
    cid = _ok(_add(env, pl.id, [VIDEO, VIDEO_2]))["change_id"]
    env.changelog.undo(cid, targets=_desktop_targets(env, vs), actor=T.Actor.user)
    assert _items(env, pl.id) == [VIDEO]


def test_add_to_playlist_answer_both_ways(env: BrowserEnv) -> None:
    _video(env, VIDEO)
    pl = _playlist(env)
    data = _ok(_add(env, pl.id, [VIDEO]))
    _validate("PlaylistItemsResult", data)
    _validate("ExtPlaylistItemsResult", data)
    old = {k: v for k, v in data.items() if k != "change_id"}
    _validate("ExtPlaylistItemsResult", old)
    op = GEN.get_operation(CONTRACT, "extAddPlaylistItems")
    GEN.validate_instance(op.data_schema, data, ROOT, current=op.doc, strict=True)


# --------------------------------------------------------------------------- nothing else


def test_undo_of_the_two_writes_never_reaches_the_unsubscribe_queue(
    env: BrowserEnv, vs: Any
) -> None:
    env.seed()
    _video(env, VIDEO)
    pl = _playlist(env)
    before = env.snapshot()
    for cid in (
        _ok(_later(env, vs, [VIDEO]))["change_id"],
        _ok(_add(env, pl.id, [VIDEO]))["change_id"],
    ):
        _ok(_undo(env, cid))
    assert env.snapshot() == before


def test_a_mixed_group_is_still_refused(env: BrowserEnv, vs: Any) -> None:
    """A history group the browser routes never write (a Desktop mark-read) stays refused."""
    rec = env.changelog.record(
        T.Actor.extension,
        T.ChangeAction.mark_read,
        {"device_id": env.device.id},
        T.UndoMarkRead(before={}),
    )
    err = _err(_undo(env, rec.id), "undo_refused")
    assert err.get("reason") == "not_undoable"
