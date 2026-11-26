"""Guard: English first in the plugin's code (plan B26, decision D8; U04-F3).

String literals in ``plugin/**/*.py`` (outside ``locales/``, ``desktop``, ``extension``) must not
contain common Portuguese words from ``PT_WORDS`` (the list of ``tests/test_lang_sweep.py``).
Identifiers stored as data (tab names, cron job names, keys) are English; Portuguese reaches the
person only through translated text.

Skipped by structure (the Portuguese side of a translated text, which is how the code carries
pt-BR next to English):

- values under a ``"pt"``/``"pt-BR"`` key of a dict literal (text tables);
- the pt argument of ``pick(lang, pt, en)`` and of ``<env>.t(pt, en)``;
- a keyword argument ``X=`` when the same call has ``X_en=`` (``RoutineSpec(title=…,
  title_en=…)``), and a ``pt=`` keyword;
- the Portuguese command aliases after ``/tube`` (``/tube faxina``: the command also accepts the
  English word; what the person types is input, not output).

Everything else that is Portuguese must be listed in ``ALLOWED`` by ``(file, scope)`` with the
reason; *scope* is the innermost enclosing function or class (``Class.method``), the module-level
name assigned, or ``__doc__`` (module docstring). The list is closed both ways: a new hit fails,
and an entry that matches nothing fails too.
"""

from __future__ import annotations

import ast
import re
from collections.abc import Iterator
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"
SKIP_DIRS = {"desktop", "desktop-src", "extension", "locales", "node_modules", "__pycache__"}

PT_WORDS = frozenset(
    (
        "não nenhum nenhuma nada vídeo vídeos canal canais pasta pastas aba abas faxina triar "
        "triagem rotina rotinas instalar instalada instaladas cancelar remover removidas novos "
        "novo próximo extensão fila resumo ajuda assunto parar pular depois salvar agora você "
        "modelo horário entregar perfil inscrição inscrições buscas aprovado aprovados conectada "
        "desconectada sem para está já até mais outro outros uso erro descrição favorito favoritos "
        "tudo marcados parados ignorados manutenção cada quando só nunca dia mês arquivar visto "
        "confirmar varredura prévia tema exemplos sementes mensal"
    ).split()
)
"""Fixed list: the words of ``test_lang_sweep.PT_WORDS`` plus ``mensal``."""

COMMAND_ALIASES = frozenset(
    "faxina triar triagem tema temas assunto abas rotinas ajuda remover instalar".split()
)
"""Portuguese words ``/tube`` accepts next to the English ones (``commands.py``)."""

PT_KEYS = frozenset({"pt", "pt-br", "pt_br"})

ALLOWED: dict[tuple[str, str], str] = {
    # ---- user input and user data the plugin parses
    ("plugin/core/channels.py", "_FALSE"): "query flag values a person may type ('não')",
    ("plugin/core/youtube.py", "_ZERO_COUNT_RE"): "YouTube's pt-BR page text ('nenhum vídeo')",
    ("plugin/core/youtube.py", "_UNIT_ALIASES"): "YouTube's pt-BR relative dates ('há 3 dias')",
    ("plugin/core/youtube.py", "_PT_WORDS"): "stopwords dropped from pt-BR titles (matching)",
    ("plugin/core/youtube.py", "_selected_videos_tab"): "YouTube's pt-BR tab label ('Vídeos')",
    ("plugin/tools/_impl.py", "run_channels"): "'sem pasta' accepted from the model or person",
    ("plugin/core/prompts.py", "TASKS"): (
        "worked examples of a pt-BR user's data (input language pt-BR) for the model"
    ),
    # ---- /tube: the subcommand ids are the Portuguese aliases (commands.py, another unit)
    ("plugin/commands.py", "__doc__"): "documents the /tube aliases",
    ("plugin/commands.py", "SUBCOMMANDS"): "internal subcommand ids (the pt aliases)",
    ("plugin/commands.py", "_ALIASES"): "words /tube accepts (user input) → subcommand id",
    ("plugin/commands.py", "_dispatch"): "internal subcommand ids (the pt aliases)",
    ("plugin/commands.py", "handle"): "internal subcommand id 'ajuda'",
    ("plugin/commands.py", "_parse_count"): "documents 'triar [n]'",
    ("plugin/commands.py", "_REMOVE_WORDS"): "'remover' accepted from the person (input)",
    # ---- the translated display side (pt next to en, not caught by the structural rules)
    ("plugin/core/lang.py", "_BUILTIN_TABS"): "(pt, en) display names of the built-in tabs",
    ("plugin/routines/compose.py", "_GROUP_LABEL"): "(pt, en) cleanup group labels",
    # ---- 0.1.0 names kept on purpose (plan B26 migration)
    ("plugin/core/types.py", "LEGACY_ROUTINE_KEYS"): "0.1.0 routine keys the migration renames",
    ("plugin/core/tabs.py", "LEGACY_BUILTIN_NAMES"): "0.1.0 tab names the migration renames",
    ("plugin/routines/catalog.py", "ROUTINES"): (
        "script file names (bom_dia.py …): shims installed by 0.1.0 run them by name"
    ),
    # V02-F5: each legacy script's docstring names the 0.1.0 key it was installed under
    ("plugin/routines/bom_dia.py", "__doc__"): "names its 0.1.0 key ('bom-dia')",
    ("plugin/routines/favoritos.py", "__doc__"): "names its 0.1.0 key ('favoritos')",
    ("plugin/routines/faxina_mensal.py", "__doc__"): "names its 0.1.0 key ('faxina-mensal')",
    ("plugin/routines/pasta_novos.py", "__doc__"): "names its 0.1.0 key ('pasta-novos')",
    ("plugin/routines/resumo_pasta.py", "__doc__"): "names its 0.1.0 key ('resumo-pasta')",
}
"""``(file, scope)`` → why Portuguese is right there."""


