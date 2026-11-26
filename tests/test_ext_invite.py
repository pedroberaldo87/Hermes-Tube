"""The extension's single-use invitation and its update in place, on the Hermes side.

- ``core/ext_invite``: issue (256-bit ticket, only its hash stored, 30 minutes), exchange for the
  same device and token the code creates (origin pinned), single use, expiry, a new invitation
  replacing the previous one, named refusals;
- ``POST /pair/invite`` through the real extension server (``Origin`` required, error codes and
  HTTP status from the contract);
- the folder (``POST /extension/setup``) carries a new invitation, whose address is loopback or
  none: any other address is refused before a ticket is minted;
- the package never leaves through the extension's own server without a token;
- ``GET /ext/package``: the list of files with ``sha256`` matches the bundled build, has the
  marker, never the invitation, the manifest last; malicious paths are refused;
- ``ExtState.extension_version``.
"""

from __future__ import annotations

import base64
import dataclasses
import functools
import hashlib
import http.client
import importlib.util
import json
import random
import socket
import sys
import time
import types
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeClock, FakeSettings

from tube_pkg._id import PLUGIN_ID
from tube_pkg.api import extension as api_ext
from tube_pkg.core import db as core_db
from tube_pkg.core import devices as DV
from tube_pkg.core import ext_invite as INV
from tube_pkg.core import extension_setup as ES
from tube_pkg.core import types as T
from tube_pkg.ext import _mount, _server
from tube_pkg.ext import package as ext_package
from tube_pkg.ext import pair as ext_pair

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
LOOPBACK = "127.0.0.1"


def _load_gen() -> types.ModuleType:
    name = "_gen_types_invite"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GEN = _load_gen()
CONTRACT = GEN.load_contract(ROOT)
OPS = {(op.method, op.path): op for op in GEN.iter_operations(CONTRACT)}


@pytest.fixture
def rdb(tmp_path: Path) -> Iterator[Any]:
    db = core_db.build(path=str(tmp_path / "invite.db"))
    yield db
    db.close()


@pytest.fixture
def auth(rdb: Any, clock: FakeClock) -> DV.DeviceAuthImpl:
    return DV.build(db=rdb, settings=FakeSettings(), clock=clock)


def _dump(rdb: Any) -> str:
    out = []
    for t in rdb.query("SELECT name FROM sqlite_master WHERE type = 'table'"):
        for row in rdb.query(f'SELECT * FROM "{t["name"]}"'):
            out.append(json.dumps([str(row[k]) for k in row.keys()]))
    return "\n".join(out)


# --------------------------------------------------------------------------- issue and exchange


def test_issue_gives_a_strong_ticket_and_keeps_only_its_hash(rdb: Any) -> None:
    inv = INV.issue(rdb, address="http://127.0.0.1:47615", now=1_000)
    assert inv.ticket.startswith("inv_") and INV.valid_ticket(inv.ticket)
    assert len(base64.urlsafe_b64decode(inv.ticket[4:] + "=")) * 8 >= 128
    assert inv.expires_at == 1_000 + INV.INVITE_TTL_S
    assert INV.INVITE_TTL_S == 1800
    dump = _dump(rdb)
    assert inv.ticket not in dump and inv.ticket[4:] not in dump
    assert INV.ticket_hash(inv.ticket) in dump
    body = json.loads(inv.file_bytes())
    assert body["kind"] == "extension-invite" and body["v"] == 1
    assert body["invite"] == inv.ticket and body["address"] == "http://127.0.0.1:47615"
    assert body["expires_at"] == inv.expires_at and body["created_by"] == PLUGIN_ID
    assert INV.INVITE_NAME == f"{PLUGIN_ID}-invite.json"
    other = INV.issue(rdb, address=None, now=1_000)
    assert other.ticket != inv.ticket


