"""Extension handlers of ``plugin/ext/library.py``.

The browser's library, actions and preferences (ext-protocol.md §6, "Browser library and
actions"). Every handler goes through the services the Desktop uses (``ChannelService``,
``TaxonomyService``, ``ChangeLog``, ``BrowserPrefsService``, ``PlaylistService``); none writes
SQL of its own.

Server rules, each one enforced here:

1. **Scope** — the writes only change a channel's folder and ⭐, follow a channel, create, ⭐ and
   reorder folders, the browser preferences and local playlist items (and, in ``feed.py``, a
   video's state: "Watch later"). No handler receives the
   cleanup service; nothing here reaches the unsubscribe queue, sets a relation to ``ex`` or
   ``subscribed``, renames or deletes a folder, or deletes a channel.
2. **History** — every channel/folder write, every playlist add and every video state change
   (``feed.py``) runs in one transaction and one history group with ``actor=extension``;
   ``changes.attributed`` stores the device id in each entry's payload. The answer's
   ``change_id`` (newest entry of the group, ``null`` when nothing changed) undoes the whole
   request. A playlist add records only the videos it added (``playlist_add``); one already in
   the playlist changes nothing. Preferences are not history, like the Desktop's.
3. **Undo** — ``undo_change`` only undoes groups whose every entry has ``actor=extension`` and
   the requesting device's id (otherwise ``undo_refused``/``other_actor``) and whose actions are
   the ones these routes write, with nothing in the undo data beyond what they change (a sync's
   ``ex`` marking, a rename, a relation going back to ``ex``/``subscribed`` →
   ``undo_refused``/``not_undoable``). It also refuses (``not_undoable``) when a later entry,
   not undone and outside the group, mentions a channel or folder the undo would put back: an
   old state never overwrites a newer choice, and undoing a follow never deletes a channel that
   was organized since. For videos: a later ``video_state`` entry on the same video, or a video
   whose state is no longer what the change set (a sync marked it watched), refuses; a playlist
   add refuses when one of its items is gone or was added again since (or the playlist is gone).
   The checks run inside the undo transaction
   (``ChangeLog.undo(guard=...)``). A write the browser could never undo answers
   ``change_id: null`` (following an ``ex`` channel), so the bar offers no Undo that fails.
4. **Closed bodies** — an unknown field, a wrong type or a value out of range → ``invalid`` (422)
   before anything is written. Limits are the Desktop's: folder name 1–200 characters,
   sibling-only reorder (at most ``MAX_REORDER_IDS`` ids), 1–200 video ids. A folder created
   here sits at most ``MAX_FOLDER_DEPTH`` levels deep, and none is created once the library has
   ``MAX_FOLDERS`` (the tree is also walked without recursion, so a deeper one written from
   outside never breaks ``GET /ext/library``).
5. **Busy database** — ``database is locked`` becomes ``busy`` (409) on reads and writes; a write
   rolls back whole. Any other failure becomes ``internal`` without the exception text.

Following uses the same path as pasting a channel in Hermes (``ChannelService.add``); when the
channel is not known yet, that path asks YouTube once, inside ``FOLLOW_DEADLINE_S``. Past the
deadline the route answers ``timeout`` and the lookup keeps going (the channel lands later and its
first videos are fetched then); the same request sent again meanwhile joins the running lookup.

Mounted by ``_mount.py`` through ``wiring.ext_handlers``; dependencies by name (``x-deps``). Pure
functions: no ``os.environ`` and no ``get_hermes_home()``.
"""

from __future__ import annotations

import contextlib
import contextvars
import functools
import logging
import re
import sqlite3
import threading
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from typing import Any

from tube_pkg._id import PLUGIN_ID
from tube_pkg.api._common import Envelope, contract, error_envelope, fail, ok
from tube_pkg.core import background
from tube_pkg.core import changes as core_changes
from tube_pkg.core import playlists as core_playlists
from tube_pkg.core import prefs as core_prefs
from tube_pkg.core import types as T
from tube_pkg.core import video_state as core_video_state

log = logging.getLogger(__name__)

MAX_NAME = 200
"""Folder name limit (the Desktop's ``taxonomy.MAX_NAME``)."""
MAX_REORDER_IDS = 500
"""Ids per reorder request (only sibling folders can be reordered anyway)."""
MAX_PLAYLIST_VIDEOS = 200
"""Video ids per request (the Desktop's ``api/playlists.MAX_BATCH``)."""
MAX_FOLDER_DEPTH = 10
"""Deepest level a folder created from the browser may sit at (a root folder is level 1)."""
MAX_FOLDERS = 500
"""Folders in the library past which the browser stops creating new ones (Hermes is not limited)."""
MAX_FOLLOW_TEXT = 300
MAX_PATH_ID = 120
FOLLOW_DEADLINE_S = 1.8
"""Deadline of ``POST /ext/channels/follow`` before answering ``timeout`` (the Desktop's add)."""

