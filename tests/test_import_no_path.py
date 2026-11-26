"""Plan B9 (U03-F2, U05-F5): ``/import`` and ``/import/mytube`` take ``{data}`` only.

The Desktop reads the backup in the page and sends ``{data}``. A ``path`` field is refused as
``invalid`` (the REST router's bad-request envelope) and no file is opened: an audit-hook spy
records every ``open`` of a file under the test folder, and a ``.json`` symlink to a secret
proves nothing follows the link either.
"""

from __future__ import annotations

import json
import sys
from collections.abc import Iterator, Mapping
from pathlib import Path
from typing import Any

import pytest

from tube_pkg import wiring
from tube_pkg.api import data as api_data
from tube_pkg.core import types as T

_SPY: dict[str, Any] = {"root": None, "opened": []}


def _audit(event: str, args: tuple[Any, ...]) -> None:
    root = _SPY["root"]
    if root is None or event != "open" or not args:
        return
    target = args[0]
    if isinstance(target, (str, bytes, Path)) and str(target).startswith(root):
        _SPY["opened"].append(str(target))


sys.addaudithook(_audit)  # audit hooks cannot be removed; the spy is idle while root is None


@pytest.fixture
def opened(tmp_path: Path) -> Iterator[list[str]]:
    _SPY["root"], _SPY["opened"] = str(tmp_path), []
    try:
        yield _SPY["opened"]
    finally:
        _SPY["root"] = None


class _Data:
    def __init__(self) -> None:
        self.got: list[tuple[str, Mapping[str, Any]]] = []

    def import_json(self, data: Mapping[str, Any]) -> T.DataReport:
        self.got.append(("json", data))
        return T.DataReport()

    def import_mytube(self, data: Mapping[str, Any]) -> T.DataReport:
        self.got.append(("mytube", data))
        return T.DataReport()


@pytest.fixture
def data(monkeypatch: pytest.MonkeyPatch) -> _Data:
    fake = _Data()
    monkeypatch.setattr(wiring, "get_data", lambda: fake)
    monkeypatch.setattr(api_data, "_kick_refresh", lambda: None)
    return fake


ROUTES = (api_data.post_import, api_data.post_import_mytube)


@pytest.mark.parametrize("route", ROUTES, ids=lambda r: r.__name__)
def test_import_rejects_path(route: Any, data: _Data, opened: list[str], tmp_path: Path) -> None:
    backup = tmp_path / "backup.json"
    backup.write_text(json.dumps({"schema_version": 1, "channels": []}), encoding="utf-8")
    secret = tmp_path / "auth.json"
    secret.write_text(json.dumps({"schema_version": 1}), encoding="utf-8")
    link = tmp_path / "x.json"
    link.symlink_to(secret)
    opened.clear()  # the writes above are the test's own

    for raw in (str(backup), str(link), "~/Downloads/mytube-backup.json"):
        env = route({"path": raw}, {})
        assert env["ok"] is False, raw
        assert env["error"]["code"] == "invalid", raw
        assert T.ERROR_HTTP_STATUS[env["error"]["code"]] // 100 == 4  # a client error
    assert opened == [], "a path body must open no file"
    assert data.got == []


@pytest.mark.parametrize("route", ROUTES, ids=lambda r: r.__name__)
def test_import_by_data_still_works(route: Any, data: _Data, opened: list[str]) -> None:
    env = route({"data": {"schema_version": 1, "channels": []}}, {})
    assert env["ok"] is True
    assert len(data.got) == 1
    for body in ({}, None, {"data": [1]}, {"data": {}, "path": "x"}, {"data": {}, "extra": 1}):
        env = route(body, {})
        assert env["ok"] is False and env["error"]["code"] == "invalid", body
    assert opened == []


def test_module_has_no_file_reader() -> None:
    assert not hasattr(api_data, "MAX_IMPORT_BYTES")
    assert "read_text" not in Path(api_data.__file__).read_text(encoding="utf-8")
