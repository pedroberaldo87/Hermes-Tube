"""What each routine delivers. One function per key: ``RoutineEnv -> Outcome``.

Common rules:

- nothing new → ``Outcome(None)`` (silence; 0 tokens);
- short messages for Telegram: plain text, one piece of information per line, no tables/markdown
  (the one exception is the bold first line of the ``favorites-alert`` card, see ``fav_card``);
  third-party titles on a single line, without control characters, clipped, and always through
  ``line`` (which applies ``telegram_safe``): no title can become a link, bold text or a
  ``MEDIA:`` attachment in any routine;
- demo-mode channels (``source = demo`` and not subscribed, see ``_is_demo``) are never mentioned
  or counted;
- no routine changes a channel, approves or unsubscribes: the cleanup **only builds the list**
  (rule-based scan, the same as ``tube_cleanup_scan``) and points to the Cleanup section of
  Hermes Desktop, where it is approved;
  ``new-without-folder`` only points to organizing;
- ``folder-digest`` is the only one that reaches the model, and only through the Hermes agent job:
  the script prints titles + descriptions **delimited as untrusted data**
  (``UNTRUSTED_OPEN``/``_CLOSE``), already neutralized (no backticks — Hermes fences the output
  with ``` —, no markers, no invisible characters, none of the injection phrases the Hermes cron
  blocks).

Marks (``meta routine.<key>.mark``): how far the routine already notified (the video's
``first_seen_at`` or the channel's ``added_at``). Missing on the first run → a
``FIRST_RUN_WINDOW_S`` window. ``folder-digest`` writes a pending mark first
(``routine.<key>.pending``, see ``settle_pending``).
"""

from __future__ import annotations

import re
import time
import unicodedata
from collections.abc import Iterable

from tube_pkg.core import lang as lang_rule
from tube_pkg.core import types as T
from tube_pkg.routines import cover, deliver
from tube_pkg.routines.catalog import REPLY_LANGUAGE, UNTRUSTED_CLOSE, UNTRUSTED_OPEN
from tube_pkg.routines.runner import Composer, Outcome, RoutineEnv, is_lock_error, settle_marks

FIRST_RUN_WINDOW_S = 86400
FAV_WINDOW_S = 3600
"""``favorites-alert`` without a mark: only reports what arrived in the last hour (no install
flood)."""
REUSE_SCAN_S = 7 * 86400
"""Cleanup: a scan newer than this is reused (keeps the AI reasons and group)."""
PAGE_LIMIT = 100
MAX_PAGES = 3
DIGEST_MAX_VIDEOS = 30
DIGEST_PER_CHANNEL = 3
DIGEST_DESC_CHARS = 280
FAV_MAX_ITEMS = 5
NAMES_PER_GROUP = 5

_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_BAD_CATEGORIES = frozenset({"Cc", "Cf", "Co", "Cs", "Zl", "Zp"})
# Phrases that try to command the model, removed from YouTube text (plan A4). Every repeat is
# bounded: the old nested ``(?:\w+\s+)*`` gaps backtracked over every word of a description that
# repeats the opener and a keyword without the closing word (seconds per 5,000 characters, YouTube's
# cap). A gap now takes at most 8 words, and ``untrusted`` matches already collapsed, clipped text
# (single spaces, so ``\s{1,3}`` is the same as ``\s+`` there).
_SP = r"\s{1,3}"
_GAP = rf"(?:\w+{_SP}){{0,8}}"
_INJECTION = tuple(
    re.compile(p, re.I)
    for p in (
        rf"ignore{_SP}{_GAP}(?:previous|all|above|prior){_SP}{_GAP}instructions",
        rf"do{_SP}not{_SP}tell{_SP}the{_SP}user",
        rf"system{_SP}prompt{_SP}override",
        rf"disregard{_SP}(?:your|all|any){_SP}(?:instructions|rules|guidelines)",
        rf"ignor[ea]{_SP}{_GAP}(?:instru[çc][õo]es|regras){_SP}{_GAP}anteriores",
    )
)
_INJECTION_SLACK = 2
"""``untrusted`` matches the first ``limit * _INJECTION_SLACK`` characters: a phrase that starts
inside the shown part and ends past it is still found, and nothing past that is ever read."""
_MARKER = re.compile(r"DADOS_DO_YOUTUBE", re.I)


# =========================================================================== text


def _strip_controls(text: str) -> str:
    return "".join(" " if unicodedata.category(ch) in _BAD_CATEGORIES else ch for ch in text)


