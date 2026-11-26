"""Plan B6, backend (U01-F8, U03-F7, U04-F2): code with no caller is gone, not just labelled.

- ``http.KNOWN_HOSTS`` documents the hosts the plugin really talks to: no ``hackertube.org``.
- The plugin has exactly the four AI tasks it calls (``organize``, ``cleanup_reasons``,
  ``theme_expand``, ``theme_curate``); ``digest`` and ``list_extract`` had no caller and left the
  enum, the ``TaskSpec`` table and the validators.
- The unbuilt Extras are gone: ``core/extras_hn.py`` and ``core/lists.py`` (stubs that raised
  ``NotImplementedError``), their ``BuildSpec``s, ``wiring.get_lists``, ``Graph.lens``, the
  ``ListImporter`` protocol, and ``HttpClient.download_to`` with the HTTP client's file sink.
- The guard fails if any AI task loses its last caller across ``plugin/`` and ``desktop-src/``.
"""

from __future__ import annotations

import dataclasses
import importlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"
DESKTOP = ROOT / "desktop-src"
DEFINERS = {"core/prompts.py", "core/ai.py", "core/types.py"}
"""Files that define or validate the tasks: a mention there is not a caller."""

USED_TASKS = {"organize", "cleanup_reasons", "theme_expand", "theme_curate"}


def _sources() -> list[tuple[str, str]]:
    out = []
    for path in sorted(PLUGIN.rglob("*.py")):
        rel = path.relative_to(PLUGIN).as_posix()
        if rel not in DEFINERS:
            out.append((f"plugin/{rel}", path.read_text(encoding="utf-8")))
    for pattern in ("*.ts", "*.tsx"):
        for path in sorted(DESKTOP.rglob(pattern)):
            rel = path.relative_to(ROOT).as_posix()
            if "node_modules" not in rel and "/test/" not in rel and ".test." not in rel:
                out.append((rel, path.read_text(encoding="utf-8")))
    return out


def _callers(task_value: str) -> list[str]:
    names = re.escape(task_value)
    use = re.compile(
        rf"AiTask\.{names}\b|['\"]tube_{names}['\"]|complete_structured\(\s*['\"]{names}['\"]"
    )
    return [rel for rel, text in _sources() if use.search(text)]


def test_known_hosts_have_no_unimplemented_host() -> None:
    http = importlib.import_module("tube_pkg.core.http")
    assert not [h for h in http.KNOWN_HOSTS if "hackertube" in h]
    src = (PLUGIN / "core" / "http.py").read_text(encoding="utf-8")
    assert "hackertube" not in src


def test_every_ai_task_has_a_caller() -> None:
    P = importlib.import_module("tube_pkg.core.prompts")
    T = importlib.import_module("tube_pkg.core.types")
    assert {t.value for t in T.AiTask} == USED_TASKS
    assert {t.value for t in P.TASKS} == USED_TASKS
    assert not hasattr(P, "UNUSED_TASKS")
    for task in T.AiTask:
        assert _callers(task.value), f"{task.value} has no caller left: remove the task"


def test_docstrings_do_not_claim_the_unused_tasks() -> None:
    ai = importlib.import_module("tube_pkg.core.ai")
    P = importlib.import_module("tube_pkg.core.prompts")
    head = " ".join((ai.__doc__ or "").split()[:40])
    assert "digests" not in head and "list import" not in head
    assert "the 6 AI tasks" not in (P.__doc__ or "")


def test_http_client_has_no_download_to() -> None:
    http = importlib.import_module("tube_pkg.core.http")
    T = importlib.import_module("tube_pkg.core.types")
    assert not hasattr(T.HttpClient, "download_to")
    assert not hasattr(http.HttpClient, "download_to")
    for name in ("DOWNLOAD_TIMEOUT_S", "MAX_DOWNLOAD_BYTES"):
        assert not hasattr(http, name), name
    fields = {f.name for f in dataclasses.fields(http.TransportRequest)}
    assert "sink" not in fields


def test_unbuilt_extras_are_gone() -> None:
    T = importlib.import_module("tube_pkg.core.types")
    wiring = importlib.import_module("tube_pkg.wiring")
    for rel in ("core/extras_hn.py", "core/lists.py"):
        assert not (PLUGIN / rel).exists(), rel
    modules = {spec.module for spec in T.BUILDS}
    assert not modules & {"plugin/core/extras_hn.py", "plugin/core/lists.py"}
    assert not [k for k in T.BUILD_SIGNATURES if "extras_hn" in k or "lists.py" in k]
    assert "lists" not in T.DEPENDENCY_TYPES
    assert T.DEPENDENCY_TYPES["lenses"][1] == "external"
    assert "ListImporter" not in T.PROTOCOLS
    assert not hasattr(T, "ListImporter")
    assert not hasattr(wiring, "get_lists")
    assert not hasattr(wiring.Graph, "lens")


def test_list_import_rpc_methods_are_gone() -> None:
    """V02-F7: ``lists.import`` and ``lists.to_tab`` only ever answered ``conflict`` (the list
    import Extra does not exist): they are not registered, not in the contract, and the module and
    helper that only served them are gone. The Desktop names no RPC method the plugin lacks."""
    import yaml

    wiring = importlib.import_module("tube_pkg.wiring")
    extras = importlib.import_module("tube_pkg.api.extras")
    assert not [m.name for m in wiring.RPC_METHODS if m.name.startswith("lists.")]
    assert not (PLUGIN / "rpc" / "lists.py").exists()
    assert not hasattr(extras, "extras_off")
    rpc = yaml.safe_load((ROOT / "contract" / "rpc.yaml").read_text(encoding="utf-8"))
    methods = set(rpc["methods"])
    assert not [m for m in methods if m.startswith("lists.")]
    assert methods == {m.name for m in wiring.RPC_METHODS}
    schemas = set(rpc.get("components", {}).get("schemas", {}))
    assert not schemas & {"ListImportParams", "ListToTabParams"}
    fallback = (DESKTOP / "lib" / "rpc.ts").read_text(encoding="utf-8")
    assert "'lists." not in fallback
