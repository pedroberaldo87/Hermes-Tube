"""Guard: every child process started from ``plugin/`` gets an explicit environment (plan A1).

Without ``env=`` a child inherits the whole gateway environment: provider keys, bot tokens. This
test parses every ``.py`` under ``plugin/`` (``ast``, nothing is imported or run) and fails on:

- a call to ``subprocess.run`` / ``Popen`` / ``call`` / ``check_call`` / ``check_output`` or
  ``asyncio.create_subprocess_exec`` / ``create_subprocess_shell`` without an ``env=`` keyword
  (an ``env`` hidden inside ``**kwargs`` does not count: the reader must see it);
- ``env=`` given the whole environment again (``os.environ``, ``os.environ.copy()``,
  ``dict(os.environ)``, ``{**os.environ, ...}``);
- one of those functions used without being called (``_run = subprocess.run``): an alias hides the
  later call from this guard;
- ``os.system`` / ``os.popen`` / ``os.exec*`` / ``os.spawn*`` / ``os.posix_spawn*``: a shell or an
  inherited environment; use ``subprocess`` with ``env=`` instead.

Any import form is followed (``import subprocess as sp``, ``from subprocess import run``).
``ALLOWED`` holds the only exceptions, each with its reason; an entry no longer needed fails too.
"""

from __future__ import annotations

import ast
from dataclasses import dataclass
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"

GUARDED = {
    "subprocess": {"run", "Popen", "call", "check_call", "check_output"},
    "asyncio": {"create_subprocess_exec", "create_subprocess_shell"},
}
"""Functions that start a child and take ``env=``."""

OS_FORBIDDEN_PREFIXES = ("system", "popen", "exec", "spawn", "posix_spawn")
"""``os`` functions that start a child: never used in ``plugin/``."""

ALLOWED: dict[tuple[str, str], str] = {
    ("plugin/routines/deliver.py", "subprocess.run"): (
        "the `hermes send` child: Hermes itself, which needs its own configuration and keys to "
        "deliver the message; reviewers accept the hermes child inheriting (map A5). The module "
        "keeps `subprocess.run` as a patchable seam (`_run`) and passes "
        "env={**os.environ, 'HERMES_HOME': home}."
    ),
}
"""``(path from the repository root, qualified name)`` -> why it is allowed."""


@dataclass(frozen=True)
class Finding:
    path: str
    line: int
    name: str
    problem: str

    def __str__(self) -> str:
        return f"{self.path}:{self.line} {self.name}: {self.problem}"


def _is_os_environ(node: ast.AST, os_names: set[str], environ_names: set[str]) -> bool:
    if isinstance(node, ast.Name):
        return node.id in environ_names
    return (
        isinstance(node, ast.Attribute)
        and node.attr == "environ"
        and isinstance(node.value, ast.Name)
        and node.value.id in os_names
    )


def _whole_environ(value: ast.AST, os_names: set[str], environ_names: set[str]) -> bool:
    """``os.environ``, ``os.environ.copy()``, ``dict(os.environ)``, ``{**os.environ, ...}``."""
    if _is_os_environ(value, os_names, environ_names):
        return True
    if isinstance(value, ast.Call):
        func = value.func
        if (
            isinstance(func, ast.Attribute)
            and func.attr == "copy"
            and _is_os_environ(func.value, os_names, environ_names)
        ):
            return True
        if (
            isinstance(func, ast.Name)
            and func.id == "dict"
            and value.args
            and _is_os_environ(value.args[0], os_names, environ_names)
        ):
            return True
    if isinstance(value, ast.Dict):
        return any(
            k is None and _is_os_environ(v, os_names, environ_names)
            for k, v in zip(value.keys, value.values, strict=True)
        )
    return False


class _Scanner(ast.NodeVisitor):
    def __init__(self, path: str) -> None:
        self.path = path
        self.modules: dict[str, str] = {}  # local name -> "subprocess" / "asyncio" / "os"
        self.functions: dict[str, str] = {}  # local name -> "subprocess.run" ...
        self.os_names: set[str] = set()
        self.environ_names: set[str] = set()
        self.findings: list[Finding] = []
        self._called: set[int] = set()

    # imports ------------------------------------------------------------------------------------

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            top = alias.name.split(".")[0]
            local = alias.asname or top
            if alias.name in GUARDED or alias.name == "os":
                self.modules[local] = alias.name
                if alias.name == "os":
                    self.os_names.add(local)
            elif alias.name == "asyncio.subprocess" and alias.asname:
                self.modules[alias.asname] = "asyncio"
            elif top in ("asyncio", "os") and not alias.asname:
                self.modules[top] = top
                if top == "os":
                    self.os_names.add(top)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        mod = node.module or ""
        source = "asyncio" if mod == "asyncio.subprocess" else mod
        for alias in node.names:
            local = alias.asname or alias.name
            if source in GUARDED and alias.name in GUARDED[source]:
                self.functions[local] = f"{source}.{alias.name}"
            elif source == "os" and alias.name == "environ":
                self.environ_names.add(local)
            elif source == "os" and alias.name.startswith(OS_FORBIDDEN_PREFIXES):
                self.functions[local] = f"os.{alias.name}"
            elif source == "asyncio" and alias.name == "subprocess":
                self.modules[local] = "asyncio"

    # names --------------------------------------------------------------------------------------

    def _resolve(self, node: ast.AST) -> str | None:
        if isinstance(node, ast.Name):
            return self.functions.get(node.id)
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
            module = self.modules.get(node.value.id)
            if module == "os":
                return f"os.{node.attr}" if node.attr.startswith(OS_FORBIDDEN_PREFIXES) else None
            if module in GUARDED and node.attr in GUARDED[module]:
                return f"{module}.{node.attr}"
        return None

    def _add(self, node: ast.AST, name: str, problem: str) -> None:
        self.findings.append(Finding(self.path, getattr(node, "lineno", 0), name, problem))

    # checks -------------------------------------------------------------------------------------

    def visit_Call(self, node: ast.Call) -> None:
        name = self._resolve(node.func)
        if name is not None:
            self._called.add(id(node.func))
            if name.startswith("os."):
                self._add(node, name, "starts a child outside subprocess; use subprocess + env=")
            else:
                env = next((kw for kw in node.keywords if kw.arg == "env"), None)
                if env is None:
                    self._add(node, name, "no env= keyword: the child inherits everything")
                elif _whole_environ(env.value, self.os_names, self.environ_names):
                    self._add(node, name, "env= is the whole os.environ again")
        self.generic_visit(node)

    def _reference(self, node: ast.AST) -> None:
        if id(node) in self._called:
            return
        name = self._resolve(node)
        if name is not None:
            self._add(node, name, "used without a call (an alias hides the call from this guard)")

    def visit_Attribute(self, node: ast.Attribute) -> None:
        self._reference(node)
        self.generic_visit(node)

    def visit_Name(self, node: ast.Name) -> None:
        self._reference(node)