UNDOABLE_ACTIONS = frozenset(
    {
        T.ChangeAction.channel_add,
        T.ChangeAction.channel_update,
        T.ChangeAction.channel_move,
        T.ChangeAction.folder_create,
        T.ChangeAction.folder_update,
        T.ChangeAction.folder_reorder,
        T.ChangeAction.video_state,
        T.ChangeAction.playlist_add,
    }
)
"""History actions the browser routes write (and so the only ones the browser may undo)."""

_CHANNEL_UPDATE_KEYS = frozenset({"folder_id", "favorite"})
_CHANNEL_ADD_KEYS = frozenset({"relation", "unsubscribed_at", "folder_id"})
_FOLDER_UPDATE_KEYS = frozenset({"favorite"})
_RESTORABLE_RELATIONS = frozenset({T.Relation.followed.value, T.Relation.ignored.value})

_CHANNEL_ID = re.compile(r"UC[A-Za-z0-9_-]{22}")
_HANDLE = re.compile(r"@[\w.\-·]{1,100}", re.UNICODE)
_VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}")
_CHANGE_ID = re.compile(r"[1-9][0-9]{0,17}")
_STR_OR_NULL = (str, type(None))

OTHER_ACTOR_MESSAGE = "This change was not made in the browser; undo it in Hermes"
OTHER_DEVICE_MESSAGE = "This change was made in another browser; undo it in Hermes"
NOT_UNDOABLE_MESSAGE = "This change cannot be undone from the browser; undo it in Hermes"
CHANGED_SINCE_MESSAGE = "This was changed again since; undo it in Hermes"
BUSY_MESSAGE = "The library is busy right now; try again in a moment"


# =========================================================================== plumbing


def _is_lock_error(exc: BaseException) -> bool:
    if not isinstance(exc, sqlite3.OperationalError):
        return False
    text = str(exc).lower()
    return "locked" in text or "busy" in text


def _enveloped(fn: Callable[..., Envelope]) -> Callable[..., Envelope]:
    """Always an envelope: ``TubeError`` → its code; a locked database → ``busy``; anything else
    → ``internal`` (logged, no exception text). A direct call answers like the server."""

    @functools.wraps(fn)
    def wrapper(
        device: T.Device | None,
        body: Mapping[str, Any] | None,
        query: Mapping[str, str],
        **deps: Any,
    ) -> Envelope:
        if device is None:
            return fail("unauthorized", "Bearer device token required")
        try:
            return fn(device, body, query or {}, **deps)
        except T.TubeError as exc:
            return error_envelope(exc)
        except background.Stopped:
            # a code reload stopped the work before it wrote anything: the browser may send it
            # again in a moment (the new code answers it)
            log.info("%s: %s stopped for a code reload; nothing changed", PLUGIN_ID, fn.__name__)
            return fail("busy", BUSY_MESSAGE)
        except Exception as exc:  # noqa: BLE001 — the extension always gets an envelope
            if _is_lock_error(exc):
                log.warning("%s: %s: database busy", PLUGIN_ID, fn.__name__)
                return fail("busy", BUSY_MESSAGE)
            log.error("%s: %s failed", PLUGIN_ID, fn.__name__, exc_info=exc)
            return fail("internal", "internal error")

    return wrapper


def _body(
    body: Mapping[str, Any] | None, allowed: frozenset[str], *, required: Sequence[str] = ()
) -> Mapping[str, Any]:
    """Closed JSON object: unknown key → ``invalid``; a missing required key → ``invalid``."""
    if not isinstance(body, Mapping):
        raise T.ValidationError("body must be a JSON object")
    extra = sorted(str(k) for k in body if k not in allowed)
    if extra:
        raise T.ValidationError(f"unknown field: {', '.join(extra)}", field=extra[0])
    for key in required:
        if key not in body:
            raise T.ValidationError(f"{key}: required", field=key)
    if not body:
        raise T.ValidationError("send at least one field")
    return body


def _field(body: Mapping[str, Any], key: str, kinds: tuple[type, ...]) -> Any:
    """Value of *key* with its type checked (``bool`` never passes as a number or text);
    missing → ``T.UNSET``."""
    if key not in body:
        return T.UNSET
    value = body[key]
    if isinstance(value, bool) and bool not in kinds:
        raise T.ValidationError(f"{key}: invalid type", field=key)
    if not isinstance(value, kinds):
        raise T.ValidationError(f"{key}: invalid type", field=key)
    return value