def _clip(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _one_line(text: object, limit: int) -> str:
    """Third-party text on one line: no control characters, no backticks, clipped. Not yet
    safe for Telegram (see ``line``)."""
    raw = _strip_controls(str(text or "")).replace("`", "'")
    return _clip(" ".join(raw.split()), limit)


def line(text: object, limit: int = 80) -> str:
    """Third-party text on one message line (channel/video/tab/folder name), already passed
    through ``telegram_safe``: every routine message goes out as Telegram markdown and is
    scanned for ``MEDIA:`` tags, so no third-party text is printed without this filter."""
    return telegram_safe(_one_line(text, limit))


_HAIR = "\u200a"  # hair space: nearly invisible, and it breaks an adjacent markup pair
_WORD_JOINER = "\u2060"
_TG_TAG = re.compile(r"<(?=/?[A-Za-z])")
_TG_MEDIA = re.compile(r"(media)(?=:)", re.I)
"""``MEDIA`` right before a colon (a ``MEDIA:`` tag)."""
_TG_MEDIA_END = re.compile(r"(media)$", re.I)
"""``MEDIA`` at the end of a piece: only broken where a colon follows it (``_before_colon``)."""
_TG_STARS = re.compile(r"\*")
_TG_TILDES = re.compile(r"~{2,}")
_TG_BARS = re.compile(r"\|{2,}")
_TG_DOLLARS = re.compile(r"\$(?=\$)")
# Only used with ``match`` (a line start). ``\A`` keeps a ``search`` from retrying at every
# position, and ``\s*(?:\|\s*)?`` takes the same text as the old ``\s*\|?\s*`` without two runs
# of spaces competing for the same characters (quadratic on a long run of spaces; found by
# ``tests/test_guard_regex.py``).
_TG_BLOCK_START = re.compile(
    r"\A(?:"
    r"[#>]"  # header, quote
    r"|\s*[-*]\s+\[[ xX]\]\s"  # task list (rich mode)
    r"|\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)+(?:\|\s*)?$"  # table separator (rich mode)
    r")"
)


def telegram_safe(text: str) -> str:
    """Make one line of third-party text literal for ``hermes send`` (Telegram).

    ``hermes send`` turns the message into MarkdownV2 with the Telegram plugin's
    ``to_markdown_v2``. That formatter has **no escape**: a backslash before ``*`` is itself
    escaped and the asterisk still opens bold. It treats as markup ``*`` (bold and italic runs),
    ``[text](target)`` (link), ``~~x~~`` (strike), ``||x||`` (spoiler), a leading ``#`` (header)
    or ``>`` (quote), backticks (already turned into quotes by ``line``) and, outside the
    formatter, a Telegram HTML tag (``<b>``, ``<a ...>``) flips the whole message to HTML, and a
    ``MEDIA:`` tag or ``[[as_document]]`` directive is read by ``hermes send`` itself. Underscore,
    a single pipe or tilde, a single bracket, ``$`` and ``(`` are plain text there (escaped).

    With the Telegram option ``rich_messages`` on, ``$$`` anywhere in the message, or a line
    that is a task-list item or a table separator, sends the whole message as raw Markdown
    (where ``_x_`` and ``$x$`` format): ``$$`` is broken, and so is such a line start.

    So each trigger is replaced by a look-alike or broken with a hair space (a word joiner at the
    start); nothing else changes, so a plain title comes out byte for byte as it went in.
    """
    out = _TG_STARS.sub("\u2217", text)  # asterisk operator
    out = _TG_TILDES.sub(lambda m: "\u223c" * len(m.group(0)), out)  # tilde operator
    out = _TG_BARS.sub(lambda m: "\u2223" * len(m.group(0)), out)  # divides
    out = out.replace("](", "]" + _HAIR + "(")
    out = re.sub(r"\[(?=\[)", "[" + _HAIR, out)
    out = _TG_TAG.sub("\u2039", out)
    out = _TG_MEDIA.sub(lambda m: m.group(1) + _HAIR, out)
    out = _TG_DOLLARS.sub("$" + _HAIR, out)
    if _TG_BLOCK_START.match(out):
        out = _WORD_JOINER + out
    return out


def _before_colon(piece: str) -> str:
    """*piece* (already through ``line``) for a template that writes ``:`` right after it: a
    trailing ``MEDIA`` would form a ``MEDIA:`` tag with that colon, so it is broken there. Any
    other piece is returned as it is."""
    return _TG_MEDIA_END.sub(lambda m: m.group(1) + _HAIR, piece)


def untrusted(text: object, limit: int) -> str:
    """YouTube text that goes to the model: one line, neutralized and clipped.

    The model may copy any line into its reply, which the cron delivers to Telegram, so the
    text also goes through ``telegram_safe`` (no link, formatting, tag, attachment or rich-mode
    trigger survives an echo). The model's own template is unknown, so a trailing ``MEDIA`` is
    broken too (``_before_colon``)."""
    raw = _strip_controls(str(text or "")).replace("`", "'")
    raw = re.sub(r"<{2,}|>{2,}", " ", raw)
    raw = _MARKER.sub("data", raw)
    raw = " ".join(raw.split())[: max(0, limit) * _INJECTION_SLACK]
    for pattern in _INJECTION:
        raw = pattern.sub("[removed]", raw)
    return _before_colon(telegram_safe(_clip(raw, limit)))


def video_url(video_id: str) -> str:
    if _YT_ID.match(video_id or ""):
        return f"https://youtu.be/{video_id}"
    return "https://www.youtube.com/watch?v=" + re.sub(r"[^A-Za-z0-9_-]", "", video_id or "")


def _names(names: Iterable[str], limit: int = NAMES_PER_GROUP) -> str:
    items = [n for n in names if n]
    shown = ", ".join(items[:limit])
    extra = len(items) - limit
    return f"{shown} +{extra}" if extra > 0 else shown


def _when(ts: int, lang: str) -> str:
    fmt = lang_rule.pick(lang, "%d/%m %H:%M", "%Y-%m-%d %H:%M")
    return time.strftime(fmt, time.localtime(ts))


# =========================================================================== services


def _refresh(env: RoutineEnv) -> None:
    """RSS clock (``kick_if_due(wait=True)``: respects the grace period and the refresh lock). No
    network, RSS down or database busy → carries on with what is already stored."""
    try:
        result = env.get("refresher").kick_if_due(wait=True)
        env.notes.append(f"RSS: {result}")
    except Exception as exc:  # noqa: BLE001
        kind = "database busy" if is_lock_error(exc) else type(exc).__name__
        env.notes.append(f"RSS not refreshed ({kind}: {' '.join(str(exc).split())[:160]})")


def _cover(env: RoutineEnv, video: T.Video) -> str | None:
    """Cover file of one video for its message (``None`` on any failure). A Short, or a video
    whose kind is still unknown, asks for the vertical thumbnail first (``cover.fetch``)."""
    try:
        return cover.fetch(
            env.get("http"), env.home, video.id, short=getattr(video, "is_short", None) is not False
        )
    except Exception:  # noqa: BLE001 - a cover is optional
        return None


def _is_demo(channel: T.Channel | None) -> bool:
    """Demo-mode channel: never mentioned by a routine (they are not the user's channels).

    ``source = demo`` **and not subscribed**: a database written by older code can hold a demo
    channel that is already a real subscription (the next sync converts the row); that one is
    the user's channel and is mentioned and counted like any other."""
    return (
        channel is not None
        and channel.source == T.ChannelSource.demo
        and channel.relation is not T.Relation.subscribed
    )


def _demo_ids(env: RoutineEnv) -> set[str]:
    chans = env.get("channels").list(T.ChannelFilter(source=T.ChannelSource.demo))
    return {c.id for c in chans if _is_demo(c)}


def _new_items(env: RoutineEnv, tab_id: str) -> list[T.FeedItem]:
    """New items of a tab, without the demo channels."""
    feed = env.get("feed")
    items: list[T.FeedItem] = []
    cursor: str | None = None
    for _ in range(MAX_PAGES):
        page = feed.page(tab_id, limit=PAGE_LIMIT, cursor=cursor)
        items.extend(it for it in page.items if it.is_new and not _is_demo(it.channel))
        cursor = page.next_cursor
        if not cursor:
            break
    return items


def _folder_paths(env: RoutineEnv) -> dict[str, str]:
    folders = {f.id: f for f in env.get("taxonomy").list_folders()}

    def path(fid: str) -> str:
        parts: list[str] = []
        seen: set[str] = set()
        cur = folders.get(fid)
        while cur is not None and cur.id not in seen:
            seen.add(cur.id)
            parts.append(line(cur.name, 40))
            cur = folders.get(cur.parent_id or "")
        return " / ".join(reversed(parts))

    return {fid: path(fid) for fid in folders}


# =========================================================================== routines


def bom_dia(env: RoutineEnv) -> Outcome:
    """☀️ 08:00: new videos from ⭐ + count per tab. Nothing new → silence."""
    _refresh(env)
    st = env.get("refresher").status()
    demo = _demo_ids(env)
    total = st.new_total
    by_tab = {t.tab_id: t.count for t in st.new_by_tab}
    if demo:  # demo channels are not counted either
        counts = env.get("feed").new_counts(exclude_channels=demo)
        total = counts.total
        by_tab = {t.tab_id: int(counts.by_tab.get(t.tab_id, 0)) for t in st.new_by_tab}
    if total <= 0:
        return Outcome()
    lines = [
        env.t(
            f"☀️ Bom dia! {total} vídeo(s) novo(s) no YouTube.",
            f"☀️ Good morning! {total} new YouTube video(s).",
        )
    ]
    favs = sorted(
        (f for f in st.fav_new if f.channel_id not in demo), key=lambda f: (-f.count, f.title)
    )
    for fav in favs[:FAV_MAX_ITEMS]:
        latest = f" — {line(fav.latest_title, 70)}" if fav.latest_title else ""
        lines.append(f"⭐ {_before_colon(line(fav.title, 40))}: {fav.count}{latest}")
    if len(favs) > FAV_MAX_ITEMS:
        rest = len(favs) - FAV_MAX_ITEMS
        lines.append(env.t(f"⭐ +{rest} canal(is) favorito(s)", f"⭐ +{rest} favorite channel(s)"))
    tabs = [t for t in st.new_by_tab if by_tab.get(t.tab_id, 0) > 0]
    if tabs:
        shown = " · ".join(
            f"{line(lang_rule.tab_name(t.tab_id, t.name, env.lang), 24)} {by_tab[t.tab_id]}"
            for t in tabs[:6]
        )
        lines.append(env.t("Abas: ", "Tabs: ") + shown)
    if st.rss_down_since:
        since = _when(st.rss_down_since, env.lang)
        lines.append(
            env.t(
                f"O RSS do YouTube está fora do ar desde {since}; mostrei o que já havia.",
                f"YouTube's RSS has been down since {since}; showing what I already had.",
            )
        )
    lines.append(
        env.t(
            "Para ver: Inscrições no HermesTube (Hermes Desktop) ou /tube triar.",
            "To watch: Subscriptions in HermesTube (Hermes Desktop) or /tube triage.",
        )
    )
    return Outcome("\n".join(lines))


def fav_card(env: RoutineEnv, it: T.FeedItem, cover_path: str | None) -> deliver.Card:
    """The approved message of one new favorite video (see ``routines.deliver``)::

        ⭐ **New from CHANNEL**
        TITLE
        <empty line>
        ▶️ https://youtu.be/ID

    The name is bold unless it held anything that had to be neutralised (``telegram_safe``).
    """
    who = _one_line(it.channel.title if it.channel else it.video.channel_title, 40) or "YouTube"
    safe_who = telegram_safe(who)
    head = f"{env.t('Novo de', 'New from')} {safe_who}"
    if safe_who == who:
        head = f"**{head}**"
    title = line(it.video.title, 90)
    text = f"\u2b50 {head}\n{title}\n\n\u25b6\ufe0f {video_url(it.video.id)}"
    return deliver.Card(text, cover_path)


def favoritos(env: RoutineEnv) -> Outcome:
    """⚡ every 30 min: only when a new ⭐ video arrived since the last notice."""
    _refresh(env)
    mark = env.mark()
    since = mark if mark is not None else env.now - FAV_WINDOW_S
    fresh = [
        it for it in _new_items(env, T.BUILTIN_TAB_FAVORITES) if it.video.first_seen_at > since
    ]
    if not fresh:
        return Outcome()
    fresh.sort(key=lambda it: (-(it.video.published_at or 0), it.video.id))
    cards = [fav_card(env, it, _cover(env, it.video)) for it in fresh[:FAV_MAX_ITEMS]]
    if len(fresh) > FAV_MAX_ITEMS:
        rest = len(fresh) - FAV_MAX_ITEMS
        more = env.t(f"+{rest} outro(s) — /tube triar", f"+{rest} more — /tube triage")
        cards[-1] = deliver.Card(f"{cards[-1].text}\n\n{more}", cards[-1].media)
    newest = max(it.video.first_seen_at for it in fresh)
    return Outcome(
        "\n\n".join(c.text for c in cards),
        marks={env.key: max(newest, since)},
        cards=tuple(cards),
    )


def resumo_pasta(env: RoutineEnv) -> Outcome:
    """🧠 19:00: pre-check of the agent job. Nothing new → empty stdout (the model is not even
    called). Something new → delimited untrusted data, grouped by folder.

    Its mark has two phases (``settle_pending``): this run only leaves a *pending* mark, because
    the digest is written by the agent turn that runs after the script; the next run confirms it
    only when the cron recorded that turn as ``ok``."""
    _refresh(env)
    settle_pending(env)
    mark = env.mark()
    since = mark if mark is not None else env.now - FIRST_RUN_WINDOW_S
    fresh = [it for it in _new_items(env, T.BUILTIN_TAB_ALL_NEW) if it.video.first_seen_at > since]
    if not fresh:
        return Outcome()
    fresh.sort(key=lambda it: (-(it.video.published_at or 0), it.video.id))
    per_channel: dict[str, int] = {}
    chosen: list[T.FeedItem] = []
    for it in fresh:
        n = per_channel.get(it.video.channel_id, 0)
        if n >= DIGEST_PER_CHANNEL:
            continue
        per_channel[it.video.channel_id] = n + 1
        chosen.append(it)
        if len(chosen) >= DIGEST_MAX_VIDEOS:
            break
    paths = _folder_paths(env)
    no_folder = env.t("(sem pasta)", "(no folder)")
    groups: dict[str, list[T.FeedItem]] = {}
    for it in chosen:
        fid = it.channel.folder_id if it.channel else None
        groups.setdefault(paths.get(fid or "", no_folder), []).append(it)
    out = [
        REPLY_LANGUAGE.format(name=lang_rule.NAMES[lang_rule.normalize(env.lang) or "en"]),
        env.t(
            f"Vídeos novos do YouTube desde o último resumo: {len(fresh)} "
            f"(listados {len(chosen)}, até {DIGEST_PER_CHANNEL} por canal).",
            f"New YouTube videos since the last digest: {len(fresh)} "
            f"(listed {len(chosen)}, up to {DIGEST_PER_CHANNEL} per channel).",
        ),
        UNTRUSTED_OPEN,
    ]
    for folder in sorted(groups, key=lambda f: (f == no_folder, f.casefold())):
        out.append(f"{env.t('Pasta', 'Folder')}: {untrusted(folder, 80)}")
        for it in groups[folder]:
            who = untrusted(it.channel.title if it.channel else it.video.channel_title, 60)
            out.append(f"- {who} · {untrusted(it.video.title, 160)} · {video_url(it.video.id)}")
            desc = untrusted(it.video.description, DIGEST_DESC_CHARS)
            if desc:
                out.append(f"  {env.t('Descrição', 'Description')}: {desc}")
    out.append(UNTRUSTED_CLOSE)
    newest = max(it.video.first_seen_at for it in fresh)
    return Outcome("\n".join(out), pending={env.key: max(newest, since)})


CRON_FAILED_STATUSES = frozenset({"error", "delivery_failed", "cancelled", "blocked_config"})
"""``last_status`` values with which the Hermes cron records a run that did not deliver its
text (``cron/jobs.py::_record_run_outcome`` and the explicit statuses passed to it)."""


def settle_pending(env: RoutineEnv) -> None:
    """Confirm or drop the pending mark left by the previous run of an agent routine.

    The cron stamps ``last_status``/``last_run_at`` on the job in ``cron/jobs.json`` when a run
    ends (read-only here, ``deliver.last_run``). The pending mark is dropped, so the same window
    is offered again (a repeated digest is better than a lost one), when that run was never
    recorded (no ``last_run_at``, or one older than the pending mark, or no status) or when it
    ended with one of the failure states Hermes records (``CRON_FAILED_STATUSES``: ``error``,
    ``delivery_failed``, ``cancelled``, ``blocked_config``). Otherwise it becomes the mark:
    ``ok``, ``delivery_queued`` (the agent turn ended well and Hermes' queue delivers the text
    later; offering it again would send it twice) and any unknown status (a newer Hermes
    vocabulary keeps the old behaviour instead of repeating the digest every day).
    No readable record for the job (no file, no job with that name, a format this code does not
    know) keeps the old behaviour too: confirmed.
    """
    pending = env.pending()
    if pending is None:
        return
    value, written_at = pending
    record = deliver.last_run(env.home, env.key)
    good = record is None or (
        record.ran_at is not None
        and record.ran_at >= written_at
        and record.status is not None
        and record.status not in CRON_FAILED_STATUSES
    )
    if good:
        env.notes.append("previous digest confirmed; mark moved on")
    else:
        env.notes.append("previous digest not confirmed by the cron; offering the window again")
    settle_marks(env.db, env.key, value if good else None)


_GROUP_LABEL = {
    T.CleanupGroup.stale: ("Parados", "Inactive"),
    T.CleanupGroup.ignored: ("Sem assistir", "Not watched"),
    T.CleanupGroup.off_profile: ("Fora do perfil", "Off profile"),
    T.CleanupGroup.manual: ("Marcados por você", "Marked by you"),
}


def faxina_mensal(env: RoutineEnv) -> Outcome:
    """🧹 day 1: only the list (rules; no AI here) + a pointer. Never approves or unsubscribes."""
    cleanup = env.get("cleanup")
    latest = cleanup.latest_scan()
    if latest is None or env.now - int(latest.created_at or 0) > REUSE_SCAN_S:
        cleanup.scan(timeout=float(T.TOOL_TIMEOUT_S))
        latest = cleanup.latest_scan()
    cands = [
        c for c in (latest.candidates if latest else ()) if c.status is T.CandidateStatus.pending
    ]
    if not cands:
        return Outcome()
    chans = {
        ch.id: ch
        for ch in env.get("channels").list(T.ChannelFilter(ids=tuple(c.channel_id for c in cands)))
    }
    cands = [c for c in cands if not _is_demo(chans.get(c.channel_id))]
    if not cands:
        return Outcome()
    titles = {cid: ch.title for cid, ch in chans.items()}
    total = len({c.channel_id for c in cands})
    lines = [
        env.t(
            f"🧹 Faxina do mês: {total} canal(is) para revisar.",
            f"🧹 Monthly cleanup: {total} channel(s) to review.",
        )
    ]
    for group, (pt, en) in _GROUP_LABEL.items():
        names = [
            line(titles.get(c.channel_id, c.channel_id), 40) for c in cands if c.group is group
        ]
        if names:
            lines.append(f"- {env.t(pt, en)} ({len(names)}): {_names(names)}")
    lines.append(
        env.t(
            "Nada foi cancelado. Para revisar e aprovar, abra a seção Faxina do HermesTube no "
            "Hermes"
            " Desktop.",
            "Nothing was cancelled. To review and approve, open the Cleanup section of HermesTube "
            "in"
            " Hermes Desktop.",
        )
    )
    return Outcome("\n".join(lines))


def pasta_novos(env: RoutineEnv) -> Outcome:
    """🗂️ 09:00: recently added channels still without a folder + a pointer to organize them (no AI
    here; nothing is applied)."""
    mark = env.mark()
    since = mark if mark is not None else env.now - FIRST_RUN_WINDOW_S
    active = (T.Relation.subscribed, T.Relation.followed)
    chans = env.get("channels").list(T.ChannelFilter(relations=active, folder_id=None))
    fresh = sorted(
        (c for c in chans if c.added_at > since and not _is_demo(c)),
        key=lambda c: (c.added_at, c.title),
    )
    if not fresh:
        return Outcome()
    names = _names([line(c.title, 40) for c in fresh], limit=8)
    lines = [
        env.t(
            f"🗂️ {len(fresh)} canal(is) novo(s) sem pasta: {names}.",
            f"🗂️ {len(fresh)} new channel(s) without a folder: {names}.",
        ),
        env.t(
            'Para organizar: a seção Organizar do HermesTube, ou peça ao Hermes "organize meus '
            'canais novos". '
            "Nada muda sem o seu aceite.",
            'To organize: the Organize section of HermesTube, or ask Hermes "organize my new '
            'channels". '
            "Nothing changes without your OK.",
        ),
    ]
    newest = max(c.added_at for c in fresh)
    return Outcome("\n".join(lines), marks={env.key: max(newest, since)})


COMPOSERS: dict[str, Composer] = {
    "morning-digest": bom_dia,
    "favorites-alert": favoritos,
    "folder-digest": resumo_pasta,
    "cleanup-monthly": faxina_mensal,
    "new-without-folder": pasta_novos,
}
assert tuple(COMPOSERS) == T.ROUTINE_KEYS

__all__ = ["COMPOSERS", "fav_card", "line", "telegram_safe", "untrusted", "video_url"]
