"""The extension's real client (TypeScript) against the real local server (Python), over HTTP.

``tests/interop/pair_client.ts`` drives ``extension/src/lib/client.ts`` (``ExtClient``, with
``pake.ts`` and ``channel.ts``) over an in-memory connection store and Node's ``fetch``. The repo's
own esbuild bundles it (``--bundle --platform=node --format=esm``), so any Node 22 runs it: the
test never skips where ``node_modules`` and Node are present, and fails on a Node older than the
``engines`` floor. The run: pairing by the code (SPAKE2, token sealed in round 2), 70 sealed
requests with a body one after the other and 8 at once, the server restarted in the middle
(``stop_local`` + ``ensure_server``, every session dies) and the client recovering without
``unauthorized``, then a ``/health`` without a channel served to the ``channel: 2`` pairing, which
must never get the token as Bearer.
"""

from __future__ import annotations

import json
import queue
import shutil
import subprocess
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeSettings
from test_security_pairing import _free_block, auth, rdb  # noqa: F401 — fixtures

from tube_pkg import wiring
from tube_pkg.api import pair as api_pair
from tube_pkg.ext import _server

ROOT = Path(__file__).resolve().parents[1]
DRIVER = ROOT / "tests" / "interop" / "pair_client.ts"
ESBUILD = ROOT / "node_modules" / ".bin" / "esbuild"
NODE_FLOOR = 22
SPAN = 3
RUN_S = 120


def _node() -> str:
    node = shutil.which("node")
    if node is None or not ESBUILD.exists():
        pytest.skip("needs Node and the repo's node_modules (esbuild)")
    assert node is not None
    out = subprocess.run([node, "--version"], capture_output=True, text=True, timeout=10)
    major = int(out.stdout.strip().lstrip("v").split(".")[0])
    assert major >= NODE_FLOOR, f"Node {out.stdout.strip()} is older than the engines floor"
    return node


@pytest.fixture(scope="module")
def bundle(tmp_path_factory: pytest.TempPathFactory) -> tuple[str, Path]:
    node = _node()
    out = tmp_path_factory.mktemp("interop") / "pair_client.mjs"
    done = subprocess.run(
        [
            str(ESBUILD),
            str(DRIVER),
            "--bundle",
            "--platform=node",
            "--format=esm",
            "--log-level=warning",
            f"--outfile={out}",
        ],
        capture_output=True,
        text=True,
        timeout=120,
        cwd=ROOT,
    )
    assert done.returncode == 0, done.stderr[-2000:]
    return node, out


class Live:
    """The real server of one test profile, on a block of test ports."""

    def __init__(self, base: int, data_dir: Path) -> None:
        self.base = base
        self.data_dir = data_dir
        self.port = 0
        self.code = ""

    @property
    def ports(self) -> str:
        return ",".join(str(p) for p in range(self.base, self.base + SPAN))

    def restart(self) -> int | None:
        _server.stop_local(self.data_dir)
        return wiring.ensure_ext_server()


@pytest.fixture
def live(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    rdb: Any,  # noqa: F811
    auth: Any,  # noqa: F811
) -> Iterator[Live]:
    lv = Live(_free_block(SPAN), tmp_path / "plugin-data")
    real_ensure = _server.ensure_server

    def in_test_range(**kwargs: Any) -> int | None:
        kwargs.update(port_base=lv.base, port_span=SPAN)
        return real_ensure(**kwargs)

    monkeypatch.setattr(_server, "ensure_server", in_test_range)
    monkeypatch.setattr(wiring, "get_devices", lambda: auth)
    monkeypatch.setattr(wiring, "get_db", lambda: rdb)
    settings = FakeSettings()
    monkeypatch.setattr(wiring, "get_settings", lambda: settings)
    monkeypatch.setattr(wiring, "data_dir", lambda: lv.data_dir)
    try:
        env = api_pair.post_pair_start({}, {})
        assert env["ok"] is True, env
        lv.port, lv.code = int(env["data"]["port"]), str(env["data"]["code"])
        yield lv
    finally:
        _server.stop_local(lv.data_dir)
        wiring.reset()


