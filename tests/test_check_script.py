"""``scripts/check`` reports what it did not check (F-12, F-21).

A step that cannot run where it should (the catalog admission without ``hermes``) fails instead of
being skipped; the pytest line counts the skipped tests and says which timing factor was in force;
the battery does not pass ``-q`` on top of the one in ``pyproject.toml`` (that hid the counts).
"""

from __future__ import annotations

import os
import re
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECK = ROOT / "scripts" / "check"
BATTERY = ROOT / "scripts" / "dev" / "battery"


def _path_without_hermes() -> str:
    dirs = [d for d in os.environ.get("PATH", "").split(os.pathsep) if d]
    return os.pathsep.join(d for d in dirs if not (Path(d) / "hermes").exists())


def _check(*args: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["bash", str(CHECK), *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
    )


def test_catalog_without_hermes_fails_when_the_plugin_is_there() -> None:
    assert (ROOT / "plugin" / "plugin.yaml").is_file()
    env = {**os.environ, "PATH": _path_without_hermes()}
    env.pop("HERMES_TUBE_DEV_PROFILE", None)
    r = _check("--only", "catalog", env=env)
    assert "FAIL catalog (hermes not on PATH" in r.stdout, r.stdout
    assert "CHECK: FAIL (catalog)" in r.stdout, r.stdout
    assert r.returncode != 0


def test_pytest_line_counts_skips_and_names_the_timing_factor(tmp_path: Path) -> None:
    # a stand-in Python: "-m pytest" prints a summary and the run's own -r flags; anything else
    # goes to the real interpreter
    fake = tmp_path / "python"
    fake.write_text(
        "#!/bin/bash\n"
        'if [ "$1" = "-m" ] && [ "$2" = "pytest" ]; then\n'
        '  echo "args: $*"\n'
        '  echo "SKIPPED [2] tests/test_x.py:3: no browser"\n'
        '  echo "40 passed, 2 skipped, 1 xfailed in 1.00s"\n'
        "  exit 0\n"
        "fi\n"
        f'exec "{sys.executable}" "$@"\n',
        encoding="utf-8",
    )
    fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
    env = {**os.environ, "TUBE_PY": str(fake), "TUBE_TIMING_FACTOR": "3"}
    r = _check("--only", "pytest", env=env)
    assert r.returncode == 0, r.stdout + r.stderr
    line = next(ln for ln in r.stdout.splitlines() if ln.startswith("OK pytest"))
    assert "40 passed, 2 skipped, 1 xfailed" in line, line
    assert re.search(r"timing factor 3(\.0)?\b", line), line


def test_check_asks_pytest_for_the_skip_reasons() -> None:
    text = CHECK.read_text(encoding="utf-8")
    assert re.search(r"-m pytest [^\n]*-rs", text)


def test_battery_does_not_double_the_quiet_flag() -> None:
    pyproject = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    assert re.search(r'addopts = "[^"]*-q', pyproject), "the -q this test relies on moved"
    doubled = []
    for sh in sorted(BATTERY.rglob("*.sh")):
        for n, line in enumerate(sh.read_text(encoding="utf-8").splitlines(), 1):
            if re.search(r"-m pytest\b[^|>]*\s-q\b", line):
                doubled.append(f"{sh.relative_to(ROOT)}:{n}")
    assert not doubled, f"pytest -q on top of addopts: {doubled}"
