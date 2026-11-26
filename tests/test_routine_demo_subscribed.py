"""A demo channel that is already a real subscription is the person's channel for the routines.

Databases written by older code can hold ``source='demo'`` with ``relation='subscribed'`` until
the next sync converts the row. For the Telegram routines a demo channel is ``source='demo'``
**and not subscribed**: the subscribed one is mentioned and counted like any other.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from test_routine_covers import _home
from test_routine_hardening import TG_KEYS, _demo, _exec, _go, _total
from test_routines import _seed


@pytest.fixture(autouse=True)
def _offline(monkeypatch: pytest.MonkeyPatch) -> None:
    from tube_pkg.routines import cover, deliver

    monkeypatch.setenv(deliver.DISABLE_ENV, "1")
    monkeypatch.setenv(cover.DISABLE_ENV, "1")


def test_subscribed_demo_channel_still_reaches_every_routine(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    base_home = _home(tmp_path, "base")
    _seed(base_home)
    baseline = {k: _go(monkeypatch, capsys, base_home, k) for k in TG_KEYS}

    home = _home(tmp_path, "old")
    seeded = _seed(home)
    ids = (seeded.channels["fireship"], seeded.channels["nerdologia"])
    # the state older code left behind: still marked as demo, but a real subscription
    _exec(home, "UPDATE channels SET source = 'demo' WHERE id IN (?, ?)", ids)
    assert {r for r in _rows(home, ids)} == {("demo", "subscribed")}
    outs = {k: _go(monkeypatch, capsys, home, k) for k in TG_KEYS}

    assert "Fireship" in outs["favorites-alert"] and "Fireship" in outs["morning-digest"]
    assert "Fireship" in outs["folder-digest"]
    assert "Nerdologia" in outs["new-without-folder"]
    assert _total(outs["morning-digest"]) == _total(baseline["morning-digest"])
    star = re.search(r"⭐ Fireship: (\d+)", outs["morning-digest"])
    assert star and star.group(0) in baseline["morning-digest"]
    assert _tabs(outs["morning-digest"]) == _tabs(baseline["morning-digest"])


def test_followed_demo_channel_stays_out(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    seeded = _seed(home)
    _demo(home, seeded.channels["fireship"])
    for key in TG_KEYS:
        assert "Fireship" not in _go(monkeypatch, capsys, home, key), key


def _rows(home: Path, ids: tuple[str, ...]) -> list[tuple[str, str]]:
    from test_routines import _sql

    return [
        (r[0], r[1])
        for r in _sql(home, "SELECT source, relation FROM channels WHERE id IN (?, ?)", ids)
    ]


def _tabs(out: str) -> str:
    match = re.search(r"^Tabs: .*$", out, re.M)
    return match.group(0) if match else ""
