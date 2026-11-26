"""English identifiers with an automatic migration (plan B26, decision D8; U04-F3).

- Built-in tabs keep their (already English) ids ``all-new`` / ``favorites``; the stored default
  names become ``All new`` / ``Favorites``. Schema 5 renames rows that still carry the 0.1.0
  default (``Tudo novo`` / ``Favoritos``); a name the user changed stays. Display stays
  translated (``lang.tab_name``).
- Routine keys become English (``<plugin id>-cleanup-monthly`` …). Schema 5 moves the routine marks
  (``meta routine.<key>.mark``/``.pending``) to the new keys; the routines installer renames the
  existing cron jobs in place (``cronjob_manage update``: same job id, schedule, delivery and
  pause state), writes the new shim and deletes the old one.
- Both steps are idempotent.
"""

from __future__ import annotations

import ast
import importlib
import json
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeCtx
from fakes.infra import FakeSettings

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import db as core_db
from tube_pkg.core import lang
from tube_pkg.core import types as T

installer_mod = importlib.import_module("tube_pkg.routines.installer")
catalog = importlib.import_module("tube_pkg.routines.catalog")
ROOT = Path(__file__).resolve().parents[1]

LEGACY = {
    "bom-dia": "morning-digest",
    "favoritos": "favorites-alert",
    "resumo-pasta": "folder-digest",
    "faxina-mensal": "cleanup-monthly",
    "pasta-novos": "new-without-folder",
}
PT_TOKENS = ("bom", "dia", "favoritos", "resumo", "pasta", "faxina", "mensal", "novos")


# =========================================================================== database


def _v4_with_old_names(path: Path, *, renamed_favorites: bool = False) -> None:
    """A database as 0.1.0 left it at schema 4: the Portuguese defaults and Portuguese marks."""
    db = core_db.build(path=str(path))
    db.close()
    conn = sqlite3.connect(str(path))
    try:
        conn.execute("UPDATE tabs SET name = 'Tudo novo' WHERE id = 'all-new'")
        fav = "Meus ⭐" if renamed_favorites else "Favoritos"
        conn.execute("UPDATE tabs SET name = ? WHERE id = 'favorites'", (fav,))
        for old in LEGACY:
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
                (f"routine.{old}.mark", "1700000000"),
            )
        conn.execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES ('routine.resumo-pasta.pending', '{}')"
        )
        conn.execute("UPDATE meta SET value = '4' WHERE key = 'schema_version'")
        conn.commit()
    finally:
        conn.close()


def _ensure_tabs(path: Path) -> None:
    from tube_pkg.core import changes as changes_mod
    from tube_pkg.core import tabs as tabs_mod

    db = core_db.build(path=str(path))
    try:
        settings = FakeSettings()
        log = changes_mod.build(db=db, settings=settings)
        tabs_mod.build(db=db, settings=settings, changelog=log).ensure_builtin()
    finally:
        db.close()


def _rows(path: Path, sql: str) -> list[tuple[Any, ...]]:
    conn = sqlite3.connect(str(path))
    try:
        return conn.execute(sql).fetchall()
    finally:
        conn.close()


def test_fresh_builtin_tabs_are_english(tmp_path: Path) -> None:
    path = tmp_path / "fresh.db"
    _ensure_tabs(path)
    names = dict(_rows(path, "SELECT id, name FROM tabs WHERE builtin = 1"))
    assert names == {T.BUILTIN_TAB_ALL_NEW: "All new", T.BUILTIN_TAB_FAVORITES: "Favorites"}
    # display stays translated
    assert lang.tab_name("all-new", "All new", "pt-BR") == "Tudo novo"
    assert lang.tab_name("favorites", "Favorites", "en") == "Favorites"


