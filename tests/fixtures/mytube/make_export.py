"""Writes the SYNTHETIC MyTube v0.9.0 export used as a fixture.

Reproduces what MyTube writes, field by field and in the same key order (paths are in the
MyTube v0.9.0 source):

- src/content/sidebar/components/ExportImport.tsx:50-66
  (the sidebar "Export" button): ``{version: 1, exportedAt, state, watchHistory}``
  → ``mytube-backup-2026-11-09.json``
- src/dashboard/pages/Settings.tsx:35-48
  (options page, "Download Backup"): ``{...state, watchHistory}`` (flattened)
  → ``mytube-backup-2026-11-09.dashboard.json``

``state`` is what ``GET_STATE`` returns (src/background/index.ts:228-231):
``{...mytube_state, newVideoCounts}``. Types in src/shared/types.ts:14-50.
The key order of each item follows whoever created it:
- synced subscription: scraper.ts:255-265 + storage.ts syncOrganizables (``id``, ``muted``,
  ``addedAt``, ``lastSyncedAt`` appended at the end)
- item saved by hand from "Now Playing": NowPlaying.tsx (``id`` first) + storage.ts:24-55
  addOrganizable (``muted`` only for channels; ``undefined`` disappears in the JSON)
IDs: ``crypto.randomUUID()`` (storage.ts:20-22) → UUID v4; here derived from a hash so they
stay stable. ``watchHistory`` comes from ``db.getAll('watchHistory')`` (db.ts:151-154).

Channels, handles, avatars and videos are real (checked on 2026-11-09 through RSS and the
``/@handle`` page); folders, tags, dates and counters are made up.

Usage: python -I tests/fixtures/mytube/make_export.py   (rewrites the two JSON files)
"""

from __future__ import annotations

import hashlib
import json
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXPORTED_AT = "2026-11-09T19:20:00.000Z"
T0 = 1785542400000  # 2026-08-01T00:00:00Z in ms (Date.now())
HOUR = 3_600_000
DAY = 24 * HOUR


def uid(key: str) -> str:
    h = hashlib.sha256(f"mytube-fixture:{key}".encode()).digest()
    return str(uuid.UUID(bytes=h[:16], version=4))


# --- folders (3, nested: Ciência > Espaço > Lançamentos) — storage.ts:100-110 ---
FOLDERS = [
    {
        "id": uid("folder:ciencia"),
        "name": "Ciência",
        "parentId": None,
        "color": "#2196f3",
        "order": 0,
    },
    {
        "id": uid("folder:espaco"),
        "name": "Espaço",
        "parentId": uid("folder:ciencia"),
        "color": "#673ab7",
        "order": 0,
    },
    {
        "id": uid("folder:lancamentos"),
        "name": "Lançamentos",
        "parentId": uid("folder:espaco"),
        "color": "#ff5722",
        "order": 0,
    },
]
F = {f["name"]: f["id"] for f in FOLDERS}

# --- tags (4) — storage.ts:163-169; colors from the TagManager.tsx:11 palette ---
TAGS = [
    {"id": uid("tag:favorito"), "name": "favorito", "color": "#f44336"},
    {"id": uid("tag:aprender"), "name": "aprender", "color": "#4caf50"},
    {"id": uid("tag:pt-br"), "name": "PT-BR", "color": "#009688"},
    {"id": uid("tag:programacao"), "name": "programação", "color": "#ff9800"},
]
T = {t["name"]: t["id"] for t in TAGS}

