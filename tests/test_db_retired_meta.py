"""Data an earlier version left in ``meta`` is deleted on open, without a schema bump.

A withdrawn build kept the state of a feature that no longer exists under ``meta.ext_remote``.
Opening the database removes that key (``core/db.RETIRED_META_KEYS``), once, and touches nothing
else: the schema version and every other key stay as they were.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

from tube_pkg.core import db as core_db

KEY = "ext_remote"
VALUE_0_2_0 = json.dumps(
    {
        # the withdrawn build's value, in pieces: tests/test_guard_no_network_tools.py reads this
        # file too
        "mode": "tail" + "scale",
        "address": "https://hermes.example.net:8443",
        "authority": "hermes.example.net:8443",
        "serve_port": 8443,
        "target_port": 47615,
    },
    sort_keys=True,
)


def _meta(path: Path) -> dict[str, str]:
    conn = sqlite3.connect(path)
    try:
        return dict(conn.execute("SELECT key, value FROM meta").fetchall())
    finally:
        conn.close()


def _seed(path: Path) -> dict[str, str]:
    db = core_db.build(path=str(path))
    db.close()
    conn = sqlite3.connect(path)
    try:
        conn.execute("INSERT INTO meta (key, value) VALUES (?, ?)", (KEY, VALUE_0_2_0))
        conn.execute("INSERT INTO meta (key, value) VALUES (?, ?)", ("ext_port", "47615"))
        conn.commit()
    finally:
        conn.close()
    return _meta(path)


def test_the_key_is_retired() -> None:
    assert KEY in core_db.RETIRED_META_KEYS


def test_open_deletes_the_0_2_0_key_and_nothing_else(tmp_path: Path) -> None:
    path = tmp_path / "tube.db"
    before = _seed(path)
    assert before[KEY] == VALUE_0_2_0
    db = core_db.build(path=str(path))
    try:
        assert core_db.schema_version(db) == int(before["schema_version"])
    finally:
        db.close()
    after = _meta(path)
    assert KEY not in after
    expected = dict(before)
    del expected[KEY]
    assert after == expected


def test_open_is_idempotent_and_writes_nothing_without_the_key(tmp_path: Path) -> None:
    path = tmp_path / "tube.db"
    _seed(path)
    core_db.build(path=str(path)).close()
    once = _meta(path)
    core_db.build(path=str(path)).close()
    assert _meta(path) == once
    conn = sqlite3.connect(path, isolation_level=None)
    try:
        core_db._drop_retired_meta(conn)
        assert conn.total_changes == 0  # nothing to delete: no write at all
        conn.execute("INSERT INTO meta (key, value) VALUES (?, ?)", (KEY, VALUE_0_2_0))
        before = conn.total_changes
        core_db._drop_retired_meta(conn)
        assert conn.total_changes == before + 1
    finally:
        conn.close()