def _path_id(query: Mapping[str, str], what: str) -> str:
    value = str(query.get("id") or "").strip()
    if not value or len(value) > MAX_PATH_ID:
        raise T.ValidationError(f"invalid {what} id", field="id")
    return value


def _channel_id(query: Mapping[str, str]) -> str:
    value = str(query.get("id") or "").strip()
    if not _CHANNEL_ID.fullmatch(value):
        raise T.ValidationError("invalid channel id (expected UC…)", field="id")
    return value


def _change_id(changelog: T.ChangeLog, group_id: str) -> int | None:
    """Newest history entry of *group_id* (the request's group), ``None`` if nothing changed."""
    ids = [r.id for r in changelog.list(limit=100) if r.group_id == group_id]
    return max(ids) if ids else None


@contextmanager
def _write(
    db: T.Db, changelog: T.ChangeLog, device: T.Device, label: str
) -> Iterator[Callable[[], int | None]]:
    """One transaction + one history group + the device id on every entry. Yields a function
    that answers the request's ``change_id`` (call it inside the block)."""
    with db.transaction(), changelog.group(label) as group_id:
        with core_changes.attributed(device_id=device.id):
            yield lambda: _change_id(changelog, group_id)


def browser_write(
    db: T.Db, changelog: T.ChangeLog, device: T.Device, label: str
) -> contextlib.AbstractContextManager[Callable[[], int | None]]:
    """``_write`` for the other browser routes (``feed.py``): one transaction, one history group,
    the device id on every entry."""
    return _write(db, changelog, device, label)


# =========================================================================== reads


def _tree_order(folders: Sequence[T.Folder]) -> list[T.Folder]:
    """Parents before children; siblings in ``list_folders`` order (``sort``, then name)."""
    ids = {f.id for f in folders}
    children: dict[str | None, list[T.Folder]] = {}
    for f in folders:
        parent = f.parent_id if f.parent_id in ids and f.parent_id != f.id else None
        children.setdefault(parent, []).append(f)
    out: list[T.Folder] = []
    seen: set[str] = set()

    def walk(parent: str | None) -> None:
        # depth-first with an explicit stack: no recursion limit, however deep the tree
        stack = [iter(children.get(parent, []))]
        while stack:
            f = next(stack[-1], None)
            if f is None:
                stack.pop()
                continue
            if f.id in seen:
                continue
            seen.add(f.id)
            out.append(f)
            stack.append(iter(children.get(f.id, [])))

    walk(None)
    for f in folders:  # a cycle written from outside: still listed, as roots
        if f.id not in seen:
            seen.add(f.id)
            out.append(f)
            walk(f.id)
    return out


@contract.real
@_enveloped
def get_library(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    taxonomy: T.TaxonomyService,
    channels: T.ChannelService,
    feed: T.FeedEngine,
) -> Envelope:
    """GET /ext/library.

    Folder tree (order, ⭐, new counts) and the channels in it, for the bar
    """
    counts = feed.new_counts()
    by_folder = dict(counts.by_folder or {})
    by_channel = dict(counts.by_channel or {})
    folders = _tree_order(taxonomy.list_folders())
    listed = channels.list(T.ChannelFilter(relations=(T.Relation.subscribed, T.Relation.followed)))
    ids = {c.id for c in listed}
    return ok(
        {
            "folders": [
                T.FolderCount(
                    folder_id=f.id,
                    name=f.name,
                    count=max(int(by_folder.get(f.id, 0) or 0), 0),
                    parent_id=f.parent_id,
                    favorite=bool(f.favorite),
                    sort=int(f.sort or 0),
                )
                for f in folders
            ],
            "channels": listed,
            "new_by_channel": {
                cid: int(n) for cid, n in by_channel.items() if cid in ids and int(n or 0) > 0
            },
            "unfiled_new": max(int(by_folder.get("", 0) or 0), 0),
            "new_total": max(int(counts.total or 0), 0),
        }
    )


def _folder_path(taxonomy: T.TaxonomyService, folder_id: str | None) -> list[T.Folder]:
    path: list[T.Folder] = []
    seen: set[str] = set()
    current = folder_id
    while current and current not in seen and len(path) < 50:
        seen.add(current)
        folder = taxonomy.get_folder(current)
        if folder is None:
            break
        path.append(folder)
        current = folder.parent_id
    return list(reversed(path))