A = "https://yt3.googleusercontent.com/"
# (handle, channelId, name, avatar, folder, tags, muted)  — subscriptions synced from ytInitialData
SYNCED = [
    (
        "veritasium",
        "UCHnyfMqiRRG1u-2MsSQLbXA",
        "Veritasium",
        A
        + "7vCbvtCqtjQ3YLgsJt7Y952MQV1sBvhllSCSxHP8_sVZdcPCBrITfhkN2RdyCuwPnsByq-1GoA=s900-c-k-c0x00ffffff-no-rj",
        "Ciência",
        ["favorito", "aprender"],
        False,
    ),
    (
        "3blue1brown",
        "UCYO_jab_esuFRV4b17AJtAw",
        "3Blue1Brown",
        A
        + "ytc/AIdro_nFzZFPLxPZRHcE3SSwzdrbuWqfoWYwLAu0_2iO6blQYAU=s900-c-k-c0x00ffffff-no-rj",
        "Ciência",
        ["aprender"],
        False,
    ),
    (
        "numberphile",
        "UCoxcjq-8xIDTYp3uz647V5A",
        "Numberphile",
        A
        + "ytc/AIdro_nmbQSAGKk1OZCBBf_sPJqLoFfYOVDWRDzALocBjGQtHeI=s900-c-k-c0x00ffffff-no-rj",
        "Ciência",
        [],
        True,
    ),
    ("stevemould", "UCEIwxahdLz7bap-VDs9h35A", "Steve Mould", "", "Ciência", [], True),
    (
        "smartereveryday",
        "UC6107grRI4m0o2-emgoDnAA",
        "SmarterEveryDay",
        A
        + "ytc/AIdro_l59Ewmp0DHZBRWbY9dVqjd2_mWwvrn8ad0bJfmdbMRYcA=s900-c-k-c0x00ffffff-no-rj",
        "Ciência",
        ["favorito"],
        True,
    ),
    (
        "manualdomundo",
        "UCKHhA5hN2UohhFDfNXB_cvQ",
        "Manual do Mundo",
        "",
        "Ciência",
        ["PT-BR"],
        True,
    ),
    (
        "kurzgesagt",
        "UCsXVk37bltHxD1rDPwtNM8Q",
        "Kurzgesagt – In a Nutshell",
        A
        + "ytc/AIdro_n1Ribd7LwdP_qKtqWL3ZDfIgv9M1d6g78VwpHGXVR2Ir4=s900-c-k-c0x00ffffff-no-rj",
        "Espaço",
        ["favorito"],
        False,
    ),
    (
        "cienciatododia",
        "UCn9Erjy00mpnWeLnRqhsA1g",
        "Ciência Todo Dia",
        A
        + "ytc/AIdro_lQoeh3pIl35H0tiDQ6fG3YeSrn2hWxKKCIxN11NQvnDdg=s900-c-k-c0x00ffffff-no-rj",
        "Espaço",
        ["PT-BR", "aprender"],
        True,
    ),
    ("nasa", "UCLA_DiR1FfKNvjuUpBHmylQ", "NASA", "", "Lançamentos", [], True),
    (
        "nasaspaceflight",
        "UCSUu1lih2RifWkKtDOJdsBA",
        "NASASpaceflight",
        "",
        "Lançamentos",
        [],
        False,
    ),
    ("nerdologia", "UClu474HMt895mVxZdlIHXEA", "Nerdologia", "", None, ["PT-BR"], True),
    (
        "fireship",
        "UCsBjURrPoezykLs9EqgamOA",
        "Fireship",
        "",
        None,
        ["programação", "favorito"],
        False,
    ),
    (
        "computerphile",
        "UC9-y-6csu5WGm29I7JiwpnA",
        "Computerphile",
        "",
        None,
        ["programação", "aprender"],
        True,
    ),
]
# canonicalBaseUrl keeps the handle's case; the ``handle`` field is lower case (scraper.ts:88-91)
URL_HANDLE = {
    "veritasium": "veritasium",
    "3blue1brown": "3blue1brown",
    "numberphile": "numberphile",
    "stevemould": "SteveMould",
    "smartereveryday": "smartereveryday",
    "manualdomundo": "manualdomundo",
    "kurzgesagt": "kurzgesagt",
    "cienciatododia": "CienciaTodoDia",
    "nasa": "NASA",
    "nasaspaceflight": "NASASpaceflight",
    "nerdologia": "nerdologia",
    "fireship": "Fireship",
    "computerphile": "Computerphile",
}


def synced_channel(i: int, row) -> dict:
    handle, cid, name, avatar, folder, tags, muted = row
    added = T0 + i * HOUR
    return {
        "type": "channel",
        "youtubeId": cid,
        "name": name,
        "thumbnailUrl": avatar,
        "url": f"https://www.youtube.com/@{URL_HANDLE[handle]}",
        "handle": handle,
        "folderId": F[folder] if folder else None,
        "tagIds": [T[t] for t in tags],
        "isSubscribed": True,
        "id": uid(f"org:{cid}"),
        "muted": muted,
        "addedAt": added,
        "lastSyncedAt": T0 + 99 * DAY + 7 * HOUR,
    }


