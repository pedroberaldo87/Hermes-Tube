"""REST id lists have an upper bound (plan C7, U05-F9).

- Reorder lists (``POST /folders/reorder``, ``POST /tabs/reorder``): at most
  ``_common.MAX_REORDER_IDS`` (500), the same cap as the extension's reorder routes.
- Channel selections (``POST /channels/batch``, ``POST /tabs/from-channels``): at most
  ``_common.MAX_CHANNEL_IDS`` (5000, the subscription ceiling of ``ext/sync.MAX_CHANNELS``). The
  Manage screen sends the whole selection as one atomic batch with a single undo, so a library of
  900 channels must still be able to "select all".

One id over the cap → ``invalid`` before any service is touched (wiring spies that fail when
called: nothing is read or written).
"""

from __future__ import annotations

from typing import Any

import pytest

from tube_pkg.api import _common
from tube_pkg.api import channels as api_channels
from tube_pkg.api import tabs as api_tabs
from tube_pkg.api import taxonomy as api_tax
from tube_pkg.ext import sync as ext_sync


class _Untouchable:
    def __getattr__(self, name: str) -> Any:
        raise AssertionError(f"a service was used ({name}) for a request over the id cap")


@pytest.fixture
def untouched(wire: Any) -> None:
    spy = _Untouchable()
    for name in ("taxonomy", "tabs", "channels", "db", "cleanup", "changelog"):
        wire.set(name, spy)


def _ids(n: int) -> list[str]:
    return [f"UC{i:022d}" for i in range(n)]


def _code(env: Any) -> str | None:
    data = env if isinstance(env, dict) else env.__dict__
    error = data.get("error") or {}
    return error.get("code") if isinstance(error, dict) else getattr(error, "code", None)


def test_caps_are_the_documented_numbers() -> None:
    assert _common.MAX_REORDER_IDS == 500
    assert _common.MAX_CHANNEL_IDS == ext_sync.MAX_CHANNELS == 5000


@pytest.mark.parametrize("handler", [api_tax.post_folders_reorder, api_tabs.post_tabs_reorder])
def test_id_lists_capped(untouched: None, handler: Any) -> None:
    env = handler({"ids": _ids(501)}, {})
    assert _code(env) == "invalid"


def test_channel_batch_capped(untouched: None) -> None:
    body = {"op": "favorite", "channel_ids": _ids(5001)}
    assert _code(api_channels.post_channels_batch(body, {})) == "invalid"


def test_tab_from_channels_capped(untouched: None) -> None:
    body = {"name": "Big", "channel_ids": _ids(5001)}
    assert _code(api_tabs.post_tab_from_channels(body, {})) == "invalid"


def test_patch_channel_tag_ids_capped(untouched: None) -> None:
    """V02-F8: ``PATCH /channels/{id}`` ``tag_ids`` has the reorder cap (500), checked before any
    lookup (``set_tags`` looks every id up)."""
    body = {"tag_ids": [f"tag_{i}" for i in range(501)]}
    query = {"id": "UC" + "a" * 22}
    assert _code(api_channels.patch_channel(body, query)) == "invalid"