def test_migration_renames_builtin_tabs(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    _ensure_tabs(path)
    _v4_with_old_names(path, renamed_favorites=True)
    db = core_db.build(path=str(path))  # opening runs the migration
    try:
        assert core_db.schema_version(db) == T.SCHEMA_VERSION >= 5
    finally:
        db.close()
    names = dict(_rows(path, "SELECT id, name FROM tabs WHERE builtin = 1"))
    assert names["all-new"] == "All new"
    assert names["favorites"] == "Meus ⭐", "a name the user changed stays"
    keys = {k for (k,) in _rows(path, "SELECT key FROM meta WHERE key LIKE 'routine.%'")}
    assert keys == {f"routine.{new}.mark" for new in LEGACY.values()} | {
        "routine.folder-digest.pending"
    }
    marks = dict(_rows(path, "SELECT key, value FROM meta WHERE key LIKE 'routine.%.mark'"))
    assert set(marks.values()) == {"1700000000"}, "the marks keep their value"


def test_migration_is_idempotent(tmp_path: Path) -> None:
    path = tmp_path / "twice.db"
    _ensure_tabs(path)
    _v4_with_old_names(path)
    conn = sqlite3.connect(str(path))
    try:
        core_db.migrate_5(conn)
        first = conn.execute("SELECT * FROM meta ORDER BY key").fetchall()
        tabs = conn.execute("SELECT id, name FROM tabs ORDER BY id").fetchall()
        # an old mark written again after the move (a 0.1.0 script still running) never
        # overwrites the newer one
        conn.execute("INSERT INTO meta (key, value) VALUES ('routine.bom-dia.mark', '1')")
        core_db.migrate_5(conn)
        core_db.migrate_5(conn)
        assert conn.execute("SELECT * FROM meta ORDER BY key").fetchall() == first
        assert conn.execute("SELECT id, name FROM tabs ORDER BY id").fetchall() == tabs
    finally:
        conn.close()


# =========================================================================== routines


def test_routine_keys_are_english() -> None:
    assert dict(T.LEGACY_ROUTINE_KEYS) == LEGACY
    assert set(T.ROUTINE_KEYS) == set(LEGACY.values())
    for key in T.ROUTINE_KEYS:
        for token in PT_TOKENS:
            assert token not in catalog.job_name(key).split("-"), key
    assert catalog.job_name("cleanup-monthly") == f"{PLUGIN_ID}-cleanup-monthly"


class UpdatingCron:
    """``cronjob_manage`` fake with ``update`` (name/script by job id), as the real tool."""

    def __init__(self) -> None:
        self.jobs: dict[str, dict[str, Any]] = {}
        self.calls: list[dict[str, Any]] = []

    def add(self, jid: str, **job: Any) -> None:
        self.jobs[jid] = job

    def __call__(self, args: dict[str, Any]) -> str:
        args = dict(args)
        self.calls.append(dict(args))  # a copy: the pops below must not erase the record
        action = args.pop("action", None)
        if action == "list":
            jobs = [{"job_id": jid, **job} for jid, job in self.jobs.items()]
            return json.dumps({"success": True, "jobs": jobs})
        if action == "update":
            jid = args.pop("job_id")
            if jid not in self.jobs:
                return json.dumps({"success": False, "error": "not found"})
            self.jobs[jid].update(args)
            return json.dumps({"success": True, "job": {"job_id": jid, **self.jobs[jid]}})
        if action == "remove":
            return json.dumps({"success": self.jobs.pop(args["job_id"], None) is not None})
        if action == "create":
            jid = f"new{len(self.jobs)}"
            self.jobs[jid] = args
            return json.dumps({"success": True, "job_id": jid})
        return json.dumps({"success": False, "error": action})

    def of(self, action: str) -> list[dict[str, Any]]:
        return [c for c in self.calls if c.get("action") == action]


def _home(tmp_path: Path) -> Path:
    home = (tmp_path / "profiles" / "p1").resolve()
    (home / "plugins").mkdir(parents=True)
    (home / "plugins" / PLUGIN_ID).symlink_to(ROOT / "plugin", target_is_directory=True)
    (home / "scripts").mkdir()
    return home


def _old_shim(home: Path, old: str, script: str) -> Path:
    path = home / "scripts" / f"{PLUGIN_ID}-{old}.py"
    path.write_text(catalog.shim_text(script), encoding="utf-8")
    return path


def _installer(home: Path, cron: UpdatingCron) -> Any:
    ctx = FakeCtx()
    ctx.tool_responses["cronjob_manage"] = cron
    return installer_mod.build(settings=FakeSettings(), ctx=ctx, home=home)


SCRIPTS = {
    "bom-dia": "bom_dia.py",
    "favoritos": "favoritos.py",
    "resumo-pasta": "resumo_pasta.py",
    "faxina-mensal": "faxina_mensal.py",
    "pasta-novos": "pasta_novos.py",
}


def test_routines_rename_existing_jobs(tmp_path: Path) -> None:
    home = _home(tmp_path)
    cron = UpdatingCron()
    for i, (old, script) in enumerate(SCRIPTS.items()):
        cron.add(
            f"j{i}",
            name=f"{PLUGIN_ID}-{old}",
            schedule="0 8 * * *",
            script=f"{PLUGIN_ID}-{old}.py",
            deliver="telegram:42",
            enabled=(old != "favoritos"),  # a paused job stays paused
        )
        _old_shim(home, old, script)
    cron.add("other", name="someone-elses-job", schedule="0 1 * * *")
    inst = _installer(home, cron)

    listed = {r.key: r.installed for r in inst.list(lang="en")}
    assert listed == {new: True for new in LEGACY.values()}
    assert not cron.of("update"), "listing renames nothing (B-02)"
    report = inst.install(lambda q, c: "install", lang="en")
    assert not report.cancelled
    for i, (old, new) in enumerate(LEGACY.items()):
        job = cron.jobs[f"j{i}"]
        assert job["name"] == f"{PLUGIN_ID}-{new}"
        assert job["script"] == f"{PLUGIN_ID}-{new}.py"
        assert job["deliver"] == "telegram:42" and job["schedule"] == "0 8 * * *"
        assert not (home / "scripts" / f"{PLUGIN_ID}-{old}.py").exists()
        assert (home / "scripts" / f"{PLUGIN_ID}-{new}.py").read_text(
            encoding="utf-8"
        ) == catalog.shim_text(SCRIPTS[old])
    assert cron.jobs["j1"]["enabled"] is False
    assert cron.jobs["other"] == {"name": "someone-elses-job", "schedule": "0 1 * * *"}
    assert not cron.of("remove")
    # the only job created is the maintenance one, which 0.1.0 never installed
    assert [c["name"] for c in cron.of("create")] == [f"{PLUGIN_ID}-maintenance"]

    # idempotent: a second pass changes nothing
    updates = len(cron.of("update"))
    inst.list(lang="en")
    inst.install(lambda q, c: "cancel")
    assert len(cron.of("update")) == updates


def test_list_only_reads_the_cron(tmp_path: Path) -> None:
    """B-02: listing never writes a script nor edits a job, even with a 0.1.0 job present."""
    home = _home(tmp_path)
    cron = UpdatingCron()
    cron.add("j0", name=f"{PLUGIN_ID}-bom-dia", script=f"{PLUGIN_ID}-bom-dia.py")
    listed = {r.key: r.installed for r in _installer(home, cron).list(lang="en")}
    assert [c["action"] for c in cron.calls] == ["list"]
    assert list((home / "scripts").iterdir()) == []
    assert cron.jobs["j0"]["name"] == f"{PLUGIN_ID}-bom-dia"
    assert listed["morning-digest"] is True  # the old job still runs it


def test_rename_waits_for_the_confirmation(tmp_path: Path) -> None:
    home = _home(tmp_path)
    cron = UpdatingCron()
    cron.add("j0", name=f"{PLUGIN_ID}-bom-dia", script=f"{PLUGIN_ID}-bom-dia.py")
    old = _old_shim(home, "bom-dia", "bom_dia.py")
    inst = _installer(home, cron)
    questions: list[str] = []

    def refuse(question: str, choices: Any) -> str:
        questions.append(question)
        return "cancel"

    report = inst.install(refuse, keys=["morning-digest"], lang="en")
    assert report.cancelled
    assert "bom-dia" in questions[0] and "morning-digest" in questions[0]
    assert not cron.of("update") and not cron.of("remove") and not cron.of("create")
    assert sorted(p.name for p in (home / "scripts").iterdir()) == [old.name]
    report = inst.install(lambda q, c: "install", keys=["morning-digest"], lang="en")
    assert not report.cancelled
    assert cron.jobs["j0"]["name"] == f"{PLUGIN_ID}-morning-digest"
    assert not old.exists() and (home / "scripts" / f"{PLUGIN_ID}-morning-digest.py").is_file()


def test_rename_drops_a_duplicate_and_keeps_the_new_job(tmp_path: Path) -> None:
    """Old and new job both present (installed again by hand): the old one is removed."""
    home = _home(tmp_path)
    cron = UpdatingCron()
    cron.add("old", name=f"{PLUGIN_ID}-bom-dia", script=f"{PLUGIN_ID}-bom-dia.py")
    cron.add("new", name=f"{PLUGIN_ID}-morning-digest", script=f"{PLUGIN_ID}-morning-digest.py")
    _old_shim(home, "bom-dia", "bom_dia.py")
    (home / "scripts" / f"{PLUGIN_ID}-morning-digest.py").write_text(
        catalog.shim_text("bom_dia.py"), encoding="utf-8"
    )
    _installer(home, cron).install(lambda q, c: "install", keys=["morning-digest"], lang="en")
    assert {j["name"] for j in cron.jobs.values()} == {
        f"{PLUGIN_ID}-morning-digest",
        f"{PLUGIN_ID}-maintenance",
    }
    assert "old" not in cron.jobs
    assert not (home / "scripts" / f"{PLUGIN_ID}-bom-dia.py").exists()


def test_legacy_keys_still_accepted_by_the_installer(tmp_path: Path) -> None:
    home = _home(tmp_path)
    cron = UpdatingCron()
    inst = _installer(home, cron)
    report = inst.install(lambda q, c: "install", keys=["bom-dia"])
    assert report.installed == ("morning-digest",)


def test_unreadable_cron_renames_nothing(tmp_path: Path) -> None:
    home = _home(tmp_path)
    shim = _old_shim(home, "bom-dia", "bom_dia.py")
    ctx = FakeCtx()
    ctx.tool_responses["cronjob_manage"] = lambda args: json.dumps({"success": False})
    installer_mod.build(settings=FakeSettings(), ctx=ctx, home=home).list(lang="en")
    assert shim.is_file(), "without a readable cron the old job may still need its shim"


@pytest.mark.parametrize("old", sorted(LEGACY))
def test_delivery_target_found_under_the_old_job_name(tmp_path: Path, old: str) -> None:
    """Until the installer renames a job, the routine still finds its Telegram target."""
    deliver = importlib.import_module("tube_pkg.routines.deliver")
    home = tmp_path / "h"
    (home / "cron").mkdir(parents=True)
    job = {
        "name": f"{PLUGIN_ID}-{old}",
        "deliver": "origin",
        "origin": {"platform": "telegram", "chat_id": "42"},
    }
    (home / "cron" / "jobs.json").write_text(json.dumps({"jobs": [job]}), encoding="utf-8")
    assert deliver.resolve_target(home, LEGACY[old]) == "telegram:42"


@pytest.mark.parametrize("old", sorted(SCRIPTS))
def test_legacy_scripts_name_their_0_1_0_key(old: str) -> None:
    """V02-F5: each script 0.1.0 shims still run by name says which 0.1.0 key it was (a
    mechanical rename had rewritten the old key into the new one)."""
    path = ROOT / "plugin" / "routines" / SCRIPTS[old]
    doc = ast.get_docstring(ast.parse(path.read_text(encoding="utf-8"))) or ""
    assert doc.splitlines()[0] == f"Routine ``{LEGACY[old]}`` (0.1.0 key: ``{old}``)."