def build_state() -> dict:
    orgs = [synced_channel(i, r) for i, r in enumerate(SYNCED)]
    # Subscription from the DOM fallback (scraper.ts:277-299): /channel/UC… link, no handle.
    orgs.append(
        {
            "type": "channel",
            "youtubeId": "UCj1VqrHhDte54oLgPG4xpuQ",
            "name": "Stuff Made Here",
            "thumbnailUrl": A
            + "ytc/AIdro_mzfzJ9E1WEzyt1YlPXemHOwGBBnVCKzXva_mzmS5qqMg=s900-c-k-c0x00ffffff-no-rj",
            "url": "https://www.youtube.com/channel/UCj1VqrHhDte54oLgPG4xpuQ",
            "folderId": None,
            "tagIds": [],
            "isSubscribed": True,
            "id": uid("org:UCj1VqrHhDte54oLgPG4xpuQ"),
            "muted": True,
            "addedAt": T0 + 20 * HOUR,
            "lastSyncedAt": T0 + 99 * DAY + 7 * HOUR,
        }
    )
    # Channel saved by hand (followed, not subscribed) from Now Playing
    # (NowPlaying.tsx + addOrganizable).
    orgs.append(
        {
            "id": uid("org:UCBa659QWEk1AI4Tg--mrJ2A"),
            "type": "channel",
            "youtubeId": "UCBa659QWEk1AI4Tg--mrJ2A",
            "name": "Tom Scott",
            "thumbnailUrl": A
            + "WxHs0Jf1Jp_4ZU84wxnRL0owNHkzaLUEiD-GIfgCrVjZ0JhgriPTdPfGrkf-U7zwIs5zQl9ccg=s900-c-k-c0x00ffffff-no-rj",
            "url": "https://www.youtube.com/@TomScottGo",
            "folderId": None,
            "tagIds": [T["aprender"]],
            "isSubscribed": False,
            "addedAt": T0 + 40 * DAY,
            "lastSyncedAt": T0 + 40 * DAY,
            "muted": True,
        }
    )
    # Playlist saved from Now Playing.
    orgs.append(
        {
            "id": uid("org:PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab"),
            "type": "playlist",
            "youtubeId": "PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab",
            "name": "Essence of linear algebra",
            "thumbnailUrl": "https://i.ytimg.com/vi/fNk_zzaMoSs/hqdefault.jpg",
            "url": "https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab",
            "folderId": F["Ciência"],
            "tagIds": [T["aprender"]],
            "isSubscribed": False,
            "addedAt": T0 + 41 * DAY,
            "lastSyncedAt": T0 + 41 * DAY,
        }
    )
    # Video saved from Now Playing (url = location.href; no ``muted``).
    orgs.append(
        {
            "id": uid("org:KfODG5REyss"),
            "type": "video",
            "youtubeId": "KfODG5REyss",
            "name": "I finally saw quantum mechanics with my own eyes... (It's spookier than I expected)",
            "thumbnailUrl": "",
            "url": "https://www.youtube.com/watch?v=KfODG5REyss&t=754s",
            "folderId": F["Ciência"],
            "tagIds": [T["favorito"]],
            "isSubscribed": False,
            "addedAt": T0 + 96 * DAY,
            "lastSyncedAt": T0 + 96 * DAY,
            "channelName": "Veritasium",
        }
    )
    return {
        "organizables": orgs,
        "folders": FOLDERS,
        "tags": TAGS,
        # channel deleted in MyTube: it does not come back on the next sync
        # (storage.ts syncOrganizables)
        "deletedYoutubeIds": ["channel:UCY1kMZp36IQSyNx_9h4mpCg"],
        # db.getNewVideoCountsMap(): only channels with newCount > 0 (db.ts:108-118)
        "newVideoCounts": {
            "UCHnyfMqiRRG1u-2MsSQLbXA": 2,
            "UCsBjURrPoezykLs9EqgamOA": 5,
            "UCSUu1lih2RifWkKtDOJdsBA": 3,
        },
    }


WATCH_HISTORY = [
    {
        "videoId": "KfODG5REyss",
        "channelId": "UCHnyfMqiRRG1u-2MsSQLbXA",
        "title": "I finally saw quantum mechanics with my own eyes... (It's spookier than I expected)",
        "watchedAt": T0 + 96 * DAY + 2 * HOUR,
    },
    {
        "videoId": "iw9SZgyahqg",
        "channelId": "UCsBjURrPoezykLs9EqgamOA",
        "title": "The one thing holding theoretical CS together just broke... kinda",
        "watchedAt": T0 + 99 * DAY + 3 * HOUR,
    },
    {
        "videoId": "fNk_zzaMoSs",
        "channelId": "UCYO_jab_esuFRV4b17AJtAw",
        "title": "Vectors | Chapter 1, Essence of linear algebra",
        "watchedAt": T0 + 41 * DAY + HOUR,
    },
    {
        "videoId": "5C_HPTJg5ek",
        "channelId": "UCsBjURrPoezykLs9EqgamOA",
        "title": "Rust in 100 Seconds",
        "watchedAt": T0 + 60 * DAY,
    },
]


def dump(obj) -> str:
    # JSON.stringify(x, null, 2): indent 2, raw UTF-8, no final newline
    return json.dumps(obj, indent=2, ensure_ascii=False)


def main() -> None:
    state = build_state()
    sidebar = {
        "version": 1,
        "exportedAt": EXPORTED_AT,
        "state": state,
        "watchHistory": WATCH_HISTORY,
    }
    dashboard = {**state, "watchHistory": WATCH_HISTORY}
    (HERE / "mytube-backup-2026-11-09.json").write_text(dump(sidebar), encoding="utf-8")
    (HERE / "mytube-backup-2026-11-09.dashboard.json").write_text(
        dump(dashboard), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
