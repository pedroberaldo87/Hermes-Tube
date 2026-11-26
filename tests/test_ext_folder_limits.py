"""A very deep or very large folder tree never breaks the bar, and the browser cannot build one.

- ``GET /ext/library`` (and the feed's folder order) walk the tree without recursion: a chain of
  more folders than Python's recursion limit still answers, parents before children;
- ``POST /ext/folders`` refuses a folder deeper than ``MAX_FOLDER_DEPTH`` levels (``invalid``)
  or past ``MAX_FOLDERS`` folders in the library (``conflict``); nothing is written.
"""

from __future__ import annotations

import sys
import types
from pathlib import Path
from typing import Any

import pytest
from _browser_env import UC_A, BrowserEnv, make_env

from tube_pkg.core import feed as core_feed
from tube_pkg.ext import library as LIB


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


def _chain(env: BrowserEnv, n: int, *, prefix: str = "d") -> list[str]:
    """*n* nested folders written straight to the table (seed data, no limits)."""
    ids = []
    parent = None
    for i in range(n):
        fid = f"f_{prefix}{i:05d}"
        env.db.execute(
            "INSERT INTO folders (id, name, parent_id, sort, created_at) VALUES (?, ?, ?, 0, 1)",
            (fid, f"{prefix} {i}", parent),
        )
        ids.append(fid)
        parent = fid
    return ids


def _ok(out: dict[str, Any]) -> Any:
    assert out["ok"] is True, out
    return out["data"]


def test_library_answers_with_a_chain_deeper_than_the_recursion_limit(env: BrowserEnv) -> None:
    depth = sys.getrecursionlimit() + 100
    ids = _chain(env, depth)
    data = _ok(env.call("get_library"))
    assert [f["folder_id"] for f in data["folders"]] == ids


def test_library_still_lists_a_cycle_written_from_outside(env: BrowserEnv) -> None:
    a, b = _chain(env, 2, prefix="c")
    env.db.execute("UPDATE folders SET parent_id = ? WHERE id = ?", (b, a))
    data = _ok(env.call("get_library"))
    assert sorted(f["folder_id"] for f in data["folders"]) == sorted([a, b])


def test_feed_folder_order_has_no_recursion_limit() -> None:
    depth = sys.getrecursionlimit() + 100
    ids = [f"f{i}" for i in range(depth)]
    children: dict[Any, tuple[str, ...]] = {None: (ids[0],)}
    for parent, child in zip(ids, ids[1:], strict=False):
        children[parent] = (child,)
    snap = types.SimpleNamespace(children=children, folder_names={i: i for i in ids})
    ranks = core_feed._folder_ranks(snap)  # type: ignore[arg-type]
    assert [fid for fid, _ in sorted(ranks.items(), key=lambda kv: kv[1])] == ids


def test_feed_folder_order_is_depth_first_with_siblings_in_order() -> None:
    children: dict[Any, tuple[str, ...]] = {
        None: ("a", "b"),
        "a": ("a1", "a2"),
        "a1": ("a11",),
        "b": ("b1",),
    }
    names = {k: k for k in ("a", "b", "a1", "a2", "a11", "b1", "orphan")}
    snap = types.SimpleNamespace(children=children, folder_names=names)
    ranks = core_feed._folder_ranks(snap)  # type: ignore[arg-type]
    order = [fid for fid, _ in sorted(ranks.items(), key=lambda kv: kv[1])]
    assert order == ["a", "a1", "a11", "a2", "b", "b1", "orphan"]


def test_the_browser_cannot_nest_folders_past_the_limit(env: BrowserEnv) -> None:
    chain = _chain(env, LIB.MAX_FOLDER_DEPTH)
    before = env.db.query("SELECT COUNT(*) AS n FROM folders")[0]["n"]
    out = env.call("create_folder", {"name": "Too deep", "parent_id": chain[-1]})
    assert out["ok"] is False and out["error"]["code"] == "invalid", out
    assert out["error"]["details"]["field"] == "parent_id"
    assert env.db.query("SELECT COUNT(*) AS n FROM folders")[0]["n"] == before
    # one level up is still fine: the new folder is exactly at the limit
    _ok(env.call("create_folder", {"name": "Deepest", "parent_id": chain[-2]}))


def test_the_browser_cannot_create_folders_past_the_total(env: BrowserEnv) -> None:
    env.channel(UC_A, "Alpha")
    env.db.executemany(
        "INSERT INTO folders (id, name, parent_id, sort, created_at) VALUES (?, ?, NULL, ?, 1)",
        [(f"f_n{i:04d}", f"n {i}", i) for i in range(LIB.MAX_FOLDERS)],
    )
    out = env.call("create_folder", {"name": "One more", "channel_id": UC_A})
    assert out["ok"] is False and out["error"]["code"] == "conflict", out
    assert env.db.query("SELECT COUNT(*) AS n FROM folders")[0]["n"] == LIB.MAX_FOLDERS
    assert env.channels.get(UC_A).folder_id is None
    # the Desktop is not limited by the browser's ceiling
    env.taxonomy.create_folder("Desktop folder")


def test_limits_are_the_documented_ones() -> None:
    assert (LIB.MAX_FOLDER_DEPTH, LIB.MAX_FOLDERS) == (10, 500)
