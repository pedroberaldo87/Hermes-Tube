"""A code generation swap with an AI job or a browser library request in flight.

``_bootstrap.refresh()`` retires the old ``tube_pkg`` generation (``wiring.shutdown(all_profiles=
True)``) and closes its databases. AI jobs (``JobRunner.submit``: organize, topics, cleanup scan)
and the browser's follow (``ext/library.py``) run on threads of their own, so the swap has to
stop them and wait for them first:

- an AI job stopped by the swap ends as *interrupted* (the state a job of a process that ended
  gets: ``error`` + ``internal`` + the existing "run it again" text), with one info line; the new
  generation can run it again at once (the "one at a time" rule is free);
- a browser follow stopped by the swap answers the library's existing ``busy`` envelope and
  writes nothing; the browser can send it again to the new generation;
- a Hermes started with the first version runs that version's swap, which waits for nothing: the
  AI job it leaves "running" (same process, a job no live code holds) is recognised by the new
  generation as interrupted instead of blocking the next run for the inactivity deadline.

The swap scenarios run in a process of their own (code reload on, like Hermes), on a copy of
``plugin/``; the model and YouTube are slow fakes.
"""

from __future__ import annotations

import dataclasses
import json
import logging
import os
import shutil
import subprocess
import sys
import textwrap
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import _isolation
import pytest

ROOT = Path(__file__).resolve().parents[1]
TESTS = Path(__file__).resolve().parent


def _copy_plugin(tmp_path: Path) -> Path:
    plugin = tmp_path / "plugin"
    shutil.copytree(
        ROOT / "plugin", plugin, ignore=shutil.ignore_patterns("__pycache__", "desktop", "*.pyc")
    )
    return plugin


def _run(tmp_path: Path, script: str, *args: str) -> dict[str, Any]:
    plugin = _copy_plugin(tmp_path)
    path = tmp_path / "scenario.py"
    path.write_text(_isolation.with_detach(textwrap.dedent(script)), encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if k != "TUBE_NO_RELOAD"}
    env["TUBE_DB_PATH"] = str(tmp_path / "data" / "tube.db")
    proc = subprocess.run(
        [sys.executable, str(path), str(plugin), str(TESTS), str(env["TUBE_DB_PATH"]), *args],
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
        cwd=str(tmp_path),
    )
    assert proc.returncode == 0, proc.stderr[-4000:]
    return json.loads(proc.stdout.strip().splitlines()[-1])


# Shared head of the scenarios: log capture, the bootstrap, the generation's services.
HEAD = r"""
import importlib, importlib.util, json, logging, sqlite3, sys, threading, time, traceback
from pathlib import Path
from types import SimpleNamespace

PLUGIN = Path(sys.argv[1])
TESTS = sys.argv[2]
DB_PATH = sys.argv[3]
MODE = sys.argv[4] if len(sys.argv) > 4 else "current"
sys.path.insert(0, TESTS)
out = {}
records = []


class Collect(logging.Handler):
    def emit(self, record):
        text = record.getMessage()
        if record.exc_info:
            text += "\n" + "".join(traceback.format_exception(*record.exc_info))
        records.append({"level": record.levelname, "name": record.name, "text": text})


root = logging.getLogger()
root.addHandler(Collect())
root.setLevel(logging.INFO)

spec = importlib.util.spec_from_file_location("_tube_boot_swap", PLUGIN / "_bootstrap.py")
boot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(boot)
boot.ensure()
boot.CHECK_EVERY_S = 0.0


def mod(name):
    return importlib.import_module(name)


def services(youtube):
    # fakes bind the generation's types when imported: a new generation imports them again
    for name in [m for m in sys.modules if m == "fakes" or m.startswith("fakes.")]:
        sys.modules.pop(name)
    fakes = mod("fakes")
    wiring = mod("tube_pkg.wiring")
    db = wiring.get_db()
    settings = fakes.FakeSettings()
    log = mod("tube_pkg.core.changes").build(db=db, settings=settings)
    chs = mod("tube_pkg.core.channels").build(
        db=db, settings=settings, youtube=youtube, changelog=log
    )
    tax = mod("tube_pkg.core.taxonomy").build(
        db=db, settings=settings, channels=chs, changelog=log
    )
    return SimpleNamespace(
        fakes=fakes, db=db, settings=settings, log=log, channels=chs, taxonomy=tax,
        T=mod("tube_pkg.core.types"),
    )


def first_version_shutdown_on(w1):
    # the first version's swap (still in memory in a Hermes started with it): extension server
    # stopped, then every database closed, nothing waited for
    def first_version_shutdown(home=None, *, all_profiles=False):
        from tube_pkg.ext import _server

        _server.stop()
        with w1._LOCK:
            for path in list(w1._DBS):
                w1._DBS.pop(path).close()
            w1._CTX.clear()
            w1._GRAPHS.clear()
            w1._SETTINGS.clear()

    w1.shutdown = first_version_shutdown


def swap():
    (PLUGIN / "api" / "status.py").write_text(
        (PLUGIN / "api" / "status.py").read_text(encoding="utf-8") + "\n# update\n",
        encoding="utf-8",
    )
    t0 = time.monotonic()
    out["swapped"] = boot.refresh()
    out["swap_s"] = time.monotonic() - t0


def old_logs(mark):
    old = records[mark:]
    out["old_closed_db"] = [r["text"][:300] for r in old if "closed database" in r["text"]]
    out["old_errors"] = [r["text"][:300] for r in old if r["level"] in ("ERROR", "CRITICAL")]
    out["old_warnings"] = [
        r["text"][:300] for r in old
        if r["level"] == "WARNING" and r["name"].startswith("tube_pkg")
    ]
    out["old_info"] = [
        r["text"] for r in old if r["level"] == "INFO" and r["name"].startswith("tube_pkg")
    ]


def row(sql, *params):
    con = sqlite3.connect(DB_PATH)
    try:
        return con.execute(sql, params).fetchone()
    finally:
        con.close()
"""