def _drive(
    bundle: tuple[str, Path],
    live: Live,
    code: str,
    *extra: str,
    on_restart: Callable[[], None] | None = None,
) -> tuple[int, list[dict[str, Any]]]:
    node, script = bundle
    cmd = [node, str(script), "--base", f"http://127.0.0.1:{live.port}", "--code", code]
    cmd += ["--ports", live.ports, *extra]
    proc = subprocess.Popen(
        cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True
    )
    lines: queue.Queue[str | None] = queue.Queue()

    def pump() -> None:
        assert proc.stdout is not None
        for ln in proc.stdout:
            lines.put(ln)
        lines.put(None)

    threading.Thread(target=pump, daemon=True).start()
    seen: list[dict[str, Any]] = []
    deadline = time.monotonic() + RUN_S
    try:
        while True:
            try:
                ln = lines.get(timeout=max(0.1, deadline - time.monotonic()))
            except queue.Empty:
                ln = None
                pytest.fail(f"the client did not finish in {RUN_S} s: {seen}")
            if ln is None:
                break
            if not ln.startswith("{"):
                continue
            event = json.loads(ln)
            seen.append(event)
            if event.get("phase") == "restart":
                assert on_restart is not None
                on_restart()
                assert proc.stdin is not None
                proc.stdin.write("\n")
                proc.stdin.flush()
        status = proc.wait(timeout=10)
        err = proc.stderr.read() if proc.stderr else ""
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=10)
    assert seen and "summary" in seen[-1], (seen, err[-2000:])
    return status, seen


def test_the_real_client_pairs_seals_and_recovers_from_a_restart(
    bundle: tuple[str, Path],
    live: Live,
    auth: Any,  # noqa: F811
) -> None:
    restarted: list[int | None] = []

    def restart() -> None:
        before = _server.local_server(live.data_dir)
        assert before is not None
        restarted.append(live.restart())
        after = _server.local_server(live.data_dir)
        assert after is not None and after is not before and after.instance != before.instance

    status, events = _drive(
        bundle, live, live.code, "--restart-wait", "--downgrade", on_restart=restart
    )
    summary = dict(events[-1]["summary"])
    wire = summary.pop("wire")
    refused = summary.get("recoveryRefused")
    assert summary == {
        "pair": "ok",
        "sealedToken": True,
        "sealedOk": 70,
        "parallelOk": 8,
        "channel2": True,
        "recovery": "ok",
        "recoveryRefused": refused,
        "downgrade": "unauthorized:server_unverified",
        "downgradeBearer": 0,
    }, events
    # each request sent to the new instance with the dead session was refused, proved again and
    # repeated once (a request that waited for the shared new proof was not refused at all)
    assert isinstance(refused, int) and 1 <= refused <= 8
    assert restarted and restarted[0] is not None
    # 70 + 8 + 8 + 1 sealed exchanges answered sealed; the refused ones were sent twice
    assert wire["sealedResponses"] == 70 + 8 + 8 + 1
    assert wire["sealedRequests"] == wire["sealedResponses"] + refused
    assert wire["bearerSent"] == 0 and wire["codeSent"] == 0
    assert status == 0
    assert [d.name for d in auth.list()] == ["Node interop"]


def test_the_real_client_refuses_a_server_with_another_code(
    bundle: tuple[str, Path],
    live: Live,
    auth: Any,  # noqa: F811
) -> None:
    wrong = "000000" if live.code != "000000" else "111111"
    status, events = _drive(bundle, live, wrong)
    summary = events[-1]["summary"]
    assert status == 1
    assert summary["pair"] in {"invalid_code:server_unverified", "unauthorized:server_unverified"}
    assert summary["wire"]["codeSent"] == 0 and summary["wire"]["sealedRequests"] == 0
    assert auth.list() == []
