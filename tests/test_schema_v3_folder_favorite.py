"""Schema version 3: ``folders.favorite``.

- a new database and a database of an older version (with data) end up with the same schema;
- the data that was there is kept; old folders come out as not favorite;
- ``folders.favorite`` only accepts 0/1;
- ``TaxonomyService`` reads and writes the field (with history and undo);
- JSON export and import keep working with the new column.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

import pytest

from tube_pkg.core import changes as CG
from tube_pkg.core import channels as CH
from tube_pkg.core import db as core_db
from tube_pkg.core import demo as DM
from tube_pkg.core import importers as IM
from tube_pkg.core import tabs as TB
from tube_pkg.core import taxonomy as TX
from tube_pkg.core import types as T
from tube_pkg.core import video_state as VS

UC1 = "UCschemav3channel0000001"
_FAVORITE_LINE = "\n    favorite   INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),"
"""How ``contract/schema.sql`` declares the column (last column of ``folders``, the place
``ALTER TABLE … ADD COLUMN`` puts it on an older database)."""


class _Settings:
    """Minimal ``Settings`` (defaults only)."""

    def get(self, key: str, default: Any = None) -> Any:
        return T.SETTINGS_DEFAULTS.get(key, default)

    def set(self, key: str, value: Any) -> None:  # pragma: no cover - not used here
        raise AssertionError("no settings writes in this test")

    def snapshot(self) -> T.SettingsSnapshot:
        return T.SettingsSnapshot()


class _Clock:
    def __init__(self) -> None:
        self.t = 1_762_700_000

    def now(self) -> int:
        self.t += 1
        return self.t


class _NoYouTube:
    def __getattr__(self, name: str) -> Any:  # pragma: no cover - any call is a bug here
        raise AssertionError(f"no network in this test ({name})")


def _columns(conn: sqlite3.Connection, table: str) -> list[tuple[Any, ...]]:
    """``(name, type, notnull, default, pk)`` of each column, in order."""
    return [tuple(r[1:6]) for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]


def _tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    return {r[0] for r in rows}


def _schema(path: Path) -> dict[str, list[tuple[Any, ...]]]:
    conn = sqlite3.connect(path)
    try:
        return {t: _columns(conn, t) for t in sorted(_tables(conn))}
    finally:
        conn.close()


def _old_database(path: Path, version: int) -> None:
    """A database as an older plugin left it: the folders table without ``favorite``, the local
    playlists tables, ``meta.schema_version`` = *version* and some data."""
    conn = sqlite3.connect(path)
    try:
        old_schema = core_db.SCHEMA_SQL.replace(_FAVORITE_LINE, "")
        for statement in core_db.split_sql(old_schema):
            conn.execute(statement)
        for statement in core_db.split_sql(core_db.PLAYLISTS_SQL):
            conn.execute(statement)
        conn.execute("UPDATE meta SET value = ? WHERE key = 'schema_version'", (str(version),))
        conn.execute(
            "INSERT INTO folders (id, name, parent_id, color, sort, created_at)"
            " VALUES ('f_tech', 'Tech', NULL, '#7c3aed', 2, 1762000000)"
        )
        conn.execute(
            "INSERT INTO folders (id, name, parent_id, color, sort, created_at)"
            " VALUES ('f_ai', 'AI', 'f_tech', NULL, 0, 1762000001)"
        )
        conn.execute(
            "INSERT INTO channels (id, title, relation, source, added_at, folder_id, favorite)"
            " VALUES (?, 'A channel', 'subscribed', 'extension', 1762000002, 'f_ai', 1)",
            (UC1,),
        )
        conn.execute(
            "INSERT INTO playlists (id, name, created_at, updated_at)"
            " VALUES ('p1', 'Later', 1762000003, 1762000003)"
        )
        conn.execute(
            "INSERT INTO playlist_items (playlist_id, video_id, position, added_at)"
            " VALUES ('p1', 'dQw4w9WgXcQ', 0, 1762000004)"
        )
        conn.commit()
        assert "favorite" not in [c[0] for c in _columns(conn, "folders")]
    finally:
        conn.close()


# --------------------------------------------------------------------------- schema


def test_schema_version_is_3_and_every_migration_is_versioned() -> None:
    # schema 4 (plan C3, channels.title_custom) came later: version 3 stays in the chain
    assert T.SCHEMA_VERSION >= 3
    names = [m.__name__ for m in core_db.MIGRATIONS]
    assert names[:3] == ["migrate_1", "migrate_2", "migrate_3"]
    assert len(names) == T.SCHEMA_VERSION
    assert core_db.PENDING_MIGRATIONS == []


def test_contract_schema_declares_folder_favorite() -> None:
    text = core_db.SCHEMA_SQL
    block = text[text.index("CREATE TABLE IF NOT EXISTS folders") :]
    block = block[: block.index(");")]
    assert "favorite   INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1))" in block


def test_new_database_has_folder_favorite(tmp_path: Path) -> None:
    db = core_db.build(path=str(tmp_path / "new.db"))
    try:
        assert core_db.schema_version(db) == T.SCHEMA_VERSION
        cols = {r["name"]: r for r in db.query("PRAGMA table_info(folders)")}
        assert cols["favorite"]["notnull"] == 1
        assert str(cols["favorite"]["dflt_value"]) == "0"
    finally:
        db.close()


@pytest.mark.parametrize("version", [1, 2])
def test_older_database_migrates_to_the_same_schema_and_keeps_data(
    tmp_path: Path, version: int
) -> None:
    fresh = tmp_path / "fresh.db"
    core_db.build(path=str(fresh)).close()

    old = tmp_path / f"v{version}.db"
    _old_database(old, version)
    db = core_db.build(path=str(old))
    try:
        assert core_db.schema_version(db) == T.SCHEMA_VERSION
        folders = db.query(
            "SELECT id, name, parent_id, color, sort, favorite FROM folders ORDER BY id"
        )
        assert folders == [
            {
                "id": "f_ai",
                "name": "AI",
                "parent_id": "f_tech",
                "color": None,
                "sort": 0,
                "favorite": 0,
            },
            {
                "id": "f_tech",
                "name": "Tech",
                "parent_id": None,
                "color": "#7c3aed",
                "sort": 2,
                "favorite": 0,
            },
        ]
        channel = db.query_one("SELECT folder_id, favorite FROM channels WHERE id = ?", (UC1,))
        assert channel == {"folder_id": "f_ai", "favorite": 1}
        items = db.query("SELECT playlist_id, video_id FROM playlist_items")
        assert items == [{"playlist_id": "p1", "video_id": "dQw4w9WgXcQ"}]
    finally:
        db.close()
    assert _schema(old) == _schema(fresh)


def test_migrate_3_is_idempotent(tmp_path: Path) -> None:
    path = tmp_path / "again.db"
    core_db.build(path=str(path)).close()
    conn = sqlite3.connect(path)
    try:
        before = _columns(conn, "folders")
        core_db.migrate_3(conn)
        core_db.migrate_3(conn)
        assert _columns(conn, "folders") == before
    finally:
        conn.close()


def test_folder_favorite_only_accepts_0_or_1(tmp_path: Path) -> None:
    db = core_db.build(path=str(tmp_path / "check.db"))
    try:
        db.execute("INSERT INTO folders (id, name, created_at, favorite) VALUES ('f1', 'F', 1, 1)")
        with pytest.raises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO folders (id, name, created_at, favorite) VALUES ('f2', 'G', 1, 2)"
            )
    finally:
        db.close()


# --------------------------------------------------------------------------- taxonomy


@pytest.fixture
def services(tmp_path: Path):
    db = core_db.build(path=str(tmp_path / "svc.db"))
    clock = _Clock()
    settings = _Settings()
    changelog = CG.build(db=db, settings=settings, clock=clock)
    channels = CH.build(
        db=db, settings=settings, youtube=_NoYouTube(), changelog=changelog, clock=clock
    )
    taxonomy = TX.build(
        db=db, settings=settings, channels=channels, changelog=changelog, clock=clock
    )
    tabs = TB.build(db=db, settings=settings, changelog=changelog, clock=clock)
    video_state = VS.build(db=db, settings=settings, changelog=changelog, clock=clock)
    demo = DM.build(
        db=db, settings=settings, channels=channels, taxonomy=taxonomy, tabs=tabs, clock=clock
    )
    data = IM.build(
        db=db,
        settings=settings,
        channels=channels,
        taxonomy=taxonomy,
        tabs=tabs,
        video_state=video_state,
        demo=demo,
        changelog=changelog,
        clock=clock,
    )
    targets = T.UndoTargets(channels=channels, taxonomy=taxonomy, tabs=tabs, data=data)
    yield {"db": db, "changelog": changelog, "taxonomy": taxonomy, "data": data, "targets": targets}
    db.close()


def test_folder_reads_favorite_default_false(services: dict[str, Any]) -> None:
    tax = services["taxonomy"]
    folder = tax.create_folder("Tech")
    assert folder.favorite is False
    assert T.to_jsonable(folder)["favorite"] is False


def test_update_folder_favorite_persists_records_and_undoes(services: dict[str, Any]) -> None:
    tax, log = services["taxonomy"], services["changelog"]
    folder = tax.create_folder("Tech")
    starred = tax.update_folder(folder.id, favorite=True, actor=T.Actor.extension)
    assert starred.favorite is True
    assert tax.get_folder(folder.id).favorite is True
    (entry, *_) = log.list(limit=1)
    assert entry.action is T.ChangeAction.folder_update
    assert entry.actor is T.Actor.extension
    assert dict(entry.undo.before) == {"favorite": False}
    # same value again = no change, no history
    assert tax.update_folder(folder.id, favorite=True).favorite is True
    assert log.list(limit=1)[0].id == entry.id
    log.undo(entry.id, targets=services["targets"])
    assert tax.get_folder(folder.id).favorite is False


def test_update_folder_favorite_must_be_a_boolean(services: dict[str, Any]) -> None:
    tax = services["taxonomy"]
    folder = tax.create_folder("Tech")
    for bad in (1, "true", None):
        with pytest.raises(T.ValidationError):
            tax.update_folder(folder.id, favorite=bad)
    assert tax.get_folder(folder.id).favorite is False


def test_undo_of_folder_delete_restores_favorite(services: dict[str, Any]) -> None:
    tax, log = services["taxonomy"], services["changelog"]
    folder = tax.create_folder("Tech")
    tax.update_folder(folder.id, favorite=True)
    tax.delete_folder(folder.id)
    assert tax.get_folder(folder.id) is None
    log.undo(log.list(limit=1)[0].id, targets=services["targets"])
    assert tax.get_folder(folder.id).favorite is True


def test_rest_patch_folder_accepts_favorite(services: dict[str, Any], wire: Any) -> None:
    from tube_pkg.api import taxonomy as api_taxonomy

    wire.set_many(db=services["db"], taxonomy=services["taxonomy"], changelog=services["changelog"])
    folder = services["taxonomy"].create_folder("Tech")
    env = api_taxonomy.patch_folder({"favorite": True}, {"id": folder.id})
    assert env["ok"] is True, env
    assert T.to_jsonable(env["data"])["favorite"] is True
    env = api_taxonomy.patch_folder({"favorite": "yes"}, {"id": folder.id})
    assert env["ok"] is False and env["error"]["code"] == "invalid"
    listed = api_taxonomy.get_folders(None, {})
    assert [T.to_jsonable(f)["favorite"] for f in listed["data"]["items"]] == [True]


def test_export_and_import_work_with_the_new_column(services: dict[str, Any]) -> None:
    tax, data = services["taxonomy"], services["data"]
    folder = tax.create_folder("Tech")
    tax.update_folder(folder.id, favorite=True)
    exported = data.export_json()
    assert exported["schema_version"] == T.SCHEMA_VERSION >= 3
    assert [f["name"] for f in exported["folders"]] == ["Tech"]
    # a file that already carries the field (newer export) is accepted
    for f in exported["folders"]:
        f["favorite"] = True
    report = data.import_json(exported)
    assert isinstance(report, T.DataReport)
    assert [f.name for f in tax.list_folders()] == ["Tech"]