def test_exchange_creates_the_same_device_and_token_as_the_code(rdb: Any, auth: Any) -> None:
    inv = INV.issue(rdb, address=None, now=1_000)
    paired = INV.redeem(rdb, inv.ticket, name="Chrome  —  macOS", origin=ORIGIN, now=1_010)
    assert paired.token.startswith(DV.TOKEN_PREFIX)
    assert paired.device.origin == ORIGIN and paired.device.name == "Chrome — macOS"
    assert paired.device.id.startswith("dev_")
    # the token works like one from the code: verify, the origin pinned, listed
    seen = auth.verify(paired.token)
    assert seen.id == paired.device.id and seen.origin == ORIGIN
    assert [d.id for d in auth.list()] == [paired.device.id]
    assert paired.token not in _dump(rdb)
    # and the code path still works next to it
    code = auth.start_pairing()
    assert auth.complete_pairing(code.code, "Other", origin=ORIGIN).device.id != paired.device.id


def test_single_use(rdb: Any) -> None:
    inv = INV.issue(rdb, address=None, now=1_000)
    INV.redeem(rdb, inv.ticket, name="Chrome", origin=ORIGIN, now=1_001)
    with pytest.raises(INV.InviteRefused) as err:
        INV.redeem(rdb, inv.ticket, name="Chrome", origin=ORIGIN, now=1_002)
    assert err.value.reason == "used" and err.value.code == "invite_refused"
    assert len(rdb.query("SELECT id FROM devices")) == 1


def test_expiry(rdb: Any) -> None:
    inv = INV.issue(rdb, address=None, now=1_000)
    with pytest.raises(INV.InviteRefused) as err:
        INV.redeem(rdb, inv.ticket, name="Chrome", origin=ORIGIN, now=1_000 + INV.INVITE_TTL_S)
    assert err.value.reason == "expired"
    # still expired the second time (never "unknown"), and nothing was created
    with pytest.raises(INV.InviteRefused) as again:
        INV.redeem(rdb, inv.ticket, name="Chrome", origin=ORIGIN, now=1_000)
    assert again.value.reason == "expired"
    assert rdb.query("SELECT id FROM devices") == []
    assert INV.open_invite(rdb, 1_000) is None


def test_a_new_invitation_replaces_the_unused_one(rdb: Any) -> None:
    first = INV.issue(rdb, address=None, now=1_000)
    second = INV.issue(rdb, address=None, now=1_100)
    with pytest.raises(INV.InviteRefused) as err:
        INV.redeem(rdb, first.ticket, name="Chrome", origin=ORIGIN, now=1_200)
    assert err.value.reason == "replaced"
    assert INV.redeem(rdb, second.ticket, name="Chrome", origin=ORIGIN, now=1_200).token
    assert INV.open_invite(rdb, 1_200) is None


def test_unknown_and_malformed_tickets(rdb: Any) -> None:
    INV.issue(rdb, address=None, now=1_000)
    for bad in ("inv_" + "A" * 43, "inv_short", "", None, 42, "x" * 300, "tok_" + "A" * 43):
        with pytest.raises(INV.InviteRefused) as err:
            INV.redeem(rdb, bad, name="Chrome", origin=ORIGIN, now=1_001)
        assert err.value.reason == "unknown", bad
    assert rdb.query("SELECT id FROM devices") == []
    with pytest.raises(ValueError):
        INV.InviteRefused("bogus")


def test_closed_history_is_bounded(rdb: Any) -> None:
    for i in range(INV.CLOSED_KEPT + 10):
        INV.issue(rdb, address=None, now=1_000 + i)
    row = rdb.query_one("SELECT value FROM meta WHERE key = ?", (INV.META_INVITE,))
    data = json.loads(row["value"])
    assert len(data["closed"]) == INV.CLOSED_KEPT
    assert all(set(c) == {"hash", "state", "at"} for c in data["closed"])


# --------------------------------------------------------------------------- the ext handler