# ----------------------------------------------------------------- an AI job during the swap

SWAP_JOB = (
    HEAD
    + r"""
N_CHANNELS = 3


class SlowModel:
    "LLMBackend whose answer takes *delay* seconds (a real model takes tens of seconds)."

    def __init__(self, delay):
        self.delay = delay
        self.entered = threading.Event()
        self.answered = threading.Event()
        self.calls = 0

    def available(self):
        return True

    def model_name(self):
        return "slow-model"

    def complete_structured(self, *, instructions, input_text, json_schema, schema_name, timeout):
        self.calls += 1
        self.entered.set()
        time.sleep(self.delay)
        ids = [it["channel_id"] for it in json.JSONDecoder().raw_decode(input_text)[0]["items"]]
        self.answered.set()
        return {"items": [
            {"channel_id": c, "folder": "Tech", "new_folder": False, "tags": [],
             "confidence": 0.8, "why": "Videos about technology."}
            for c in ids
        ]}


def generation(delay):
    s = services(SimpleNamespace())
    model = SlowModel(delay)
    llm = mod("tube_pkg.core.ai").build(settings=s.settings, llm_backend=model)
    org = mod("tube_pkg.core.organize").build(
        db=s.db, settings=s.settings, llm=llm, channels=s.channels, taxonomy=s.taxonomy,
        changelog=s.log,
    )
    jobs = mod("tube_pkg.core.jobs")
    runner = jobs.build(db=s.db, settings=s.settings, events=s.fakes.FakeEventSink())
    return s, model, org, runner, jobs


def organize(runner, org, T):
    return runner.submit(
        T.JobKind.organize, lambda progress: org.organize(timeout=60, on_progress=progress)
    )


# --- the generation in use: an organize job waiting for a slow model
s1, model1, org1, runner1, jobs1 = generation(delay=4.0)
s1.taxonomy.create_folder("Tech")
s1.channels.upsert_many(
    [s1.T.ChannelIn(title=f"Channel {n}", channel_id=f"UCjob{n:019d}") for n in range(N_CHANNELS)],
    source=s1.T.ChannelSource.extension, relation=s1.T.Relation.subscribed,
)
job = organize(runner1, org1, s1.T)
assert model1.entered.wait(10)
out["job_running_before_swap"] = row("SELECT status FROM jobs WHERE id = ?", job.id)[0]

if MODE == "first":
    first_version_shutdown_on(sys.modules["tube_pkg.wiring"])

mark = len(records)
swap()
model1.answered.wait(10)
time.sleep(1.0)  # whatever the old job still does happens now
old_logs(mark)
status, error = row("SELECT status, error FROM jobs WHERE id = ?", job.id)
out["job_status_after_swap"] = status
out["job_error_after_swap"] = json.loads(error) if error else None

# --- the new generation: the Desktop polls the job, then runs organize again
s2, model2, org2, runner2, jobs2 = generation(delay=0.0)
mark = len(records)
seen = runner2.get(job.id)
out["new_sees_status"] = seen.status.value
out["new_sees_error"] = dict(seen.error) if seen.error else None
out["new_active"] = [j.id for j in runner2.list_active()]
again = organize(runner2, org2, s2.T)
deadline = time.monotonic() + 20
while time.monotonic() < deadline:
    done = runner2.get(again.id)
    if done.status.value in ("done", "error"):
        break
    time.sleep(0.05)
out["again_status"] = done.status.value
out["again_error"] = dict(done.error) if done.error else None
new = records[mark:]
out["new_errors"] = [r["text"][:300] for r in new if r["level"] in ("ERROR", "CRITICAL")]
out["orphan_message"] = jobs2.ORPHAN_MESSAGE
print(json.dumps(out))
"""
)


