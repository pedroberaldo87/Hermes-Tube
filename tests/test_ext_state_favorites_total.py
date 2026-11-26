"""``ExtState.favorites_new_total``: the bar's top count when "Only favorites" is on.

New videos counted once each, from the union of the channels inside the ⭐ folders (with their
subfolders) and the ⭐ channels, by the same rules as ``new_total`` (``FeedEngine.new_counts``). A
⭐ channel inside a ⭐ folder is not counted twice.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from _browser_env import BrowserEnv, Settings, make_env

from tube_pkg.core import sync as SY
from tube_pkg.core import types as T
from tube_pkg.ext import state as ext_state

UC_T1 = "UCt1t1t1t1t1t1t1t1t1t1t1"  # in ⭐ Tech
UC_TF = "UCtftftftftftftftftftftf"  # ⭐ channel in ⭐ Tech
UC_AI = "UCaiaiaiaiaiaiaiaiaiaiai"  # in AI, a subfolder of ⭐ Tech
UC_MF = "UCmfmfmfmfmfmfmfmfmfmfmf"  # ⭐ channel in Music (not a ⭐ folder)
UC_M = "UCmmmmmmmmmmmmmmmmmmmmmm"  # plain channel in Music
UC_UF = "UCufufufufufufufufufufuf"  # ⭐ channel without a folder
UC_U = "UCuuuuuuuuuuuuuuuuuuuuuu"  # plain channel without a folder


class _Quiet:
    """Stand-ins for what ``SyncIngest.ext_state`` reads besides channels and folders."""

    def __init__(self) -> None:
        self.counts = T.NewCounts()

    def kick_if_due(self) -> None:
        return None

    def new_counts(self, **_kw: Any) -> T.NewCounts:
        return self.counts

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


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


def _sync(env: BrowserEnv, quiet: _Quiet) -> T.SyncIngest:
    return SY.build(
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


def _library(env: BrowserEnv) -> dict[str, str]:
    tech = env.taxonomy.create_folder("Tech")
    ai = env.taxonomy.create_folder("AI", parent_id=tech.id)
    music = env.taxonomy.create_folder("Music")
    env.taxonomy.update_folder(tech.id, favorite=True)
    env.channel(UC_T1, "T1", folder_id=tech.id)
    env.channel(UC_TF, "TF", folder_id=tech.id, favorite=True)
    env.channel(UC_AI, "AI one", folder_id=ai.id)
    env.channel(UC_MF, "MF", folder_id=music.id, favorite=True)
    env.channel(UC_M, "M", folder_id=music.id)
    env.channel(UC_UF, "UF", favorite=True)
    env.channel(UC_U, "U")
    return {"tech": tech.id, "ai": ai.id, "music": music.id}


def _counts(by_channel: dict[str, int]) -> T.NewCounts:
    return T.NewCounts(total=sum(by_channel.values()), by_channel=by_channel)


def test_a_star_channel_inside_a_star_folder_counts_once(env: BrowserEnv) -> None:
    _library(env)
    quiet = _Quiet()
    quiet.counts = _counts({UC_T1: 2, UC_TF: 2})  # the case seen: folder 4, star channel 2
    state = _sync(env, quiet).ext_state("dev-1")
    assert state.new_total == 4
    assert state.favorites_new_total == 4


def test_the_union_of_star_folders_subfolders_and_star_channels(env: BrowserEnv) -> None:
    _library(env)
    quiet = _Quiet()
    quiet.counts = _counts({UC_T1: 2, UC_TF: 2, UC_AI: 1, UC_MF: 3, UC_M: 5, UC_UF: 1, UC_U: 7})
    state = _sync(env, quiet).ext_state("dev-1")
    assert state.new_total == 21
    assert state.favorites_new_total == 2 + 2 + 1 + 3 + 1


def test_no_favorites_means_zero(env: BrowserEnv) -> None:
    env.channel(UC_U, "U")
    quiet = _Quiet()
    quiet.counts = _counts({UC_U: 3})
    state = _sync(env, quiet).ext_state("dev-1")
    assert (state.new_total, state.favorites_new_total) == (3, 0)


def test_a_star_folder_with_a_cycle_written_from_outside_still_counts(env: BrowserEnv) -> None:
    ids = _library(env)
    # AI ↔ Tech form a loop (not possible through the services)
    env.db.execute("UPDATE folders SET parent_id = ? WHERE id = ?", (ids["ai"], ids["tech"]))
    quiet = _Quiet()
    quiet.counts = _counts({UC_T1: 2, UC_AI: 1})
    assert _sync(env, quiet).ext_state("dev-1").favorites_new_total == 3


def test_the_state_route_carries_it(env: BrowserEnv) -> None:
    _library(env)
    quiet = _Quiet()
    quiet.counts = _counts({UC_T1: 2, UC_TF: 2, UC_M: 5})
    env_out = ext_state.get_state(
        env.device, None, {}, sync=_sync(env, quiet), taxonomy=env.taxonomy, db=env.db
    )
    data = T.to_jsonable(env_out)["data"]
    assert (data["new_total"], data["favorites_new_total"]) == (9, 4)


def test_the_field_is_additive() -> None:
    state = T.ExtState(0, (), (), 0, 0, True, False, False, False, False)
    assert state.favorites_new_total == 0
