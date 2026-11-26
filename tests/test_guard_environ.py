"""Guard: the installed plugin reads only a closed list of environment variables (plan B4).

The gateway's environment is process-wide: one value applies to every profile a multiplexed
gateway serves, and an operator can set anything there. A test seam that reads the environment
(``TUBE_DB_PATH`` used to move the database out of the profile and turn the browser launch off;
``PYTEST_CURRENT_TEST`` changed runtime behaviour under pytest) therefore ships a hidden switch in
the installed tree (U01-F6, U05-F8). Tests now inject paths by parameter or fixture
(``adapters/storage.detach``, ``tests/conftest.py``).

How: every ``.py`` under ``plugin/`` is parsed (AST, not imported). Each use of ``os.environ``
(``.get(k)``, ``[k]``, ``k in``, ``.copy()``/whole mapping) and ``os.getenv(k)`` is reduced to the
variable name: a string literal, a module-level string constant (also through ``module.CONST``),
or each item of a module-level tuple of strings iterated by a loop or comprehension. A use whose
name cannot be told statically is ``*`` (the whole environment, or a computed name).

``ALLOWED`` maps ``(file, name)`` to the reason. It is closed both ways: a read missing from it
fails, and an entry no read matches anymore fails too (the list never keeps stale reasons).
"""

from __future__ import annotations

import ast
from collections.abc import Iterator
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"
SKIP_DIRS = {"desktop", "extension", "locales", "node_modules", "__pycache__"}

ANY = "*"

ALLOWED: dict[tuple[str, str], str] = {
    ("plugin/core/netaddresses.py", "WSL_DISTRO_NAME"): (
        "WSL has no interface list worth showing: the presence of this variable is the"
        " signal that the answer is empty with reason=wsl"
    ),
    ("plugin/adapters/storage.py", "USERPROFILE"): (
        "Windows: is the database under the user's own folder (its access list)?"
    ),
    ("plugin/adapters/storage.py", "LOCALAPPDATA"): "Windows: same check as USERPROFILE",
    ("plugin/adapters/storage.py", "APPDATA"): "Windows: same check as USERPROFILE",
    ("plugin/adapters/settings.py", "HERMES_HOME"): (
        "outside Hermes only (hermes_constants not importable): the same variable Hermes reads"
    ),
    ("plugin/routines/_header.py", "HERMES_HOME"): (
        "cron script cross-check: a warning when it differs from the shim's profile; never used"
        " to choose the profile"
    ),
    ("plugin/routines/deliver.py", "TUBE_NO_DIRECT_SEND"): (
        "documented operator switch (plugin/README.md) that turns the direct `hermes send` off"
    ),
    ("plugin/routines/deliver.py", ANY): (
        "environment of the `hermes send` child: the one documented exception of the subprocess"
        " guard (tests/test_guard_subprocess.py), the user's own `hermes` command"
    ),
    ("plugin/routines/cover.py", "TUBE_NO_COVERS"): (
        "documented operator switch (plugin/README.md) that turns the routine cover images off"
        " (no request to i.ytimg.com in the cron run)"
    ),
    ("plugin/core/child_env.py", ANY): (
        "the allowlist filter itself: copies only PATH, HOME, locale and the platform's few"
        " variables for a child process"
    ),
    ("plugin/core/extension_setup.py", ANY): (
        "read-only platform probes: WSL detection (WSL_DISTRO_NAME/WSL_INTEROP) and the browser"
        " install folders (PROGRAMFILES, LOCALAPPDATA); children get child_env.minimal_env()"
    ),
    ("plugin/_bootstrap.py", "TUBE_NO_RELOAD"): (
        "documented operator switch (plugin/README.md, Code reload) that turns the hot reload"
        " off: new code waits for the next start of Hermes. The test session sets it too"
    ),
    ("plugin/tools/directive.py", ANY): (
        "outside the gateway, the session variables (HERMES_SESSION_*) come from the process"
        " environment, as gateway.session_context.get_session_env does"
    ),
}
"""``(file, variable)`` → why the installed plugin may read it."""