@contract.real
@_enveloped
def get_channel(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    channels: T.ChannelService,
    taxonomy: T.TaxonomyService,
    feed: T.FeedEngine,
) -> Envelope:
    """GET /ext/channels/{id}.

    The channel of the current page (known or not, folder, ⭐, relation)
    """
    ref = str(query.get("id") or "").strip()
    if _CHANNEL_ID.fullmatch(ref):
        channel = channels.get(ref)
    elif _HANDLE.fullmatch(ref):
        channel = channels.find_duplicate(handle=ref)
    else:
        raise T.ValidationError("expected a UC… channel id or an @handle", field="id")
    if channel is None:
        return ok({"known": False, "channel": None, "folder_path": [], "new_count": 0})
    counts = feed.new_counts()
    return ok(
        {
            "known": True,
            "channel": channel,
            "folder_path": _folder_path(taxonomy, channel.folder_id),
            "new_count": max(int((counts.by_channel or {}).get(channel.id, 0) or 0), 0),
        }
    )


# =========================================================================== channel writes


@contract.real
@_enveloped
def patch_channel(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    channels: T.ChannelService,
    taxonomy: T.TaxonomyService,
    changelog: T.ChangeLog,
) -> Envelope:
    """PATCH /ext/channels/{id}.

    Move the channel to a folder and/or (un)star it, from the browser
    """
    assert device is not None
    channel_id = _channel_id(query)
    data = _body(body, _CHANNEL_UPDATE_KEYS)
    folder_id = _field(data, "folder_id", _STR_OR_NULL)
    favorite = _field(data, "favorite", (bool,))
    with _write(db, changelog, device, "Browser: edit channel") as change_id:
        if channels.get(channel_id) is None:
            raise T.NotFound(
                f"channel {channel_id} is not in the library (follow it first)",
                channel_id=channel_id,
            )
        if isinstance(folder_id, str) and taxonomy.get_folder(folder_id) is None:
            raise T.NotFound(f"folder {folder_id} does not exist", folder_id=folder_id)
        channel = channels.update(
            channel_id,
            T.ChannelPatch(folder_id=folder_id, favorite=favorite),
            actor=T.Actor.extension,
        )
        cid = change_id()
    return ok({"channel": channel, "change_id": cid})


def _kick(refresher: Any, channel_id: str) -> None:
    """First videos of the channel, without waiting; a failure here does not undo the follow."""
    try:
        if refresher is not None and not getattr(refresher, "__contract_stub__", None):
            refresher.kick_channel(channel_id)
    except Exception:  # noqa: BLE001 — the channel is already followed; the next cycle reads it
        log.warning("%s: kick_channel(%s) failed", PLUGIN_ID, channel_id, exc_info=True)


class _Job:
    """One follow running on a worker thread; later identical requests wait on it."""

    def __init__(self) -> None:
        self.done = threading.Event()
        self.result: Any = None
        self.error: BaseException | None = None
        self.waiters = 0


_JOBS_LOCK = threading.Lock()
_JOBS: dict[tuple[Any, ...], _Job] = {}
"""Follows still running, by request key (an identical request joins instead of starting a new
lookup on YouTube)."""


def _with_deadline(
    key: tuple[Any, ...], job: Callable[[], Any], seconds: float, db: T.Db | None = None
) -> Any:
    """Run *job* on a worker thread (same context) and wait up to *seconds*; past that →
    ``timeout`` with ``details.pending`` (the job keeps going and its result lands later). While
    a job with the same *key* runs, another call waits on that one instead of starting it again.

    The worker is a ``background`` task on *db*: a code reload stops it before the database
    closes (YouTube's answer is not waited for, nothing is written) and the request gets
    ``background.Stopped`` (→ ``busy``)."""
    with _JOBS_LOCK:
        running = _JOBS.get(key)
        if running is None:
            running = _JOBS[key] = _Job()
            start = True
        else:
            start = False
        running.waiters += 1

    if start:
        current = running

        def run() -> None:
            try:
                with background.task("browser follow", db) as token:
                    if token.stopped:
                        raise background.Stopped(token.name)
                    current.result = job()
            except BaseException as exc:  # noqa: BLE001 — handed back to the request (or logged)
                current.error = exc
            finally:
                with _JOBS_LOCK:
                    _JOBS.pop(key, None)
                    late = current.waiters == 0
                current.done.set()
                if late and isinstance(current.error, background.Stopped):
                    log.info(
                        "%s: follow stopped for a code reload after the deadline; nothing changed",
                        PLUGIN_ID,
                    )
                elif late and current.error is not None:
                    log.warning("%s: follow finished with an error after the deadline", PLUGIN_ID)

        ctx = contextvars.copy_context()
        threading.Thread(
            target=ctx.run, args=(run,), name=f"{PLUGIN_ID}-ext-follow", daemon=True
        ).start()
    finished = running.done.wait(seconds)
    with _JOBS_LOCK:
        running.waiters -= 1
    if not finished:
        raise T.OperationTimeout(
            "YouTube took too long to answer; if the channel is found it shows up shortly",
            pending=True,
        )
    if running.error is not None:
        raise running.error
    return running.result