def test_swap_with_an_ai_job_in_flight_interrupts_it_cleanly(tmp_path: Path) -> None:
    """The code of this version retires while an organize job waits for the model: the swap does
    not wait for the model's answer, nothing touches a closed database, the job ends as
    interrupted with one info line, and the new generation runs organize again at once."""
    out = _run(tmp_path, SWAP_JOB, "current")
    assert out["job_running_before_swap"] == "running"
    assert out["swapped"] is True
    assert out["swap_s"] < 2.0, out["swap_s"]  # the model answers only after 4 s
    assert out["old_closed_db"] == []
    assert out["old_errors"] == []
    assert out["old_warnings"] == []
    stopped = [t for t in out["old_info"] if "stopped" in t]
    assert len(stopped) == 1, out["old_info"]
    assert out["job_status_after_swap"] == "error"
    assert out["job_error_after_swap"] == {"code": "internal", "message": out["orphan_message"]}
    assert out["new_sees_status"] == "error"
    assert out["new_active"] == []
    assert out["again_status"] == "done", out["again_error"]
    assert out["new_errors"] == []


def test_first_version_swap_leaves_the_ai_job_running_and_the_new_code_recognises_it(
    tmp_path: Path,
) -> None:
    """The first version's swap closes the database under the running job, which can then never
    record its end. The new generation does not leave it "running" until the inactivity deadline:
    the job belongs to this process and to no live code, so it is closed as interrupted on the
    first read and organize can run again."""
    out = _run(tmp_path, SWAP_JOB, "first")
    assert out["swapped"] is True
    # the defect, reproduced: the old job hit the closed database and stayed "running"
    assert out["old_closed_db"], out
    assert out["job_status_after_swap"] == "running"
    # the recovery
    assert out["new_sees_status"] == "error"
    assert out["new_sees_error"] == {"code": "internal", "message": out["orphan_message"]}
    assert out["new_active"] == []
    assert out["again_status"] == "done", out["again_error"]
    assert out["new_errors"] == []


# ----------------------------------------------------------------- a browser follow during the swap

SWAP_FOLLOW = (
    HEAD
    + r"""
HANDLE = "@followedchannel"
CHANNEL = "UCfollow" + "0" * 16


class SlowYouTube:
    "Resolves the followed channel after *delay* seconds."

    def __init__(self, delay, T):
        self.delay = delay
        self.T = T
        self.entered = threading.Event()

    def resolve_channel(self, text):
        self.entered.set()
        time.sleep(self.delay)
        return self.T.ChannelInfo(
            id=CHANNEL, title="Followed", handle=HANDLE,
            url=f"https://www.youtube.com/{HANDLE}",
        )


def generation(delay):
    T = mod("tube_pkg.core.types")
    yt = SlowYouTube(delay, T)
    s = services(yt)
    library = mod("tube_pkg.ext.library")
    device = T.Device(id="dev-1", name="Chrome", created_at=0)

    def follow():
        return library.follow_channel(
            device, {"url_or_handle": HANDLE}, {}, db=s.db, channels=s.channels,
            taxonomy=s.taxonomy, changelog=s.log, refresher=None,
        )

    return s, yt, library, follow


# --- the generation in use: a follow waiting for YouTube (the request's deadline is stretched so
# that a busy machine cannot turn it into the deadline's ``timeout`` before the swap)
s1, yt1, library1, follow1 = generation(delay=4.0)
library1.FOLLOW_DEADLINE_S = 10.0
answer = {}
request = threading.Thread(target=lambda: answer.setdefault("envelope", follow1()))
request.start()
assert yt1.entered.wait(10)
mark = len(records)
swap()
request.join(10)
out["request_done"] = not request.is_alive()
out["envelope"] = answer.get("envelope")
out["busy_message"] = library1.BUSY_MESSAGE
time.sleep(4.5)  # the old lookup's answer comes now
old_logs(mark)
out["saved_by_old"] = row("SELECT COUNT(*) FROM channels WHERE id = ?", CHANNEL)[0]

# --- the new generation: the browser sends the follow again
s2, yt2, library2, follow2 = generation(delay=0.0)
mark = len(records)
again = follow2()
out["again_ok"] = again.get("ok")
out["saved_by_new"] = row("SELECT COUNT(*) FROM channels WHERE id = ?", CHANNEL)[0]
new = records[mark:]
out["new_errors"] = [r["text"][:300] for r in new if r["level"] in ("ERROR", "CRITICAL")]
print(json.dumps(out))
"""
)


