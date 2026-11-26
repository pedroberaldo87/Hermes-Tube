"""⭐ folders: history and undo, delete, export/import, ``GET /folders`` and ``ExtState.folders``.

The column and the taxonomy write path come with schema 3; these tests cover what is built on
top of them: backups carry the star, deleting a folder takes the star along, and every surface
that lists folders (Desktop REST, ``/ext/state``, the agent tools) sees it.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from _browser_env import BrowserEnv, Settings, make_env

from tube_pkg.core import demo as DM
from tube_pkg.core import importers as IM
from tube_pkg.core import sync as SY
from tube_pkg.core import tabs as TB
from tube_pkg.core import types as T
from tube_pkg.core import video_state as VS


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


def _data_ops(env: BrowserEnv) -> Any:
    settings = Settings()
    tabs = TB.build(db=env.db, settings=settings, changelog=env.changelog, clock=env.clock)
    video_state = VS.build(db=env.db, settings=settings, changelog=env.changelog, clock=env.clock)
    demo = DM.build(
        db=env.db,
        settings=settings,
        channels=env.channels,
        taxonomy=env.taxonomy,
        tabs=tabs,
        clock=env.clock,
    )
    return IM.build(
        db=env.db,
        settings=settings,
        channels=env.channels,
        taxonomy=env.taxonomy,
        tabs=tabs,
        video_state=video_state,
        demo=demo,
        changelog=env.changelog,
        clock=env.clock,
    )


def _targets(env: BrowserEnv) -> T.UndoTargets:
    return T.UndoTargets(channels=env.channels, taxonomy=env.taxonomy)


# --------------------------------------------------------------------------- star and unstar


def test_star_and_unstar_record_history_and_undo_restores(env: BrowserEnv) -> None:
    folder = env.taxonomy.create_folder("Tech")
    env.taxonomy.update_folder(folder.id, favorite=True)
    env.taxonomy.update_folder(folder.id, favorite=False)
    unstar, star = env.changelog.list(limit=2)
    assert star.action is unstar.action is T.ChangeAction.folder_update
    assert dict(star.undo.before) == {"favorite": False}
    assert dict(unstar.undo.before) == {"favorite": True}
    env.changelog.undo(unstar.id, targets=_targets(env))
    assert env.taxonomy.get_folder(folder.id).favorite is True
    env.changelog.undo(star.id, targets=_targets(env))
    assert env.taxonomy.get_folder(folder.id).favorite is False


def test_deleting_a_folder_takes_its_star_along(env: BrowserEnv) -> None:
    folder = env.taxonomy.create_folder("Tech")
    env.taxonomy.update_folder(folder.id, favorite=True)
    env.taxonomy.delete_folder(folder.id)
    assert env.db.query("SELECT * FROM folders") == []
    again = env.taxonomy.create_folder("Tech")
    assert again.favorite is False


# --------------------------------------------------------------------------- export / import


def test_export_carries_the_folder_star(env: BrowserEnv) -> None:
    tech = env.taxonomy.create_folder("Tech")
    env.taxonomy.create_folder("Music")
    env.taxonomy.update_folder(tech.id, favorite=True)
    exported = _data_ops(env).export_json()
    assert {f["name"]: f["favorite"] for f in exported["folders"]} == {
        "Tech": True,
        "Music": False,
    }


def test_import_brings_the_star_of_new_folders_and_keeps_existing_ones(
    env: BrowserEnv, tmp_path: Path
) -> None:
    tech = env.taxonomy.create_folder("Tech")
    env.taxonomy.update_folder(tech.id, favorite=True)
    env.taxonomy.create_folder("Music")
    exported = _data_ops(env).export_json()

    other = make_env(tmp_path / "other")
    try:
        # "Music" already exists there, unstarred by its owner: the merge keeps it as it is
        music = other.taxonomy.create_folder("Music")
        exported["folders"] = [
            {**f, "favorite": True} if f["name"] == "Music" else f for f in exported["folders"]
        ]
        _data_ops(other).import_json(exported)
        folders = {f.name: f for f in other.taxonomy.list_folders()}
        assert folders["Tech"].favorite is True
        assert folders["Music"].id == music.id
        assert folders["Music"].favorite is False
    finally:
        other.db.close()


@pytest.mark.parametrize("bad", [1, "true", None, {"x": 1}])
def test_import_ignores_a_star_that_is_not_a_boolean(
    env: BrowserEnv, tmp_path: Path, bad: Any
) -> None:
    data = {
        "schema_version": T.SCHEMA_VERSION,
        "folders": [{"id": "f1", "name": "Tech", "parent_id": None, "favorite": bad}],
    }
    _data_ops(env).import_json(data)
    (folder,) = env.taxonomy.list_folders()
    assert folder.name == "Tech" and folder.favorite is False


def test_import_of_an_older_export_without_the_field(env: BrowserEnv) -> None:
    data = {"schema_version": 2, "folders": [{"id": "f1", "name": "Tech", "parent_id": None}]}
    _data_ops(env).import_json(data)
    (folder,) = env.taxonomy.list_folders()
    assert folder.favorite is False


# --------------------------------------------------------------------------- surfaces


def test_get_folders_lists_the_star(env: BrowserEnv, wire: Any) -> None:
    from tube_pkg.api import taxonomy as api_taxonomy

    wire.set_many(db=env.db, taxonomy=env.taxonomy, changelog=env.changelog)
    tech = env.taxonomy.create_folder("Tech")
    env.taxonomy.create_folder("Music")
    assert api_taxonomy.patch_folder({"favorite": True}, {"id": tech.id})["ok"] is True
    listed = T.to_jsonable(api_taxonomy.get_folders(None, {}))
    assert {f["name"]: f["favorite"] for f in listed["data"]["items"]} == {
        "Tech": True,
        "Music": False,
    }


def test_rest_patch_folder_favorite_with_other_fields_is_one_undo(
    env: BrowserEnv, wire: Any
) -> None:
    from tube_pkg.api import taxonomy as api_taxonomy

    wire.set_many(db=env.db, taxonomy=env.taxonomy, changelog=env.changelog)
    tech = env.taxonomy.create_folder("Tech")
    env_ = api_taxonomy.patch_folder({"favorite": True, "name": "Tech & AI"}, {"id": tech.id})
    assert env_["ok"] is True
    latest = env.changelog.list(limit=1)[0]
    env.changelog.undo(latest.id, targets=_targets(env))
    folder = env.taxonomy.get_folder(tech.id)
    assert (folder.name, folder.favorite) == ("Tech", False)


class _Quiet:
    """Stand-ins for the services ``SyncIngest.ext_state`` reads besides folders."""

    def __init__(self, env: BrowserEnv) -> None:
        self.env = env

    def kick_if_due(self) -> None:
        return None

    def new_counts(self, **_kw: Any) -> T.NewCounts:
        return T.NewCounts()

    def list(self) -> list[Any]:
        return []

    def pending_count(self) -> int:
        return 0

    def queue_pending(self) -> list[Any]:
        return []

    def is_running(self) -> bool:
        return False

    def last_rss_at(self) -> None:
        return None


def test_ext_state_folders_carry_star_and_sort(env: BrowserEnv) -> None:
    tech = env.taxonomy.create_folder("Tech")
    music = env.taxonomy.create_folder("Music")
    env.taxonomy.update_folder(music.id, favorite=True)
    env.taxonomy.reorder_folders([music.id, tech.id])
    quiet = _Quiet(env)
    sync = SY.build(
        db=env.db,
        settings=Settings(),
        channels=env.channels,
        video_state=quiet,
        refresher=quiet,
        feed=quiet,
        tabs=quiet,
        taxonomy=env.taxonomy,
        searcher=quiet,
        cleanup=quiet,
        clock=env.clock,
    )
    state = sync.ext_state("dev-1")
    got = {f.name: (f.favorite, f.sort) for f in state.folders}
    assert got == {"Music": (True, 0), "Tech": (False, 1)}