FORBIDDEN = ("TUBE_DB_PATH", "PYTEST_CURRENT_TEST")
"""Test seams that must never come back (plan B4)."""


def _files() -> Iterator[Path]:
    for path in sorted(PLUGIN.rglob("*.py")):
        if not SKIP_DIRS.intersection(path.relative_to(PLUGIN).parts):
            yield path


def _constants(tree: ast.Module) -> dict[str, object]:
    """Module-level ``NAME = "str"`` and ``NAME = ("a", "b")`` of one file."""
    out: dict[str, object] = {}
    for node in tree.body:
        targets: list[ast.expr] = []
        value: ast.expr | None = None
        if isinstance(node, ast.Assign):
            targets, value = list(node.targets), node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            targets, value = [node.target], node.value
        for target in targets:
            if not isinstance(target, ast.Name) or value is None:
                continue
            if isinstance(value, ast.Constant) and isinstance(value.value, str):
                out[target.id] = value.value
            elif isinstance(value, ast.Tuple | ast.List) and all(
                isinstance(e, ast.Constant) and isinstance(e.value, str) for e in value.elts
            ):
                out[target.id] = tuple(e.value for e in value.elts)  # type: ignore[union-attr]
    return out


def _all_constants() -> dict[str, object]:
    merged: dict[str, object] = {}
    for path in _files():
        merged.update(_constants(ast.parse(path.read_text(encoding="utf-8"))))
    return merged


def _is_environ(node: ast.AST) -> bool:
    return (
        isinstance(node, ast.Attribute)
        and node.attr == "environ"
        and isinstance(node.value, ast.Name)
        and node.value.id == "os"
    )


def _is_getenv(node: ast.AST) -> bool:
    return (
        isinstance(node, ast.Attribute)
        and node.attr == "getenv"
        and isinstance(node.value, ast.Name)
        and node.value.id == "os"
    )


class _Reads(ast.NodeVisitor):
    def __init__(self, local: dict[str, object], every: dict[str, object]) -> None:
        self.local = local
        self.every = every
        self.loops: dict[str, tuple[str, ...]] = {}
        self.found: list[tuple[int, str]] = []
        self._claimed: set[int] = set()

    # loop variables over a module-level tuple of strings
    def _bind(self, target: ast.expr, iterable: ast.expr) -> None:
        if isinstance(target, ast.Name) and isinstance(iterable, ast.Name):
            value = self.local.get(iterable.id)
            if isinstance(value, tuple):
                self.loops[target.id] = value

    def visit_For(self, node: ast.For) -> None:
        self._bind(node.target, node.iter)
        self.generic_visit(node)

    def _visit_comp(
        self, node: ast.ListComp | ast.SetComp | ast.GeneratorExp | ast.DictComp
    ) -> None:
        for gen in node.generators:
            self._bind(gen.target, gen.iter)
        self.generic_visit(node)

    visit_ListComp = _visit_comp
    visit_SetComp = _visit_comp
    visit_GeneratorExp = _visit_comp
    visit_DictComp = _visit_comp

    def _names(self, key: ast.expr | None) -> tuple[str, ...]:
        if isinstance(key, ast.Constant) and isinstance(key.value, str):
            return (key.value,)
        if isinstance(key, ast.Name):
            if key.id in self.loops:
                return self.loops[key.id]
            value = self.local.get(key.id)
            if isinstance(value, str):
                return (value,)
        if isinstance(key, ast.Attribute):
            value = self.every.get(key.attr)
            if isinstance(value, str):
                return (value,)
        return (ANY,)

    def _record(self, node: ast.AST, names: tuple[str, ...]) -> None:
        self._claimed.add(id(node))
        for name in names:
            self.found.append((getattr(node, "lineno", 0), name))

    def visit_Call(self, node: ast.Call) -> None:
        func = node.func
        if isinstance(func, ast.Attribute) and _is_environ(func.value) and func.attr == "get":
            self._record(func.value, self._names(node.args[0] if node.args else None))
        elif _is_getenv(func):
            self._record(func, self._names(node.args[0] if node.args else None))
        self.generic_visit(node)

    def visit_Subscript(self, node: ast.Subscript) -> None:
        if _is_environ(node.value):
            self._record(node.value, self._names(node.slice))
        self.generic_visit(node)

    def visit_Compare(self, node: ast.Compare) -> None:
        if len(node.comparators) == 1 and _is_environ(node.comparators[0]):
            if isinstance(node.ops[0], ast.In | ast.NotIn):
                self._record(node.comparators[0], self._names(node.left))
        self.generic_visit(node)

    def visit_Attribute(self, node: ast.Attribute) -> None:
        if _is_environ(node) and id(node) not in self._claimed:
            self._record(node, (ANY,))  # the whole mapping (passed on, copied, iterated)
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        if node.module == "os" and any(a.name in ("environ", "getenv") for a in node.names):
            self._record(node, (ANY,))
        self.generic_visit(node)


