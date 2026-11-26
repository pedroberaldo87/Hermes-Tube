"""Real services on a temporary database, for the browser routes (library, actions, preferences).

``BrowserEnv`` builds the real ``ChangeLog``, ``ChannelService``, ``TaxonomyService`` and
``VideoStore`` on a real
SQLite file, plus small stand-ins for what those routes only read (``FeedEngine.new_counts``) or
kick (``Refresher.kick_channel``). ``handler(name)`` binds a handler of ``plugin/ext/library.py``
with exactly the dependencies listed in ``wiring.EXT_HANDLERS`` (= the contract's ``x-deps``), so a
test never feeds a handler something the real server would not.

``serve()`` starts the real extension server (``_server.ensure_server``) on a free port block with
those handlers and a ``FakeDeviceAuth``; the other handlers are inert stand-ins.
"""

from __future__ import annotations

import dataclasses
import functools
import json
import random
import socket
import sqlite3
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from fakes import FakeDeviceAuth, FakeSettings

from tube_pkg import wiring
from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import changes as CG
from tube_pkg.core import channels as CH
from tube_pkg.core import db as core_db
from tube_pkg.core import refresh as RF
from tube_pkg.core import taxonomy as TX
from tube_pkg.core import types as T
from tube_pkg.ext import _mount, _server
from tube_pkg.ext import library as LIB

EXT_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
OTHER_ORIGIN = "chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba"

UC_A = "UCaaaaaaaaaaaaaaaaaaaaaa"
UC_B = "UCbbbbbbbbbbbbbbbbbbbbbb"
UC_EX = "UCexexexexexexexexexexex"
UC_NEW = "UCnewnewnewnewnewnewnewn"


class Clock:
    """Manual clock (``tick`` moves it)."""

    def __init__(self, t: int = 1_762_700_000) -> None:
        self.t = t

    def now(self) -> int:
        return self.t

    def tick(self, seconds: int = 1) -> int:
        self.t += seconds
        return self.t


class Settings:
    def get(self, key: str, default: Any = None) -> Any:
        return T.SETTINGS_DEFAULTS.get(key, default)

    def set(self, key: str, value: Any) -> None:  # pragma: no cover - never called here
        raise AssertionError("no settings writes in the browser routes")

    def snapshot(self) -> T.SettingsSnapshot:
        return T.SettingsSnapshot()


class StubYouTube:
    """Resolves only the channels in ``known`` (``@handle`` or id); anything else fails."""

    def __init__(self) -> None:
        self.known: dict[str, T.ChannelInfo] = {}
        self.calls: list[str] = []

    def add(self, channel_id: str, title: str, handle: str | None = None) -> None:
        info = T.ChannelInfo(
            id=channel_id,
            title=title,
            handle=handle,
            url=f"https://www.youtube.com/channel/{channel_id}",
        )
        self.known[channel_id] = info
        if handle:
            self.known[handle.lower()] = info

    def resolve_channel(self, url_or_handle: str) -> T.ChannelInfo:
        self.calls.append(url_or_handle)
        key = url_or_handle.strip().rsplit("/", 1)[-1].lower()
        for candidate in (url_or_handle.strip(), key):
            if candidate in self.known:
                return self.known[candidate]
        raise T.YouTubeError(f"channel not found: {url_or_handle}")

    def __getattr__(self, name: str) -> Any:  # pragma: no cover - any other call is a bug here
        raise AssertionError(f"no network in this test ({name})")


class StubFeed:
    """``FeedEngine`` reduced to ``new_counts`` (what the library routes read)."""

    def __init__(self) -> None:
        self.counts = T.NewCounts()

    def new_counts(self, **_kw: Any) -> T.NewCounts:
        return self.counts


class StubRefresher:
    def __init__(self) -> None:
        self.kicks: list[str] = []

    def kick_channel(self, channel_id: str) -> None:
        self.kicks.append(channel_id)

    def kick_if_due(self) -> None:
        return None