def test_handler_pins_the_origin_and_names_refusals(rdb: Any, auth: Any, clock: FakeClock) -> None:
    inv = INV.issue(rdb, address=None, now=int(clock.now()))
    call = functools.partial(ext_pair.pair_invite, None, db=rdb, devices=auth)
    for body in (
        None,
        {},
        {"invite": inv.ticket},
        {"name": "x"},
        {"invite": 3, "name": "x"},
        {"invite": inv.ticket, "name": "x", "code": "123456"},
    ):
        env = call(body, {_mount.ORIGIN_QUERY_KEY: ORIGIN, _mount.PEER_QUERY_KEY: LOOPBACK})
        assert env["ok"] is False and env["error"]["code"] == "invalid", body
    env = call(
        {"invite": inv.ticket, "name": "Chrome — macOS"},
        {_mount.ORIGIN_QUERY_KEY: ORIGIN, _mount.PEER_QUERY_KEY: LOOPBACK},
    )
    assert env["ok"] is True, env
    assert env["data"]["device"]["origin"] == ORIGIN
    env = call(
        {"invite": inv.ticket, "name": "Chrome — macOS"},
        {_mount.ORIGIN_QUERY_KEY: ORIGIN, _mount.PEER_QUERY_KEY: LOOPBACK},
    )
    assert env["error"] == {
        "code": "invite_refused",
        "message": "this invitation was already used; pair with the code",
        "reason": "used",
    }
    assert T.ERROR_HTTP_STATUS["invite_refused"] == 400


# --------------------------------------------------------------------------- through the server


def _free_block(span: int = 3) -> int:
    rng = random.Random()
    for _ in range(300):
        p = rng.randrange(20000, 40000 - span)
        ok = True
        for q in range(p, p + span):
            s = socket.socket()
            try:
                s.bind(("127.0.0.1", q))
            except OSError:
                ok = False
            finally:
                s.close()
        if ok:
            return p
    raise RuntimeError("no free port block")


def _http(
    port: int,
    method: str,
    path: str,
    *,
    body: Any = None,
    origin: str | None = ORIGIN,
    token: str | None = None,
) -> tuple[int, dict[str, Any] | None]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    headers = {"Host": f"127.0.0.1:{port}"}
    if origin:
        headers["Origin"] = origin
    if token:
        headers["Authorization"] = f"Bearer {token}"
    raw = None
    if body is not None:
        raw = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    try:
        conn.request(method, path, body=raw, headers=headers)
        resp = conn.getresponse()
        data = resp.read()
        try:
            return resp.status, json.loads(data)
        except ValueError:
            return resp.status, None
    finally:
        conn.close()


