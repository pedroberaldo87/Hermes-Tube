"""Plan B13 (U05-F4, U06-F5, decision D3): who can approve unsubscriptions.

D3: approval only from the Desktop (the ``cleanup.approve`` RPC) and from the local Hermes CLI
(``/tube cleanup`` where the surface is ``cli``). On a messaging gateway (Telegram, Discord,
Slack...) ``/tube cleanup`` lists the candidates and points to the Desktop: any user the gateway
admits can DM the bot, so a DM is not the account owner's click.

The plugin RPC handler gets ``handler(params, session_id=...)`` and nothing else at v0.23.1
(``gateway/session_plugin_rpc.py``), so the docstring must not claim to know the caller.
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fakes import FakeClock, FakeCtx, FakeLLM, build_fake_world
from fakes import seed_world as _seed_world

from tube_pkg import commands
from tube_pkg.rpc import cleanup as rpc_cleanup
from tube_pkg.tools import _impl as tools_impl
from tube_pkg.tools import catalog as tools_catalog

GATEWAYS = ("telegram", "discord", "slack", "whatsapp", "signal", "matrix")


class SurfaceCtx(FakeCtx):
    def __init__(self, surface: str, **kw: Any) -> None:
        super().__init__(**kw)
        self.surface = surface

    def session_surface(self) -> str:
        return self.surface


def _press_everything(question: str, choices: list) -> str:
    """A user who presses the approving button every time it is offered."""
    values = [str(c["value"]) for c in choices]
    for value in values:
        if value.startswith("approve-"):
            return value
    return "review" if "review" in values else values[-1]


@pytest.fixture
def w(db: Any, clock: FakeClock, wire: Any) -> Any:
    world = build_fake_world(db, clock=clock, llm=FakeLLM(auto=True))
    world.seed = _seed_world(world)
    wire.use_world(world)
    world.cleanup.propose(
        [world.seed.channels["mkbhd"], world.seed.channels["veritasium"]], reason="Proposed."
    )
    world.cleanup.scan()
    return world


@pytest.fixture
def approve_calls(w: Any, monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    calls: list[Any] = []
    real = w.cleanup.approve

    def spy(*args: Any, **kwargs: Any) -> Any:
        calls.append((args, kwargs))
        return real(*args, **kwargs)

    monkeypatch.setattr(w.cleanup, "approve", spy)
    return calls


def _queue(world: Any) -> list[dict[str, Any]]:
    return world.db.query("SELECT * FROM unsub_queue")


@pytest.mark.parametrize("platform", GATEWAYS)
@pytest.mark.parametrize("args", ["cleanup", "faxina", "cleanup new"])
def test_gateway_dm_cannot_approve(
    w: Any, approve_calls: list[Any], platform: str, args: str
) -> None:
    ctx = SurfaceCtx(platform).script_choices(*([_press_everything] * 20))
    out = commands.handle(args, ctx=ctx, platform=platform, source=SimpleNamespace(chat_type="dm"))
    assert approve_calls == [], "a gateway DM reached Cleanup.approve"
    assert _queue(w) == [], "a gateway DM put items in unsub_queue"
    assert not any(str(c["value"]).startswith("approve-") for _q, ch in ctx.asked for c in ch), (
        "a gateway DM was offered the confirmation button"
    )
    # it still lists, and points to the Desktop
    assert "Desktop" in out
    assert "Nerdologia" in out or "MKBHD" in out or "Veritasium" in out, out


def test_desktop_rpc_can_approve(w: Any) -> None:
    ids = sorted({c.channel_id for c in w.cleanup.latest_scan().candidates})[:2]
    env = rpc_cleanup.cleanup_approve({"channel_ids": ids}, session_id=None)
    assert env["ok"] is True, env
    rows = _queue(w)
    assert sorted(r["channel_id"] for r in rows) == ids
    assert {r["approved_via"] for r in rows} == {"desktop_rpc"}
    assert {r["status"] for r in rows} == {"approved"}


def test_local_cli_can_approve(w: Any) -> None:
    ctx = SurfaceCtx("cli").script_choices(*([_press_everything] * 20))
    out = commands.handle("cleanup", ctx=ctx)
    rows = _queue(w)
    assert rows, out
    assert {r["approved_via"] for r in rows} == {"ask_choice"}


@pytest.mark.parametrize("surface", ["desktop", "tui", "acp", "cron", "", "local"])
def test_other_local_surfaces_list_without_asking(w: Any, surface: str) -> None:
    ctx = SurfaceCtx(surface).script_choices(*([_press_everything] * 20))
    out = commands.handle("cleanup", ctx=ctx)
    assert ctx.asked == [] and _queue(w) == []
    assert "Desktop" in out


def test_rpc_docstring_does_not_claim_caller_identity() -> None:
    doc = " ".join((rpc_cleanup.__doc__ or "").split())
    assert "only the Desktop calls them" not in doc
    assert "any client" in doc.lower(), "say who can really call the RPC"
    assert "Run now" in doc, "name the human gate that runs the queue"


def test_texts_no_longer_send_chat_users_to_approve() -> None:
    texts = [tools_impl.__doc__ or "", tools_catalog.__doc__ or ""]
    texts += [str(v) for v in vars(tools_impl).values() if isinstance(v, str)]
    texts += [t.description for t in tools_catalog.TOOLS] if hasattr(tools_catalog, "TOOLS") else []
    texts += [commands._t(lang, "cleanup_local") for lang in ("en", "pt")]
    texts += [commands.__doc__ or ""]
    joined = "\n".join(texts)
    for stale in ("on Telegram", "no Telegram", "chat app with buttons"):
        assert stale not in joined, stale
    src = Path(commands.__file__).read_text(encoding="utf-8")
    assert "with /tube cleanup on Telegram" not in src