def _files() -> Iterator[Path]:
    for path in sorted(PLUGIN.rglob("*.py")):
        if not SKIP_DIRS.intersection(path.relative_to(PLUGIN).parts):
            yield path


_WORD = re.compile(r"[A-Za-zÀ-ÿ]+")
_COMMAND = re.compile(r"/tube\s+(\w+)(?:\s+(\w+))?")


def pt_words(text: str) -> list[str]:
    def drop_alias(m: re.Match[str]) -> str:
        words = [w for w in m.groups() if w]
        kept = [w for w in words if w.lower() not in COMMAND_ALIASES]
        return "/tube " + " ".join(kept)

    text = _COMMAND.sub(drop_alias, text)
    return sorted({w.lower() for w in _WORD.findall(text) if w.lower() in PT_WORDS})


def _skipped(tree: ast.AST) -> set[int]:
    """``id`` of every node on the Portuguese side of a translated text."""
    out: set[int] = set()

    def take(node: ast.AST) -> None:
        out.update(id(n) for n in ast.walk(node))

    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            for key, value in zip(node.keys, node.values, strict=True):
                if isinstance(key, ast.Constant) and str(key.value).lower() in PT_KEYS:
                    take(value)
        elif isinstance(node, ast.Call):
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
            if name == "pick" and len(node.args) >= 2:
                take(node.args[1])
            if name == "t" and isinstance(func, ast.Attribute) and len(node.args) == 2:
                take(node.args[0])
            given = {kw.arg for kw in node.keywords if kw.arg}
            for kw in node.keywords:
                if kw.arg and (kw.arg == "pt" or f"{kw.arg}_en" in given):
                    take(kw.value)
    return out


def _scopes(tree: ast.Module) -> dict[int, str]:
    """``id`` of each node → its scope name (see the module docstring)."""
    out: dict[int, str] = {}

    def visit(node: ast.AST, scope: str) -> None:
        for child in ast.iter_child_nodes(node):
            name = scope
            if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
                name = child.name if scope == "<module>" else f"{scope}.{child.name}"
                name = name.split(".", 1)[-1] if scope.count(".") >= 1 else name
            elif scope == "<module>" and isinstance(child, ast.Assign | ast.AnnAssign):
                targets = child.targets if isinstance(child, ast.Assign) else [child.target]
                first = targets[0]
                if isinstance(first, ast.Name):
                    name = first.id
            out[id(child)] = name
            visit(child, name)

    visit(tree, "<module>")
    if tree.body and isinstance(tree.body[0], ast.Expr):
        doc = tree.body[0].value
        if isinstance(doc, ast.Constant) and isinstance(doc.value, str):
            out[id(doc)] = "__doc__"
    return out


def portuguese_literals() -> list[tuple[str, str, int, list[str]]]:
    """``(file, scope, line, words)`` of every Portuguese literal not skipped by structure."""
    found: list[tuple[str, str, int, list[str]]] = []
    for path in _files():
        tree = ast.parse(path.read_text(encoding="utf-8"))
        skipped = _skipped(tree)
        scopes = _scopes(tree)
        rel = path.relative_to(ROOT).as_posix()
        for node in ast.walk(tree):
            if not (isinstance(node, ast.Constant) and isinstance(node.value, str)):
                continue
            if id(node) in skipped:
                continue
            words = pt_words(node.value)
            if words:
                found.append((rel, scopes.get(id(node), "<module>"), node.lineno, words))
    return found


def test_no_portuguese_literals_outside_the_allowlist() -> None:
    bad = [hit for hit in portuguese_literals() if (hit[0], hit[1]) not in ALLOWED]
    assert not bad, "Portuguese in plugin code (translate, or allowlist with a reason):\n" + (
        "\n".join(f"  {f}:{line} [{scope}] {words}" for f, scope, line, words in bad)
    )


def test_allowlist_has_no_stale_entries() -> None:
    seen = {(f, scope) for f, scope, _line, _words in portuguese_literals()}
    stale = sorted(set(ALLOWED) - seen)
    assert not stale, f"allowlist entries nothing matches anymore: {stale}"


def test_identifiers_stored_as_data_are_english() -> None:
    from tube_pkg.core import tabs
    from tube_pkg.core import types as T
    from tube_pkg.routines import catalog

    for key in T.ROUTINE_KEYS:
        assert not pt_words(key.replace("-", " ")), key
        assert not pt_words(catalog.job_name(key).replace("-", " ")), key
    for draft in tabs.BUILTIN_DRAFTS:
        assert not pt_words(f"{draft.id} {draft.name}"), draft


def test_guard_sees_the_shapes_it_must() -> None:
    src = (
        '"""Módulo."""\n'
        'A = "Tudo novo"\n'
        'T = {"pt": {"x": "Nenhum vídeo"}, "en": {"x": "No video"}}\n'
        "def f(env, lang):\n"
        '    env.t("Sem vídeo", "No video")\n'
        '    pick(lang, "Sem vídeo", "No video")\n'
        '    Spec(title="Faxina", title_en="Cleanup")\n'
        '    return "use /tube faxina", "Faxina do mês"\n'
    )
    tree = ast.parse(src)
    skipped, scopes = _skipped(tree), _scopes(tree)
    hits = [
        (scopes.get(id(n), "<module>"), pt_words(n.value))
        for n in ast.walk(tree)
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in skipped
        if pt_words(n.value)
    ]
    assert sorted(hits) == [("A", ["novo", "tudo"]), ("f", ["faxina", "mês"])]