@pytest.fixture
def server(rdb: Any, auth: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[int]:
    from tube_pkg import wiring

    settings = FakeSettings()
    monkeypatch.setattr(wiring, "get_devices", lambda: auth)
    handlers = wiring.ext_handlers(db=rdb, settings=settings)
    handlers = dataclasses.replace(
        handlers,
        authenticate=functools.partial(sys.modules["tube_pkg.ext.auth"].authenticate, devices=auth),
        pair_invite=functools.partial(ext_pair.pair_invite, db=rdb, devices=auth),
    )
    data_dir = tmp_path / "plugin-data"
    port = _server.ensure_server(
        db=rdb,
        settings=settings,
        data_dir=data_dir,
        handlers=handlers,
        port_base=_free_block(),
        port_span=3,
    )
    assert port is not None
    try:
        yield port
    finally:
        _server.stop_local(data_dir)
        wiring.reset()


def test_exchange_through_the_server(server: int, rdb: Any, clock: FakeClock) -> None:
    port = server
    inv = INV.issue(rdb, address=f"http://127.0.0.1:{port}", now=int(clock.now()))
    body = {"invite": inv.ticket, "name": "Chrome — macOS"}
    status, env = _http(port, "POST", "/pair/invite", body=body, origin=None)
    assert status == 403 and env is not None and env["error"]["code"] == "origin_required"
    status, env = _http(port, "POST", "/pair/invite", body=body)
    assert status == 200 and env is not None and env["ok"] is True
    token = env["data"]["token"]
    assert env["data"]["device"]["origin"] == ORIGIN
    # a normal pairing: the token is accepted by a route with Bearer
    status, env = _http(port, "POST", "/ext/unpair", body={}, token=token)
    assert status == 200 and env is not None and env["data"] == {"revoked": True}
    status, env = _http(port, "POST", "/pair/invite", body=body)
    assert status == 400 and env is not None
    assert env["error"]["code"] == "invite_refused" and env["error"]["reason"] == "used"


def test_the_package_never_leaves_through_the_extension_server(server: int, auth: Any) -> None:
    port = server
    for path in ("/extension/package", "/extension/setup", "/api/plugins/x/extension/package"):
        status, env = _http(port, "GET", path)
        assert status == 404, path
    status, env = _http(port, "GET", "/ext/package")
    assert status == 401 and env is not None and env["error"]["code"] == "unauthorized"
    status, env = _http(port, "GET", "/ext/package", token="tok_nottherightone")
    assert status == 401
    code = auth.start_pairing()
    token = auth.complete_pairing(code.code, "Chrome", origin=ORIGIN).token
    status, env = _http(port, "GET", "/ext/package", token=token)
    assert status in (200, 409), env
    if status == 200:
        assert env is not None and env["ok"] is True
        assert not any(f["path"] == INV.INVITE_NAME for f in env["data"]["files"])
    mounted = {(r.method, r.path): r for r in _mount.ROUTES}
    assert mounted[("GET", "/ext/package")].auth is True
    assert mounted[("POST", "/pair/invite")].auth is False
    assert mounted[("POST", "/pair/invite")].origin_required is True
    assert not any(r.path.startswith("/extension") for r in _mount.ROUTES)


# ------------------------------------------------------------------- the package and the folder


def _bundle(
    tmp_path: Path, version: str = "0.2.1", extra: dict[str, bytes] | None = None
) -> ES.Bundle:
    root = tmp_path / f"bundle-{version}"
    files = {
        "manifest.json": json.dumps(
            {"manifest_version": 3, "name": "HermesTube", "version": version}
        ).encode(),
        "background.js": b"// bg " + version.encode(),
        "assets/popup-ABC.css": b"body{}",
        "icons/icon-16.png": bytes(range(16)),
        **(extra or {}),
    }
    for rel, data in files.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
    bundle = ES.load_bundle(root)
    assert bundle is not None
    return bundle


def test_the_folder_gets_a_new_invitation_on_every_write(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path)
    home = tmp_path / "home"
    home.mkdir()
    ES.install(home=home, bundle=bundle, invite=b"first")
    dest = ES.destination(home)
    assert (dest / INV.INVITE_NAME).read_bytes() == b"first"
    assert ES.install(home=home, bundle=bundle, invite=b"second")[0] == "unchanged"
    assert (dest / INV.INVITE_NAME).read_bytes() == b"second"
    newer = _bundle(tmp_path, "0.2.2")
    assert ES.install(home=home, bundle=newer, invite=b"third")[0] == "updated"
    assert (dest / INV.INVITE_NAME).read_bytes() == b"third"
    # the invitation is never part of the build, the marker or the files a later update removes
    marker = json.loads((dest / ES.MARKER_NAME).read_text())
    assert INV.INVITE_NAME not in marker["files"]
    assert INV.INVITE_NAME not in ES.load_bundle(dest).files  # type: ignore[union-attr]


# R3SYS (plan B1, U01-F3): the invitation holds a live ticket; only its owner may read it


def _mode(path: Path) -> int:
    import stat

    return stat.S_IMODE(path.lstat().st_mode)


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX modes (Windows: the folder ACL)")
@pytest.mark.parametrize("fd_writes", [True, False], ids=["dir_fd", "path_writer"])
def test_invite_file_mode(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fd_writes: bool) -> None:
    """Fresh copy, same version (only the invitation is written) and an update: the invitation is
    0600 and the extension folder 0700 every time, even when an older version left it 0755."""
    import os

    monkeypatch.setattr(ES, "FD_WRITES", fd_writes and ES.FD_WRITES)
    old_umask = os.umask(0o022)
    try:
        bundle = _bundle(tmp_path)
        home = tmp_path / "home"
        home.mkdir()
        dest = ES.destination(home)
        ES.install(home=home, bundle=bundle, invite=b"first")
        assert _mode(dest / INV.INVITE_NAME) == 0o600
        assert _mode(dest) == 0o700
        os.chmod(dest, 0o755)  # what a folder written by an earlier build looks like
        os.chmod(dest / INV.INVITE_NAME, 0o644)
        assert ES.install(home=home, bundle=bundle, invite=b"second")[0] == "unchanged"
        assert _mode(dest / INV.INVITE_NAME) == 0o600
        assert _mode(dest) == 0o700
        os.chmod(dest, 0o755)
        newer = _bundle(tmp_path, "0.2.2")
        assert ES.install(home=home, bundle=newer, invite=b"third")[0] == "updated"
        assert _mode(dest / INV.INVITE_NAME) == 0o600
        assert _mode(dest) == 0o700
        # the build itself stays readable (Chrome runs as the same user; nothing secret in it)
        assert _mode(dest / "manifest.json") == 0o644
    finally:
        os.umask(old_umask)


def test_update_list_matches_the_build(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path)
    out = ES.update_files(bundle)
    assert out["name"] == "HermesTube" and out["version"] == "0.2.1"
    assert out["marker"] == ES.MARKER_NAME
    paths = [f["path"] for f in out["files"]]
    assert paths[-1] == "manifest.json"
    assert sorted(paths) == sorted([*bundle.files, ES.MARKER_NAME])
    assert INV.INVITE_NAME not in paths
    for f in out["files"]:
        data = base64.b64decode(f["data"])
        assert hashlib.sha256(data).hexdigest() == f["sha256"] and len(data) == f["size"]
        if f["path"] in bundle.files:
            assert data == bundle.read(f["path"])
    assert ES.update_files(bundle) == out  # same build, same list
    GEN.validate_instance(OPS[("GET", "/ext/package")].data_schema, out, ROOT)


def test_update_list_of_the_shipped_build() -> None:
    bundle = ES.load_bundle(ES.bundle_root())
    if bundle is None:
        pytest.skip("this checkout ships no built extension")
    out = ES.update_files(bundle)
    shipped = json.loads((ES.bundle_root() / "manifest.json").read_text())
    assert out["version"] == shipped["version"] == ES.bundled_version()
    assert {f["path"] for f in out["files"]} == {*bundle.files, ES.MARKER_NAME}


@pytest.mark.parametrize(
    "bad",
    [
        "../evil.js",
        "/etc/passwd",
        "a/../../b",
        "a\\b.js",
        "C:x",
        "con.txt",
        "a//b",
        "./a",
        "a/",
        "nul",
        "x:y",
        "a\u0001b",
        "trailing. ",
        "",
    ],
)
def test_malicious_paths_are_refused(bad: str, tmp_path: Path) -> None:
    assert ES._safe_rel(bad) != bad or bad == ""
    bundle = _bundle(tmp_path)
    forged = dataclasses.replace(bundle, files=(*bundle.files, bad))
    with pytest.raises((ValueError, OSError)):
        ES.update_files(forged)


def test_a_link_in_the_build_is_never_listed(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path)
    outside = tmp_path / "secret.txt"
    outside.write_text("secret")
    (bundle.root / "linked.js").symlink_to(outside)
    again = ES.load_bundle(bundle.root)
    assert again is not None and "linked.js" not in again.files
    assert "linked.js" not in [f["path"] for f in ES.update_files(again)["files"]]


def test_ext_package_handler(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    device = T.Device(id="dev_1", name="Chrome", created_at=1)
    assert ext_package.get_package(None, None, {})["error"]["code"] == "unauthorized"
    bundle = _bundle(tmp_path)
    monkeypatch.setattr(ES, "bundle_root", lambda: bundle.root)
    env = ext_package.get_package(device, None, {})
    assert env["ok"] is True and env["data"]["version"] == "0.2.1"
    monkeypatch.setattr(ES, "bundle_root", lambda: tmp_path / "missing")
    env = ext_package.get_package(device, None, {})
    assert env["error"]["code"] == "conflict" and env["error"]["reason"] == "no_bundle"


# --------------------------------------------------------------------------- the Desktop routes


@pytest.fixture
def desktop(rdb: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ES.Bundle:
    from tube_pkg import wiring

    bundle = _bundle(tmp_path)
    monkeypatch.setattr(ES, "bundle_root", lambda: bundle.root)
    monkeypatch.setattr(wiring, "get_db", lambda: rdb)
    monkeypatch.setattr(wiring, "ensure_ext_server", lambda role=None: 47617)
    return bundle


@pytest.mark.parametrize(
    "address",
    [
        "https://hermes.example.net:8443",
        "http://hermes.example.net:47615",
        "http://localhost:47615",
        "http://127.0.0.1:0",
        "http://127.0.0.1:70000",
        "http://127.0.0.1:47615/",
        "",
    ],
)
def test_an_invitation_never_carries_another_address(rdb: Any, address: str) -> None:
    with pytest.raises(ValueError):
        INV.issue(rdb, address=address, now=1_000)
    assert INV.open_invite(rdb, 1_000) is None
    assert INV.check_address(None) is None
    assert INV.check_address("http://127.0.0.1:47615") == "http://127.0.0.1:47615"


def test_setup_writes_an_invitation_into_the_folder(
    desktop: ES.Bundle, rdb: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: dict[str, Any] = {}

    def run(browser: Any = None, *, open_folder: bool = True, invite: bytes | None = None) -> dict:
        seen["invite"] = invite
        return {"state": "installed"}

    monkeypatch.setattr(ES, "run", run)
    env = api_ext.post_extension_setup({}, {})
    assert env["ok"] is True
    body = json.loads(seen["invite"])
    assert body["address"] == "http://127.0.0.1:47617" and INV.valid_ticket(body["invite"])
    assert INV.redeem(rdb, body["invite"], name="Chrome", origin=ORIGIN, now=body["expires_at"] - 1)


@pytest.mark.parametrize(
    "failure",
    [
        ES.SetupRefused("not_ours", "not ours"),
        ES.SetupRefused("no_bundle", "no bundle"),
        OSError("disk full"),
    ],
    ids=["not_ours", "no_bundle", "oserror"],
)
def test_a_failed_setup_keeps_the_open_invitation(
    desktop: ES.Bundle, rdb: Any, monkeypatch: pytest.MonkeyPatch, failure: Exception
) -> None:
    """B-11: an invitation is issued only for a setup that went through; a refused or failed one
    leaves the previous, still valid invitation open (a folder copied earlier keeps working)."""
    now = int(time.time())
    earlier = INV.issue(rdb, address="http://127.0.0.1:47617", now=now)
    before = INV.open_invite(rdb, now)
    assert before is not None

    def run(browser: Any = None, *, open_folder: bool = True, invite: bytes | None = None) -> dict:
        raise failure

    monkeypatch.setattr(ES, "run", run)
    env = api_ext.post_extension_setup({}, {})
    assert env["ok"] is False
    assert INV.open_invite(rdb, now) == before
    assert INV.redeem(rdb, earlier.ticket, name="Chrome", origin=ORIGIN, now=now + 1)


def test_a_failed_first_setup_leaves_no_invitation(
    desktop: ES.Bundle, rdb: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    def run(browser: Any = None, *, open_folder: bool = True, invite: bytes | None = None) -> dict:
        raise ES.SetupRefused("not_ours", "not ours")

    monkeypatch.setattr(ES, "run", run)
    assert api_ext.post_extension_setup({}, {})["ok"] is False
    assert INV.open_invite(rdb, int(time.time())) is None


# --------------------------------------------------------------------------- the state


def test_state_carries_the_shipped_extension_version(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    from tube_pkg.ext import state as ext_state

    bundle = _bundle(tmp_path, "0.3.0")
    monkeypatch.setattr(ES, "bundle_root", lambda: bundle.root)
    assert ES.bundled_version() == "0.3.0"

    class Sync:
        def ext_state(self, device_id: str) -> T.ExtState:
            return T.ExtState(
                new_total=0,
                tabs=(),
                folders=(),
                search_pending=0,
                queue_pending=0,
                home_on_youtube=False,
                extras_honest_thumbnails=False,
                extras_hn_lens=False,
                extras_hn_channels=False,
                extras_import_lists=False,
                server_time=1,
            )

    device = T.Device(id="dev_1", name="Chrome", created_at=1)
    env = ext_state.get_state(device, None, {}, sync=Sync())  # type: ignore[arg-type]
    assert env["ok"] is True and env["data"]["extension_version"] == "0.3.0"
    GEN.validate_instance(OPS[("GET", "/ext/state")].data_schema, env["data"], ROOT)