@contract.real
@_enveloped
def follow_channel(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    channels: T.ChannelService,
    taxonomy: T.TaxonomyService,
    changelog: T.ChangeLog,
    refresher: T.Refresher,
) -> Envelope:
    """POST /ext/channels/follow.

    Follow the page's channel without subscribing
    """
    assert device is not None
    data = _body(body, frozenset({"url_or_handle", "folder_id"}), required=("url_or_handle",))
    text = _field(data, "url_or_handle", (str,)).strip()
    if not 2 <= len(text) <= MAX_FOLLOW_TEXT:
        raise T.ValidationError(
            f"url_or_handle: 2 to {MAX_FOLLOW_TEXT} characters", field="url_or_handle"
        )
    folder_id = _field(data, "folder_id", _STR_OR_NULL)
    folder_id = None if folder_id is T.UNSET else folder_id
    if folder_id is not None and taxonomy.get_folder(folder_id) is None:
        raise T.NotFound(f"folder {folder_id} does not exist", folder_id=folder_id)

    def job() -> tuple[T.Channel, int | None]:
        # ChannelService.add asks YouTube (outside its own transaction) only for an unknown
        # channel; the history group and the device id are set on this worker's context
        with changelog.group("Browser: follow channel") as group_id:
            with core_changes.attributed(device_id=device.id):
                channel = channels.add(
                    text,
                    relation=T.Relation.followed,
                    source=T.ChannelSource.link,
                    folder_id=folder_id,
                    actor=T.Actor.extension,
                )
                cid = _change_id(changelog, group_id)
        if cid is not None:
            # here, not in the request: a follow that lands after the deadline is kicked too
            _kick(refresher, channel.id)
        return channel, cid

    key = (id(channels), device.id, text.casefold(), folder_id)
    channel, cid = _with_deadline(key, job, FOLLOW_DEADLINE_S, db)
    return ok({"channel": channel, "change_id": _offered_change_id(changelog, cid)})


# =========================================================================== folder writes


def _depth(taxonomy: T.TaxonomyService, folder_id: str) -> int:
    """Level of *folder_id* (a root folder is 1); a cycle stops the count where it repeats."""
    depth = 0
    seen: set[str] = set()
    current: str | None = folder_id
    while current and current not in seen and depth <= MAX_FOLDER_DEPTH:
        seen.add(current)
        folder = taxonomy.get_folder(current)
        if folder is None:
            break
        depth += 1
        current = folder.parent_id
    return depth


@contract.real
@_enveloped
def create_folder(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    taxonomy: T.TaxonomyService,
    channels: T.ChannelService,
    changelog: T.ChangeLog,
) -> Envelope:
    """POST /ext/folders.

    Create a folder from the browser (optionally moving a channel into it)
    """
    assert device is not None
    data = _body(body, frozenset({"name", "parent_id", "channel_id"}), required=("name",))
    name = _field(data, "name", (str,))
    if len(name) > MAX_NAME:
        raise T.ValidationError(f"name: at most {MAX_NAME} characters", field="name")
    parent_id = _field(data, "parent_id", _STR_OR_NULL)
    parent_id = None if parent_id is T.UNSET else parent_id
    channel_id = _field(data, "channel_id", (str,))
    with _write(db, changelog, device, "Browser: new folder") as change_id:
        if parent_id is not None and taxonomy.get_folder(parent_id) is None:
            raise T.NotFound(f"folder {parent_id} does not exist", folder_id=parent_id)
        if channel_id is not T.UNSET and channels.get(channel_id) is None:
            raise T.NotFound(f"channel {channel_id} is not in the library", channel_id=channel_id)
        if parent_id is not None and _depth(taxonomy, parent_id) >= MAX_FOLDER_DEPTH:
            raise T.ValidationError(
                f"parent_id: folders go at most {MAX_FOLDER_DEPTH} levels deep from the browser",
                field="parent_id",
            )
        if len(taxonomy.list_folders()) >= MAX_FOLDERS:
            raise T.Conflict(
                f"the library already has {MAX_FOLDERS} folders; create more in Hermes"
            )
        folder = taxonomy.create_folder(name, parent_id=parent_id, actor=T.Actor.extension)
        if channel_id is not T.UNSET:
            channels.move([channel_id], folder.id, actor=T.Actor.extension)
        cid = change_id()
    return ok({"folder": folder, "change_id": cid})