def scan_source(source: str, path: str = "<memory>") -> list[Finding]:
    """Findings of one module's source (calls are visited before their ``func`` child)."""
    scanner = _Scanner(path)
    scanner.visit(ast.parse(source, filename=path))
    return scanner.findings


def scan_plugin() -> list[Finding]:
    out: list[Finding] = []
    for file in sorted(PLUGIN.rglob("*.py")):
        rel = file.relative_to(ROOT).as_posix()
        out.extend(scan_source(file.read_text(encoding="utf-8"), rel))
    return out


def _split(findings: list[Finding]) -> tuple[list[Finding], set[tuple[str, str]]]:
    bad = [f for f in findings if (f.path, f.name) not in ALLOWED]
    used = {(f.path, f.name) for f in findings if (f.path, f.name) in ALLOWED}
    return bad, used


# =========================================================================== the guard


def test_every_subprocess_call_in_plugin_passes_env() -> None:
    bad, _used = _split(scan_plugin())
    assert [str(f) for f in bad] == []


def test_every_allowlist_entry_is_still_needed() -> None:
    _bad, used = _split(scan_plugin())
    assert sorted(set(ALLOWED) - used) == []


def test_the_scan_covers_the_plugin() -> None:
    files = list(PLUGIN.rglob("*.py"))
    assert len(files) > 50
    assert any(f.as_posix().endswith("core/extension_setup.py") for f in files)
    assert any(f.as_posix().endswith("routines/deliver.py") for f in files)


# =========================================================================== the scanner itself


@pytest.mark.parametrize(
    "source",
    [
        "import subprocess\nsubprocess.run(['x'])\n",
        "import subprocess\nsubprocess.Popen(['x'], **opts)\n",
        "import subprocess as sp\nsp.check_output(['x'])\n",
        "from subprocess import call\ncall(['x'])\n",
        "from subprocess import check_call as cc\ncc(['x'])\n",
        "import asyncio\nasyncio.create_subprocess_exec('x')\n",
        "from asyncio import create_subprocess_shell\ncreate_subprocess_shell('x')\n",
        "import asyncio.subprocess as asp\nasp.create_subprocess_exec('x')\n",
        "import os, subprocess\nsubprocess.run(['x'], env=os.environ)\n",
        "import os, subprocess\nsubprocess.run(['x'], env=os.environ.copy())\n",
        "import os, subprocess\nsubprocess.run(['x'], env=dict(os.environ))\n",
        "import os, subprocess\nsubprocess.run(['x'], env={**os.environ, 'A': '1'})\n",
        "from os import environ\nimport subprocess\nsubprocess.run(['x'], env=environ)\n",
        "import subprocess\n_run = subprocess.run\n",
        "import subprocess\ndef f(run=subprocess.Popen):\n    return run\n",
        "from subprocess import run\nrunner = run\n",
        "import os\nos.system('x')\n",
        "import os\nos.popen('x')\n",
        "import os\nos.execvp('x', ['x'])\n",
        "from os import spawnlp\nspawnlp(0, 'x', 'x')\n",
    ],
)
def test_scanner_catches(source: str) -> None:
    assert len(scan_source(source)) == 1, source


@pytest.mark.parametrize(
    "source",
    [
        "import subprocess\nsubprocess.run(['x'], env=minimal_env())\n",
        "import subprocess\nsubprocess.Popen(['x'], env=env, **opts)\n",
        "import subprocess\ntry:\n    pass\nexcept subprocess.TimeoutExpired:\n    pass\n",
        "import subprocess\nx = subprocess.DEVNULL\n",
        "import os\nos.environ.get('A')\nos.path.join('a', 'b')\n",
        "def run(x):\n    return x\nrun(['x'])\n",
        "class S:\n    def run(self):\n        return 1\nS().run()\n",
    ],
)
def test_scanner_accepts(source: str) -> None:
    assert scan_source(source) == [], source