def test_swap_with_a_browser_follow_in_flight_answers_busy_and_writes_nothing(
    tmp_path: Path,
) -> None:
    """The browser's follow waits for YouTube when the code swaps: the lookup is stopped, the
    request gets the library's existing ``busy`` answer (the bar says "try again in a moment"),
    nothing is written to a closed database, and the same follow works on the new generation."""
    out = _run(tmp_path, SWAP_FOLLOW)
    assert out["swapped"] is True
    assert out["swap_s"] < 2.0, out["swap_s"]  # YouTube answers only after 4 s
    assert out["request_done"] is True
    assert out["envelope"] == {
        "ok": False,
        "error": {"code": "busy", "message": out["busy_message"]},
    }
    assert out["old_closed_db"] == []
    assert out["old_errors"] == []
    assert out["old_warnings"] == []
    assert len([t for t in out["old_info"] if "stopped" in t]) == 1, out["old_info"]
    assert out["saved_by_old"] == 0
    assert out["again_ok"] is True
    assert out["saved_by_new"] == 1
    assert out["new_errors"] == []


# ----------------------------------------------------------------- in this process


def test_interruptible_call_returns_at_once_when_its_task_is_stopped() -> None:
    """A call that cannot be interrupted (a model, a YouTube lookup) runs aside while inside a
    task: a stop wakes the task at once with ``Stopped``; outside a task it is a plain call."""
    from tube_pkg.core import background

    assert background.interruptible(lambda x: x + 1, 1) == 2
    db = object()
    release = threading.Event()
    box: dict[str, Any] = {}
    entered = threading.Event()

    def slow() -> str:
        entered.set()
        release.wait(10)
        return "late"

    def work() -> None:
        with background.task("slow call", db):
            assert background.interruptible(lambda: "quick") == "quick"
            try:
                box["value"] = background.interruptible(slow)
            except background.Stopped:
                box["stopped"] = True

    t = threading.Thread(target=work, daemon=True)
    t.start()
    assert entered.wait(5)
    t0 = time.monotonic()
    assert background.stop([db], timeout=5.0) == []
    assert time.monotonic() - t0 < 1.0
    t.join(5)
    release.set()
    assert box == {"stopped": True}


def test_a_job_stopped_in_this_process_ends_interrupted_with_one_info_line(
    db: Any, caplog: pytest.LogCaptureFixture
) -> None:
    from fakes import FakeEventSink, FakeSettings

    from tube_pkg.core import background, jobs
    from tube_pkg.core import types as T

    events = FakeEventSink()
    runner = jobs.build(db=db, settings=FakeSettings(), events=events)
    entered = threading.Event()
    release = threading.Event()

    def model_call() -> None:
        entered.set()
        release.wait(10)

    def fn(progress: Any) -> str:
        progress(T.Progress(stage="llm", done=0, total=1))
        background.interruptible(model_call)
        progress(T.Progress(stage="llm", done=1, total=1))
        return "finished"

    caplog.set_level(logging.INFO)
    job = runner.submit(T.JobKind.organize, fn, event="organize.done")
    assert entered.wait(5)
    t0 = time.monotonic()
    assert background.stop([db], timeout=5.0) == []
    assert time.monotonic() - t0 < 1.0
    release.set()
    got = runner.get(job.id)
    assert got.status is T.JobStatus.error
    assert got.error == {"code": "internal", "message": jobs.ORPHAN_MESSAGE}
    assert runner.list_active() == []
    assert [x for x in caplog.records if x.levelno >= logging.WARNING] == []
    stopped = [x for x in caplog.records if "stopped" in x.getMessage()]
    assert len(stopped) == 1 and stopped[0].levelno == logging.INFO
    # the end was announced once, as an error (the Desktop's poll/event path)
    done = [payload for name, payload in events.events if name == "organize.done"]
    assert done == [{"job": job.id, "status": "error"}]