@contract.real
@_enveloped
def patch_folder(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    taxonomy: T.TaxonomyService,
    changelog: T.ChangeLog,
) -> Envelope:
    """PATCH /ext/folders/{id}.

    (Un)star a folder from the browser
    """
    assert device is not None
    folder_id = _path_id(query, "folder")
    data = _body(body, _FOLDER_UPDATE_KEYS, required=("favorite",))
    favorite = _field(data, "favorite", (bool,))
    with _write(db, changelog, device, "Browser: star folder") as change_id:
        folder = taxonomy.update_folder(folder_id, favorite=favorite, actor=T.Actor.extension)
        cid = change_id()
    return ok({"folder": folder, "change_id": cid})


@contract.real
@_enveloped
def reorder_folders(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    taxonomy: T.TaxonomyService,
    changelog: T.ChangeLog,
) -> Envelope:
    """POST /ext/folders/reorder.

    Reorder sibling folders from the browser
    """
    assert device is not None
    data = _body(body, frozenset({"ids"}), required=("ids",))
    ids = _field(data, "ids", (list,))
    if not ids or not all(isinstance(i, str) and i for i in ids):
        raise T.ValidationError("ids: a non-empty list of folder ids", field="ids")
    if len(ids) > MAX_REORDER_IDS:
        raise T.ValidationError(f"ids: at most {MAX_REORDER_IDS} per request", field="ids")
    with _write(db, changelog, device, "Browser: reorder folders") as change_id:
        taxonomy.reorder_folders(ids, actor=T.Actor.extension)
        cid = change_id()
    return ok({"count": len(ids), "change_id": cid})


# =========================================================================== undo


def _before_keys(undo: Any) -> set[str]:
    before = getattr(undo, "before", None)
    return set(before) if isinstance(before, Mapping) else set()


def _check_written_here(entries: Sequence[T.ChangeRecord]) -> None:
    """``not_undoable`` unless every entry is an action these routes write, with nothing in its
    undo data beyond what they change (no relation going back to ``ex``/``subscribed``)."""
    for entry in entries:
        u = entry.undo
        allowed = entry.action in UNDOABLE_ACTIONS
        if allowed and entry.action is T.ChangeAction.channel_update:
            allowed = _before_keys(u) <= _CHANNEL_UPDATE_KEYS
        elif allowed and entry.action is T.ChangeAction.folder_update:
            allowed = _before_keys(u) <= _FOLDER_UPDATE_KEYS
        elif allowed and entry.action is T.ChangeAction.video_state:
            allowed = isinstance(u, T.UndoVideoState)
        elif allowed and entry.action is T.ChangeAction.playlist_add:
            allowed = isinstance(u, T.UndoPlaylistAdd)
        elif allowed and entry.action is T.ChangeAction.channel_add:
            before = getattr(u, "before", None)
            if before is not None:
                relation = before.get("relation", T.Relation.followed.value)
                allowed = (
                    set(before) <= _CHANNEL_ADD_KEYS and str(relation) in _RESTORABLE_RELATIONS
                )
        if not allowed:
            raise T.UndoRefused("not_undoable", NOT_UNDOABLE_MESSAGE, change_id=entry.id)


def _objects(entry: T.ChangeRecord) -> set[str]:
    """Ids of the channels and folders whose state the undo of *entry* would put back."""
    u = entry.undo
    out: set[str] = set()
    for name in ("channel_id", "folder_id"):
        value = getattr(u, name, None)
        if isinstance(value, str) and value:
            out.add(value)
    if entry.action in (T.ChangeAction.channel_move, T.ChangeAction.folder_reorder):
        out |= _before_keys(u)
    return out


def _strings(value: Any, out: set[str], depth: int = 0) -> None:
    """Every text (mapping keys included) inside *value*: the ids an entry mentions."""
    if depth > 8:
        return
    if isinstance(value, str):
        out.add(value)
    elif isinstance(value, Mapping):
        for k, v in value.items():
            _strings(k, out, depth + 1)
            _strings(v, out, depth + 1)
    elif isinstance(value, list | tuple | set | frozenset):
        for v in value:
            _strings(v, out, depth + 1)


def _cited(entry: T.ChangeRecord) -> set[str]:
    """Ids a history entry mentions anywhere (undo data and payload)."""
    out: set[str] = set()
    _strings(T.undo_to_dict(entry.undo), out)
    _strings(entry.payload, out)
    return out


MAX_LATER_SCAN = 5000
"""Later history entries looked at before giving up (an undo that old is refused)."""