class LockableDb:
    """``Db`` proxy that answers ``database is locked`` while ``fail`` says so (per statement)."""

    def __init__(self, inner: Any) -> None:
        self.inner = inner
        self.fail: Callable[[str], bool] = lambda _sql: False

    @property
    def path(self) -> str:
        return self.inner.path

    def _check(self, sql: str) -> None:
        if self.fail(sql):
            raise sqlite3.OperationalError("database is locked")

    def query(self, sql: str, params: Any = ()) -> Any:
        self._check(sql)
        return self.inner.query(sql, params)

    def query_one(self, sql: str, params: Any = ()) -> Any:
        self._check(sql)
        return self.inner.query_one(sql, params)

    def execute(self, sql: str, params: Any = ()) -> Any:
        self._check(sql)
        return self.inner.execute(sql, params)

    def executemany(self, sql: str, seq: Any) -> int:
        self._check(sql)
        return self.inner.executemany(sql, seq)

    def transaction(self) -> Any:
        self._check("BEGIN")
        return self.inner.transaction()

    def close(self) -> None:
        self.inner.close()


@dataclasses.dataclass
class BrowserEnv:
    db: Any
    clock: Clock
    youtube: StubYouTube
    changelog: Any
    channels: Any
    taxonomy: Any
    feed: StubFeed
    refresher: StubRefresher
    device: T.Device
    video_store: Any = None

    @property
    def deps(self) -> dict[str, Any]:
        return {
            "db": self.db,
            "clock": self.clock,
            "changelog": self.changelog,
            "channels": self.channels,
            "taxonomy": self.taxonomy,
            "feed": self.feed,
            "refresher": self.refresher,
            "video_store": self.video_store,
        }

    def handler(self, name: str) -> Callable[..., T.Envelope]:
        spec = next(s for s in wiring.EXT_HANDLERS if s.handler == name)
        fn = wiring.resolve_handler(spec.module, spec.handler)
        return functools.partial(fn, **{d: self.deps[d] for d in spec.deps})

    def call(
        self,
        name: str,
        body: Mapping[str, Any] | None = None,
        query: Mapping[str, str] | None = None,
        *,
        device: T.Device | None = None,
    ) -> dict[str, Any]:
        env = self.handler(name)(device or self.device, body, dict(query or {}))
        return T.to_jsonable(env)

    # ------------------------------------------------------------------ seeding

    def channel(
        self,
        channel_id: str,
        title: str,
        *,
        relation: T.Relation = T.Relation.subscribed,
        folder_id: str | None = None,
        favorite: bool = False,
        handle: str | None = None,
    ) -> T.Channel:
        """Insert a channel straight into ``channels`` (seed data, no history)."""
        self.db.execute(
            "INSERT INTO channels (id, handle, title, relation, folder_id, favorite, muted, source,"
            " added_at, unsubscribed_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, 'extension', ?,"
            " ?, ?)",
            (
                channel_id,
                handle,
                title,
                relation.value,
                folder_id,
                int(favorite),
                self.clock.now(),
                self.clock.now() if relation is T.Relation.ex else None,
                self.clock.now(),
            ),
        )
        return self.channels.get(channel_id)

    def seed(self) -> dict[str, str]:
        """Tech (⭐) > AI, Music; three channels; one ``ex``. Recorded as the Desktop (user)."""
        tech = self.taxonomy.create_folder("Tech")
        ai = self.taxonomy.create_folder("AI", parent_id=tech.id)
        music = self.taxonomy.create_folder("Music")
        self.taxonomy.update_folder(tech.id, favorite=True)
        self.channel(UC_A, "Alpha", folder_id=ai.id, favorite=True, handle="@alpha")
        self.channel(UC_B, "Beta", relation=T.Relation.followed)
        self.channel(UC_EX, "Gone", relation=T.Relation.ex)
        return {"tech": tech.id, "ai": ai.id, "music": music.id}

    def snapshot(self) -> dict[str, Any]:
        """Everything the browser must never change, read straight from the tables."""
        return {
            "queue": self.db.query("SELECT * FROM unsub_queue ORDER BY id"),
            "candidates": self.db.query("SELECT * FROM cleanup_candidates ORDER BY channel_id"),
            "relations": {
                r["id"]: r["relation"]
                for r in self.db.query("SELECT id, relation FROM channels ORDER BY id")
            },
            "unsubscribed_at": {
                r["id"]: r["unsubscribed_at"]
                for r in self.db.query("SELECT id, unsubscribed_at FROM channels ORDER BY id")
            },
            "folders": {
                r["id"]: (r["name"], r["parent_id"])
                for r in self.db.query("SELECT id, name, parent_id FROM folders ORDER BY id")
            },
            "channel_rows": {
                r["id"]: (r["title"], r["muted"], r["ai_note"], r["handle"])
                for r in self.db.query(
                    "SELECT id, title, muted, ai_note, handle FROM channels ORDER BY id"
                )
            },
            "tags": self.db.query("SELECT * FROM channel_tags ORDER BY channel_id, tag_id"),
        }