def environ_reads() -> list[tuple[str, int, str]]:
    """``(file, line, variable)`` of every environment read in ``plugin/``."""
    every = _all_constants()
    out: list[tuple[str, int, str]] = []
    for path in _files():
        tree = ast.parse(path.read_text(encoding="utf-8"))
        visitor = _Reads(_constants(tree), every)
        # calls and subscripts first, so their os.environ is claimed before visit_Attribute
        for node in ast.walk(tree):
            if isinstance(node, ast.For | ast.comprehension):
                target = node.target
                iterable = node.iter
                visitor._bind(target, iterable)
        visitor.visit(tree)
        rel = path.relative_to(ROOT).as_posix()
        out.extend((rel, line, name) for line, name in visitor.found)
    return out


def test_environment_reads_are_allowlisted() -> None:
    unexpected = [r for r in environ_reads() if (r[0], r[2]) not in ALLOWED]
    assert not unexpected, (
        "environment reads outside the closed list (add a reason or remove):\n"
        + ("\n".join(f"  {f}:{line} {name}" for f, line, name in unexpected))
    )


def test_allowlist_has_no_stale_entries() -> None:
    seen = {(f, name) for f, _line, name in environ_reads()}
    stale = sorted(set(ALLOWED) - seen)
    assert not stale, f"allowlist entries no read matches anymore: {stale}"


def test_test_seams_never_read() -> None:
    hits = [r for r in environ_reads() if r[2] in FORBIDDEN]
    assert not hits, f"test-only switches read by the installed plugin: {hits}"
    for path in _files():
        text = path.read_text(encoding="utf-8")
        for name in FORBIDDEN:
            assert f'"{name}"' not in text, f"{path.relative_to(ROOT)} still names {name}"


def test_guard_sees_every_read_shape() -> None:
    """Self-check of the scanner on a synthetic module."""
    src = (
        "import os\n"
        'A = "ALPHA"\n'
        'NAMES = ("N1", "N2")\n'
        "os.environ.get(A)\n"
        'os.environ["BETA"]\n'
        'os.getenv("GAMMA")\n'
        '"DELTA" in os.environ\n'
        "[os.environ.get(n) for n in NAMES]\n"
        "dict(os.environ)\n"
    )
    tree = ast.parse(src)
    visitor = _Reads(_constants(tree), {})
    visitor.visit(tree)
    assert sorted(name for _line, name in visitor.found) == sorted(
        ["ALPHA", "BETA", "GAMMA", "DELTA", "N1", "N2", ANY]
    )


def test_every_operator_switch_is_documented() -> None:
    """Each ``TUBE_*`` switch the installed plugin reads is written in the plugin's README, where
    the operator finds it (review F-19)."""
    readme = (ROOT / "plugin" / "README.md").read_text(encoding="utf-8")
    switches = sorted({name for _file, name in ALLOWED if name.startswith("TUBE_")})
    assert switches
    assert [name for name in switches if f"`{name}=1`" not in readme] == []
