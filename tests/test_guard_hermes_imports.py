"""Guard: the only Hermes imports in ``plugin/`` are the published ones listed here (plan A7).

Parses every ``plugin/**/*.py`` with ``ast`` and collects each import that is not the standard
library, not the plugin itself (``tube_pkg`` / relative) and not a declared third-party package.
What is left is a Hermes import, and it must be in ``ALLOWED`` for that file, with the reason.
``importlib.import_module`` with a literal name counts as an import; a computed name is only
accepted at the sites in ``DYNAMIC_IMPORT_SITES``, which load plugin or stdlib modules.

A stale entry (allowed but no longer used) also fails, so the list stays the true one.
Adding an entry needs a reason a reviewer accepts: a published seam (``hermes_cli/data/
plugin_api.json``, ``ctx``), or a read-only internal read with a clean fallback.
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"

THIRD_PARTY = frozenset({"certifi", "cryptography", "fastapi", "starlette", "ruamel", "yaml"})
"""Non-Hermes dependencies Hermes ships as core dependencies (U00, theme 10)."""

ALLOWED: dict[str, tuple[frozenset[str], str]] = {
    "agent.redact:redact_sensitive_text": (
        frozenset({"adapters/hermes_llm.py"}),
        "published (plugin_api.json, plugin-llm-access.md): scrub the input before ctx.llm",
    ),
    "gateway.session_context:get_session_env": (
        frozenset({"tools/directive.py"}),
        "published (plugin_api.json, platform plugins): the session's platform for the hook",
    ),
    "hermes_cli.config:load_config_readonly": (
        frozenset({"core/lang.py"}),
        "read-only display.language (no published language seam at v0.23.1); falls back to"
        " the profile's own file, then English",
    ),
    "tools.url_safety:is_safe_url": (
        frozenset({"core/http.py"}),
        "published (plugin_api.json): core's verdict on a literal fake-IP address, so the plugin"
        " follows security.fake_ip_ranges without parsing the config",
    ),
    "hermes_cli.plugin_events": (
        frozenset({"adapters/hermes_llm.py"}),
        "published (plugin_api.json): broadcast_plugin_event for the Desktop pages",
    ),
    "hermes_constants:get_hermes_home": (
        frozenset({"adapters/settings.py", "core/lang.py"}),
        "published (plugin_api.json): the calling profile, read at call time, never set",
    ),
    "plugins.plugin_storage": (
        frozenset({"adapters/storage.py"}),
        "published (plugin_api.json): the profile's plugin-data folder (database path)",
    ),
    "plugins.plugin_storage:plugin_data_dir": (
        frozenset({"wiring.py"}),
        "published (plugin_api.json): the profile's plugin-data folder",
    ),
}

DYNAMIC_IMPORT_SITES: dict[str, str] = {
    "_bootstrap.py": "import_current(): the current tube_pkg generation (V01-F6: moved from"
    " __init__._module, which now calls it)",
    "ext/_filelock.py": "fcntl or msvcrt, picked per system",
    "wiring.py": "service modules of tube_pkg from the generated tables",
}


def _rel(path: Path) -> str:
    return path.relative_to(PLUGIN).as_posix()


def _is_external(module: str) -> bool:
    top = module.split(".")[0]
    return top not in sys.stdlib_module_names and top != "tube_pkg" and top not in THIRD_PARTY


def _imports(tree: ast.AST) -> list[tuple[int, str]]:
    """(line, ``module`` or ``module:name``) of every external import in *tree*."""
    out: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            out.extend((node.lineno, a.name) for a in node.names if _is_external(a.name))
        elif isinstance(node, ast.ImportFrom) and not node.level and node.module:
            if _is_external(node.module):
                out.extend((node.lineno, f"{node.module}:{a.name}") for a in node.names)
        elif isinstance(node, ast.Call):
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", None)
            if name not in ("import_module", "__import__") or not node.args:
                continue
            arg = node.args[0]
            if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
                if _is_external(arg.value):
                    out.append((node.lineno, arg.value))
            else:
                out.append((node.lineno, "<dynamic>"))
    return out


def _scan() -> dict[str, list[tuple[str, int]]]:
    """``import`` → [(file, line)] over ``plugin/``."""
    found: dict[str, list[tuple[str, int]]] = {}
    for path in sorted(PLUGIN.rglob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for line, name in _imports(tree):
            found.setdefault(name, []).append((_rel(path), line))
    return found


def test_only_allowed_hermes_imports() -> None:
    found = _scan()
    problems: list[str] = []
    for name, sites in sorted(found.items()):
        for rel, line in sites:
            if name == "<dynamic>":
                if rel not in DYNAMIC_IMPORT_SITES:
                    problems.append(f"plugin/{rel}:{line}: import with a computed name")
                continue
            files, _reason = ALLOWED.get(name, (frozenset(), ""))
            if rel not in files:
                problems.append(f"plugin/{rel}:{line}: {name} is not an allowed Hermes import")
    assert not problems, "\n".join(problems)


def test_allowlist_has_no_stale_entry() -> None:
    found = _scan()
    stale = [
        f"{name} in {rel}"
        for name, (files, _reason) in ALLOWED.items()
        for rel in files
        if rel not in {r for r, _ in found.get(name, [])}
    ]
    stale += [
        rel for rel in DYNAMIC_IMPORT_SITES if rel not in {r for r, _ in found.get("<dynamic>", [])}
    ]
    assert not stale, "allowed but not used any more: " + ", ".join(stale)


def test_every_entry_has_a_reason() -> None:
    assert all(reason.strip() for _files, reason in ALLOWED.values())
    assert all(reason.strip() for reason in DYNAMIC_IMPORT_SITES.values())