def test_a_job_of_this_process_no_live_code_holds_is_closed_as_interrupted(db: Any) -> None:
    """Same pid in the id, but no runner of this code generation started it: it was left by a
    retired generation (its database closed under it)."""
    from fakes import FakeEventSink, FakeSettings

    from tube_pkg.core import jobs
    from tube_pkg.core import types as T

    runner = jobs.build(db=db, settings=FakeSettings(), events=FakeEventSink())
    now = int(time.time())
    left = f"job_{os.getpid()}_0123456789ab"
    db.execute(
        "INSERT INTO jobs (id, kind, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        (left, "organize", "running", now - 5, now - 5),
    )
    assert runner.list_active() == []
    got = runner.get(left)
    assert got.status is T.JobStatus.error
    assert got.error == {"code": "internal", "message": jobs.ORPHAN_MESSAGE}
    # a job this runner is running is never taken for one
    release = threading.Event()
    live = runner.submit(T.JobKind.organize, lambda progress: release.wait(5))
    try:
        assert [j.id for j in runner.list_active()] == [live.id]
    finally:
        release.set()


def _ext_handlers(handler: Any) -> Any:
    from tube_pkg.core import types as T
    from tube_pkg.ext import _mount

    device = T.Device(id="dev-1", name="Chrome", created_at=0)
    fields = {f.name: handler for f in dataclasses.fields(_mount.ExtHandlers)}
    fields["authenticate"] = lambda authorization, origin: device
    return _mount.ExtHandlers(**fields)


def test_an_extension_request_in_flight_holds_the_close_and_a_late_one_is_refused(
    tmp_path: Path,
) -> None:
    """The extension server's requests run on threads of their own: closing the database waits
    for the one in flight, and one that starts while the database closes gets the existing
    ``ext_endpoint_down`` answer without touching it."""
    from fakes import FakeSettings

    from tube_pkg._id import PLUGIN_ID
    from tube_pkg.core import background
    from tube_pkg.core import db as core_db
    from tube_pkg.ext import _server

    data_dir = tmp_path / "home" / "plugin-data" / PLUGIN_ID
    data_dir.mkdir(parents=True)
    db = core_db.build(path=str(data_dir / "tube.db"))
    entered = threading.Event()
    release = threading.Event()

    def handler(device: Any, body: Any, query: Any) -> Any:
        entered.set()
        release.wait(5)
        return {"ok": True, "data": {"n": db.query_one("SELECT 1 AS n")["n"]}}

    port = _server.ensure_server(
        db=db,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=_ext_handlers(handler),
        port_base=_free_port(),
        port_span=1,
    )
    assert port is not None
    answers: dict[str, Any] = {}

    def get(key: str) -> None:
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/ext/state",
            headers={"Authorization": "Bearer t", "Host": f"127.0.0.1:{port}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                answers[key] = (resp.status, json.loads(resp.read()))
        except urllib.error.HTTPError as exc:
            answers[key] = (exc.code, json.loads(exc.read()))

    try:
        first = threading.Thread(target=get, args=("first",), daemon=True)
        first.start()
        assert entered.wait(5)
        stopper = threading.Thread(
            target=lambda: answers.setdefault("left", background.stop([db], timeout=5.0)),
            daemon=True,
        )
        stopper.start()
        time.sleep(0.3)
        assert stopper.is_alive()  # waiting for the request in flight
        get("late")
        release.set()
        stopper.join(5)
        first.join(5)
        assert answers["left"] == []
        assert answers["first"] == (200, {"ok": True, "data": {"n": 1}})
        status, payload = answers["late"]
        assert status == 503 and payload["error"]["code"] == "ext_endpoint_down"
    finally:
        release.set()
        _server.stop_local(data_dir)
        db.close()


def _free_port() -> int:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])