def make_env(tmp_path: Path, *, db: Any = None) -> BrowserEnv:
    real = db if db is not None else core_db.build(path=str(tmp_path / "tube.db"))
    clock = Clock()
    settings = Settings()
    youtube = StubYouTube()
    changelog = CG.build(db=real, settings=settings, clock=clock)
    channels = CH.build(
        db=real, settings=settings, youtube=youtube, changelog=changelog, clock=clock
    )
    taxonomy = TX.build(
        db=real, settings=settings, channels=channels, changelog=changelog, clock=clock
    )
    return BrowserEnv(
        db=real,
        clock=clock,
        youtube=youtube,
        changelog=changelog,
        channels=channels,
        taxonomy=taxonomy,
        feed=StubFeed(),
        refresher=StubRefresher(),
        device=T.Device(id="dev-1", name="Chrome", created_at=clock.now()),
        video_store=RF.build_video_store(db=real, settings=settings, clock=clock),
    )


# --------------------------------------------------------------------------- real server


def _free_block(span: int) -> int:
    rng = random.Random()
    for _ in range(300):
        base = rng.randrange(20000, 40000 - span)
        ok = True
        for port in range(base, base + span):
            with socket.socket() as s:
                try:
                    s.bind(("127.0.0.1", port))
                except OSError:
                    ok = False
                    break
        if ok:
            return base
    raise RuntimeError("no free port block")


def library_handlers() -> list[str]:
    """``ExtHandlers`` fields served by ``plugin/ext/library.py``."""
    return [s.handler for s in wiring.EXT_HANDLERS if s.module == LIB.__name__]


@dataclasses.dataclass
class Served:
    port: int
    devices: FakeDeviceAuth
    token: str
    pinned_token: str
    calls: list[str]

    def request(
        self,
        method: str,
        path: str,
        body: Any = None,
        *,
        token: str | None = None,
        origin: str | None = EXT_ORIGIN,
        auth: bool = True,
    ) -> tuple[int, dict[str, Any]]:
        headers = {"Content-Type": "application/json"}
        if origin is not None:
            headers["Origin"] = origin
        if auth:
            headers["Authorization"] = f"Bearer {token or self.token}"
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", method=method, data=data, headers=headers
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read() or b"{}")


@contextmanager
def serve(env: BrowserEnv, tmp_path: Path) -> Iterator[Served]:
    devices = FakeDeviceAuth()
    plain = devices.add_device("Chrome")
    pinned = devices.add_device("Pinned")
    devices.devices[pinned.id] = dataclasses.replace(pinned, origin=EXT_ORIGIN)
    calls: list[str] = []
    real = set(library_handlers())

    def inert(name: str) -> Callable[..., T.Envelope]:
        def handler(device: Any, body: Any, query: Any) -> T.Envelope:
            calls.append(name)
            return {"ok": True, "data": {}}

        return handler

    fields: dict[str, Any] = {}
    for f in dataclasses.fields(_mount.ExtHandlers):
        if f.name == "authenticate":
            continue
        if f.name in real:
            bound = env.handler(f.name)

            def traced(device: Any, body: Any, query: Any, _fn=bound, _name=f.name) -> Any:
                calls.append(_name)
                return _fn(device, body, query)

            fields[f.name] = traced
        else:
            fields[f.name] = inert(f.name)
    fields["authenticate"] = _mount.bearer_authenticator(devices)
    data_dir = tmp_path / "home" / "plugin-data" / PLUGIN_ID
    data_dir.mkdir(parents=True, exist_ok=True)
    span = 3
    port = _server.ensure_server(
        db=env.db,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=_mount.ExtHandlers(**fields),
        port_base=_free_block(span),
        port_span=span,
    )
    assert port is not None
    try:
        yield Served(
            port=port,
            devices=devices,
            token=f"tok-{plain.id}",
            pinned_token=f"tok-{pinned.id}",
            calls=calls,
        )
    finally:
        _server.stop_local(data_dir)