def _check_nothing_later(changelog: T.ChangeLog, entries: Sequence[T.ChangeRecord]) -> None:
    """``not_undoable`` when a later entry, not undone and outside the group, mentions a channel
    or folder this undo would put back: undoing would restore an old state over a newer choice
    (or delete a channel someone organized since)."""
    if not entries:
        return
    objects: set[str] = set()
    videos: set[str] = set()
    for entry in entries:
        objects |= _objects(entry)
        if entry.action is T.ChangeAction.video_state:
            videos |= _before_keys(entry.undo)
    group = {e.id for e in entries}
    first = min(group)
    seen = 0
    before_id: int | None = None
    while True:
        page = changelog.list(limit=500, before_id=before_id)
        if not page:
            return
        for rec in page:
            if rec.id <= first:
                return
            seen += 1
            if rec.id in group or rec.undone_at is not None:
                continue
            later_video = (
                bool(videos)
                and rec.action is T.ChangeAction.video_state
                and bool(videos & _before_keys(rec.undo))
            )
            if later_video or (objects and objects & _cited(rec)):
                raise T.UndoRefused(
                    "not_undoable", CHANGED_SINCE_MESSAGE, change_id=entries[0].id, later_id=rec.id
                )
        if seen >= MAX_LATER_SCAN:
            raise T.UndoRefused("not_undoable", CHANGED_SINCE_MESSAGE, change_id=entries[0].id)
        before_id = page[-1].id


def _check_videos_as_left(
    entries: Sequence[T.ChangeRecord],
    *,
    video_state: T.VideoStateService | None,
    playlists: core_playlists.PlaylistService | None,
) -> None:
    """``not_undoable`` when a video is no longer as the change left it: a state or reaction
    written since without history (a watch-history sync), a playlist item taken out or added
    again since, a playlist deleted since."""
    for entry in entries:
        u = entry.undo
        if isinstance(u, T.UndoVideoState) and video_state is not None:
            rows = video_state.get(list(u.before))
            for vid in u.before:
                row = rows.get(vid)
                state = row.state.value if row else T.VideoState.new.value
                reaction = row.reaction.value if row and row.reaction else None
                p = entry.payload
                if ("state" in p and p["state"] != state) or (
                    "reaction" in p and p["reaction"] != reaction
                ):
                    raise T.UndoRefused("not_undoable", CHANGED_SINCE_MESSAGE, change_id=entry.id)
        elif isinstance(u, T.UndoPlaylistAdd) and playlists is not None:
            have = playlists.added_at(u.playlist_id, list(u.video_ids))
            if not playlists.exists(u.playlist_id) or any(
                have.get(v) != int(u.added_at) for v in u.video_ids
            ):
                raise T.UndoRefused("not_undoable", CHANGED_SINCE_MESSAGE, change_id=entry.id)


def ext_undo_guard(
    entries: Sequence[T.ChangeRecord],
    *,
    device_id: str,
    changelog: T.ChangeLog,
    video_state: T.VideoStateService | None = None,
    playlists: core_playlists.PlaylistService | None = None,
) -> None:
    """Refuse unless every entry was written by this device through these routes and nothing
    touched the same channels, folders or videos afterwards. Runs inside the undo transaction."""
    for entry in entries:
        if entry.actor is not T.Actor.extension:
            raise T.UndoRefused("other_actor", OTHER_ACTOR_MESSAGE, change_id=entry.id)
    for entry in entries:
        if entry.payload.get("device_id") != device_id:
            raise T.UndoRefused("other_actor", OTHER_DEVICE_MESSAGE, change_id=entry.id)
    _check_written_here(entries)
    _check_nothing_later(changelog, entries)
    _check_videos_as_left(entries, video_state=video_state, playlists=playlists)


def _offered_change_id(changelog: T.ChangeLog, change_id: int | None) -> int | None:
    """*change_id*, or ``None`` when the browser could never undo that group (the bar must not
    offer an Undo that always fails). The change itself stays in the history."""
    if change_id is None:
        return None
    rec = changelog.get(change_id)
    if rec is None:
        return None
    group = [rec]
    if rec.group_id is not None:
        group = [r for r in changelog.list(limit=100) if r.group_id == rec.group_id] or group
    try:
        _check_written_here(group)
    except T.UndoRefused:
        return None
    return change_id


def offered_change_id(changelog: T.ChangeLog, change_id: int | None) -> int | None:
    """``_offered_change_id`` for the other browser routes (``feed.py``)."""
    return _offered_change_id(changelog, change_id)


def _video_targets(
    changelog: T.ChangeLog,
) -> tuple[T.VideoStateService | None, core_playlists.PlaylistService | None]:
    """The video state and playlist services on the history's own database, for undoing the
    browser's video writes (this route's dependencies are the history, channels and folders).
    ``None`` when the history has no database of its own (a stand-in)."""
    db = getattr(changelog, "db", None)
    if db is None:
        return None, None
    clock = getattr(changelog, "clock", None)
    settings = getattr(changelog, "settings", None)
    video_state = core_video_state.build(db=db, settings=settings, changelog=changelog, clock=clock)
    return video_state, core_playlists.build(db=db, clock=clock)


