"""Extension feed handlers: ``GET /ext/feed``, ``POST /ext/videos/state``, ``POST /ext/read``.

Mounted by ``_mount.py`` via ``wiring.ext_handlers``; dependencies by name (``x-deps``). Pure
functions: no process state, no environment, no profile lookup. They read their input with the
**same** functions as the Desktop routes (``core.feed.page_for_query`` and
``core.video_state.parse_change_body``): same tab = same feed. The mount only calls them with an
authenticated device (``auth=True`` routes).

``POST /ext/videos/state`` is a write of the browser (the bar's "Watch later", the Home's quick
actions): like the bar's library writes (``library.py``, rules 2 and 3) it runs in one
transaction and one history group with ``actor=extension`` and the device id in the payload, and
answers the ``change_id`` the bar's Undo sends to ``POST /ext/changes/{id}/undo`` (``null`` when
nothing changed: the video was already in that state). ``POST /ext/read`` stays a user action.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from tube_pkg.api._common import Envelope, contract, ok
from tube_pkg.core import feed as core_feed
from tube_pkg.core import types as T
from tube_pkg.core import video_state as core_state
from tube_pkg.ext import library as ext_library


@contract.real
def get_feed(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    feed: T.FeedEngine,
) -> Envelope:
    """GET /ext/feed — one of ``tab``, ``folder``, ``channel`` (+ ``limit``, ``cursor``)."""
    return ok(core_feed.page_for_query(feed, query))


def _history_of(video_state: Any) -> tuple[T.Db, T.ChangeLog] | None:
    """Database and history of the real video state service (the ones it writes through);
    ``None`` for a service without them, which then writes without history (no Undo)."""
    db = getattr(video_state, "db", None)
    changelog = getattr(video_state, "changelog", None)
    change = getattr(video_state, "change", None)
    if db is None or changelog is None or not callable(change):
        return None
    if not callable(getattr(changelog, "group", None)):
        return None
    return db, changelog


@contract.real
def post_videos_state(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    video_state: T.VideoStateService,
) -> Envelope:
    """POST /ext/videos/state — seen, later, archive, 👍/👎 (same body as the Desktop), as the
    browser: ``{changed, change_id}``."""
    kwargs = core_state.parse_change_body(body)
    ids = kwargs.pop("video_ids")
    hooks = _history_of(video_state)
    if device is None or hooks is None:
        changed = core_state.apply_change(video_state, ids, actor=T.Actor.extension, **kwargs)
        return ok({"changed": int(changed), "change_id": None})
    db, changelog = hooks
    with ext_library.browser_write(db, changelog, device, "Browser: video state") as change_id:
        changed = video_state.change(  # type: ignore[attr-defined]
            ids, actor=T.Actor.extension, record=True, **kwargs
        )
        cid = change_id()
    return ok({"changed": int(changed), "change_id": ext_library.offered_change_id(changelog, cid)})


@contract.real
def post_read(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    refresher: T.Refresher,
) -> Envelope:
    """POST /ext/read ``{kind: channel|folder|all, id?}`` — ``Refresher.mark_read``."""
    body = body or {}
    if not isinstance(body, Mapping):
        raise T.ValidationError("the body must be an object")
    unknown = sorted(set(body) - {"kind", "id"})
    if unknown:
        raise T.ValidationError(f"unknown keys {unknown}")
    try:
        kind = T.ReadScopeKind(body.get("kind"))
    except ValueError as exc:
        raise T.ValidationError(f"invalid kind: {body.get('kind')!r}", field="kind") from exc
    scope_id = body.get("id")
    if scope_id is not None and not isinstance(scope_id, str):
        raise T.ValidationError("id: expected text", field="id")
    if kind is T.ReadScopeKind.all:
        scope_id = None
    elif not scope_id:
        raise T.ValidationError(f"id is required for kind={kind.value}", field="id")
    changed = refresher.mark_read(T.ReadScope(kind, scope_id), actor=T.Actor.user)
    return ok({"changed": int(changed)})