@contract.real
@_enveloped
def undo_change(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    changelog: T.ChangeLog,
    channels: T.ChannelService,
    taxonomy: T.TaxonomyService,
) -> Envelope:
    """POST /ext/changes/{id}/undo.

    Undo a change the extension made (the "Undo" of the bar's notice)
    """
    raw = str(query.get("id") or "").strip()
    if not _CHANGE_ID.fullmatch(raw):
        raise T.ValidationError("invalid history id", field="id")
    assert device is not None
    change_id = int(raw)
    video_state, playlists = _video_targets(changelog)
    targets = T.UndoTargets(channels=channels, taxonomy=taxonomy, video_state=video_state)
    guard = functools.partial(
        ext_undo_guard,
        device_id=device.id,
        changelog=changelog,
        video_state=video_state,
        playlists=playlists,
    )
    undone = changelog.undo(change_id, targets=targets, actor=T.Actor.extension, guard=guard)
    return ok({"undone": undone})


# =========================================================================== preferences


@contract.real
@_enveloped
def get_prefs(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    clock: T.Clock,
) -> Envelope:
    """GET /ext/prefs.

    Browser preferences (the same record the Desktop edits)
    """
    return ok(core_prefs.build(db=db, clock=clock).get())


@contract.real
@_enveloped
def patch_prefs(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    clock: T.Clock,
) -> Envelope:
    """PATCH /ext/prefs.

    Change the browser preferences from the bar or the popup
    """
    if not isinstance(body, Mapping):
        raise T.ValidationError("body must be a JSON object")
    return ok(core_prefs.build(db=db, clock=clock).update(body))


# =========================================================================== playlists


def _known_videos(video_store: T.VideoStore, ids: Sequence[str]) -> list[str]:
    """The ids the library knows, in the given order (the Desktop's rule: a playlist only holds
    videos it can show), read through the video service."""
    found = video_store.get(list(ids)) if ids else {}
    return [v for v in ids if v in found]


@contract.real
@_enveloped
def get_playlists(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    clock: T.Clock,
) -> Envelope:
    """GET /ext/playlists.

    Local playlists, for "Add to playlist" on a video page
    """
    video_id = str(query.get("video_id") or "").strip()
    if video_id and not _VIDEO_ID.fullmatch(video_id):
        raise T.ValidationError("video_id: not a YouTube video id", field="video_id")
    svc = core_playlists.build(db=db, clock=clock)
    return ok({"items": svc.list(), "member_of": svc.member_of(video_id) if video_id else []})


@contract.real
@_enveloped
def add_playlist_items(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    clock: T.Clock,
    video_store: T.VideoStore,
) -> Envelope:
    """POST /ext/playlists/{id}/items.

    Add the page's video to a local playlist (at the end; already there = left as is)
    """
    assert device is not None
    playlist_id = _path_id(query, "playlist")
    data = _body(body, frozenset({"video_ids"}), required=("video_ids",))
    raw = _field(data, "video_ids", (list,))
    if len(raw) > MAX_PLAYLIST_VIDEOS:
        raise T.ValidationError(
            f"video_ids: at most {MAX_PLAYLIST_VIDEOS} per request", field="video_ids"
        )
    ids = core_playlists.clean_video_ids(raw)
    svc = core_playlists.build(db=db, clock=clock)
    svc.get(playlist_id)
    known = _known_videos(video_store, ids)
    if not known:
        raise T.NotFound("None of these videos is in your library.")
    # this route's dependencies hold no history service: the history is the one on this database
    changelog = core_changes.ChangeLog(db=db, clock=clock)
    with _write(db, changelog, device, "Browser: add to playlist") as change_id:
        changed = svc.add_recorded(playlist_id, known, changelog=changelog, actor=T.Actor.extension)
        cid = change_id()
    return ok(
        {
            "playlist": svc.get(playlist_id),
            "changed": changed,
            "change_id": _offered_change_id(changelog, cid),
        }
    )


__all__ = [
    "FOLLOW_DEADLINE_S",
    "MAX_FOLDERS",
    "MAX_FOLDER_DEPTH",
    "MAX_PLAYLIST_VIDEOS",
    "MAX_REORDER_IDS",
    "UNDOABLE_ACTIONS",
    "add_playlist_items",
    "browser_write",
    "create_folder",
    "ext_undo_guard",
    "follow_channel",
    "get_channel",
    "get_library",
    "get_playlists",
    "get_prefs",
    "offered_change_id",
    "patch_channel",
    "patch_folder",
    "patch_prefs",
    "reorder_folders",
    "undo_change",
]
