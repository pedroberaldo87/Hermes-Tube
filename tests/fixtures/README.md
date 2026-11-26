# tests/fixtures — saved pages

The public repository does not ship the real third-party pages saved here (`youtube/`, `lists/`, `hackertube/`
and `mytube/youtube-channel-videos.html`), because they are copies of other sites' pages and data. Synthetic files
(`.synthetic.` in the name) stay. The export lists the missing files in `THIRD_PARTY_OMITTED.txt`, and the tests
that need them are skipped.

Treat this folder as read-only: a new fixture goes inside the test file that uses it.
Check the folder with `python -I tests/fixtures/verify_fixtures.py` (exit code 0 when all is well; standard
library only, no network). It checks the full set, so it fails where the third-party pages are missing.

## How the pages were captured

Every "real" file was downloaded on **2026-11-09** (times in UTC), **with no sign-in, no cookie and no browser
profile**, with:

```
UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
curl -sS -L --compressed -A "$UA" -H 'Accept-Language: en-US,en;q=0.9' -o <file> '<URL>'
```

In the table, "default" means this command. For `/shorts/` it was `curl -sI` **without** `-L` (the command is at
the top of each `.txt`; `set-cookie` values are replaced with `<redacted>`). The YouTube pages contain `ytcfg`
with an anonymous `visitorData` made on the fly (it is not an account credential).

Synthetic means written by hand or made by a script in this folder, **in the MyTube v0.9.0 format** (the
MyTube source code is not part of this repository). The header of each file cites the file:line it follows.

## Files

| file | source | captured (UTC) | command | what it tests |
|---|---|---|---|---|
| `youtube/rss/veritasium.xml` | https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA | 2026-11-09T19:11:05Z | default | Atom RSS, 15 `<entry>`, long `media:description` (up to 4,899 characters) and **10 Shorts** (`/shorts/<id>` link in the `<entry>`) |
| `youtube/rss/fireship.xml` | https://www.youtube.com/feeds/videos.xml?channel_id=UCsBjURrPoezykLs9EqgamOA | 2026-11-09T19:11:06Z | default | RSS of a channel with only regular videos (0 Shorts in 15), short descriptions |
| `youtube/search/en-rust-programming.relevance.html` | https://www.youtube.com/results?hl=en&gl=US&search_query=rust+programming | 2026-11-09T19:11:18Z | default | search by relevance (EN): `ytInitialData`, 17 `videoRenderer` + 25 `shortsLockupViewModel` + 3 `lockupViewModel` |
| `youtube/search/en-rust-programming.date.html` | https://www.youtube.com/results?hl=en&gl=US&search_query=rust+programming&sp=CAI%253D | 2026-11-09T19:11:19Z | default | search sorted by date (`sp=CAI%3D`) |
| `youtube/search/en-rust-programming.videos.html` | https://www.youtube.com/results?hl=en&gl=US&search_query=rust+programming&sp=EgIQAQ%253D%253D | 2026-11-09T19:11:20Z | default | "videos only" filter (`sp=EgIQAQ==`): 20 `videoRenderer`, no Shorts |
| `youtube/search/en-rust-programming.week.html` | https://www.youtube.com/results?hl=en&gl=US&search_query=rust+programming&sp=EgQIAxAB | 2026-11-09T19:15:54Z | default | "this week + videos only" filter (`sp=EgQIAxAB`), extra |
| `youtube/search/pt-receita-de-pao-caseiro.relevance.html` | https://www.youtube.com/results?hl=en&gl=US&search_query=receita+de+p%C3%A3o+caseiro | 2026-11-09T19:11:21Z | default | Portuguese query with the English interface: 14 `videoRenderer`, 40 Shorts, 1 `channelRenderer` |
| `youtube/search/pt-receita-de-pao-caseiro.relevance.pt-BR.html` | https://www.youtube.com/results?hl=pt-BR&gl=BR&search_query=receita+de+p%C3%A3o+caseiro | 2026-11-09T21:35:42Z | default, but with `-H 'Accept-Language: pt-BR,pt;q=0.9'` | same query with the Portuguese interface (`HL=pt`, `GL=BR`): "há 6 anos", "10.472.419 visualizações" |
| `youtube/search/pt-receita-de-pao-caseiro.week.html` | https://www.youtube.com/results?hl=en&gl=US&search_query=receita+de+p%C3%A3o+caseiro&sp=EgQIAxAB | 2026-11-09T19:15:55Z | default | Portuguese query, "this week + videos only" (recent order) |
| `youtube/channel/handle.Fireship.html` | https://www.youtube.com/@Fireship?hl=en&gl=US | 2026-11-09T19:15:57Z | default | resolve a channel by `@handle` → `metadata.channelMetadataRenderer.externalId` |
| `youtube/channel/channel-id.UCsBjURrPoezykLs9EqgamOA.html` | https://www.youtube.com/channel/UCsBjURrPoezykLs9EqgamOA?hl=en&gl=US | 2026-11-09T19:15:57Z | default | resolve a channel by `/channel/UC…` |
| `youtube/channel/c.Fireship.html` | https://www.youtube.com/c/Fireship?hl=en&gl=US | 2026-11-09T19:15:58Z | default | a `/c/<name>` that **still resolves** (200, same channel page) |
| `youtube/channel/c.kurzgesagt.404.html` | https://www.youtube.com/c/kurzgesagt?hl=en&gl=US | 2026-11-09T19:15:58Z | default | a `/c/<name>` that **does not resolve**: real 404 response (755 bytes, no `ytInitialData`) |
| `youtube/watch/normal.KfODG5REyss.html` | https://www.youtube.com/watch?v=KfODG5REyss&hl=en&gl=US | 2026-11-09T19:15:25Z | default | regular video: `ytInitialPlayerResponse.videoDetails` (`lengthSeconds=3955`, `isLiveContent=false`) |
| `youtube/watch/live-now.ROboUHfPUrU.html` | https://www.youtube.com/watch?v=ROboUHfPUrU&hl=en&gl=US | 2026-11-09T19:15:37Z | default | **live now** (NASA ISS): `liveBroadcastDetails.isLiveNow=true`, `lengthSeconds=0` |
| `youtube/watch/live-ended.jfKfPfyJRdk.html` | https://www.youtube.com/watch?v=jfKfPfyJRdk&hl=en&gl=US | 2026-11-09T19:15:26Z | default | **ended stream** (lofi girl): `isLiveNow=false` + `endTimestamp`, `playabilityStatus=UNPLAYABLE` |
| `youtube/watch/upcoming.9XM0lpVlvo0.html` | https://www.youtube.com/watch?v=9XM0lpVlvo0&hl=en&gl=US | 2026-11-09T19:15:27Z | default | **scheduled stream** (not a Premiere, see the notes): `isUpcoming=true`, `startTimestamp=2026-11-13T16:45:00+00:00`, `LIVE_STREAM_OFFLINE` |
| `youtube/shorts/short.rL0qEmTRI-I.txt` | https://www.youtube.com/shorts/rL0qEmTRI-I | 2026-11-09T19:16:15Z | `curl -sI` (in the file) | `/shorts/<id>` of a Short → **HTTP 200** |
| `youtube/shorts/normal.KfODG5REyss.txt` | https://www.youtube.com/shorts/KfODG5REyss | 2026-11-09T19:16:16Z | `curl -sI` (in the file) | `/shorts/<id>` of a regular video → **HTTP 303**, `location: https://www.youtube.com/watch?v=KfODG5REyss` |
| `hackertube/videos.sample.jsonl` | https://hackertube.org/download/hackertube-data.zip → `videos.jsonl` | 2026-11-09T19:17Z | default (zip) + extraction; `head -200 videos.jsonl` | first 200 lines (best score first), one JSON object per line with `vid`, `title`, `channel`, `why_hn`, `categories`… |
| `hackertube/DATA.md` | same zip | 2026-11-09T19:17Z | unchanged copy | field reference of the dataset (export of 2026-10-31) |
| `hackertube/api-export.json` | https://hackertube.org/api/export | 2026-11-09T19:17Z | default (JSON re-indented) | dataset manifest: name and size of the zip and of each file |
| `hackertube/LICENSE-NOTE.md` | synthetic (text) | 2026-11-09 | — | credit and ODC-By 1.0 license of HackerTube |
| `lists/hn-ask-youtube-channels-intellectually-curious.32220192.html` | https://news.ycombinator.com/item?id=32220192 | 2026-11-09T19:18:18Z | default | "Ask HN: YouTube Channels for the Intellectually Curious": 316 comments, 537 mentions of `youtube.com`, only the first page of the thread |
| `mytube/mytube-backup-2026-11-09.json` | **synthetic, MyTube v0.9.0 format** | made 2026-11-09 | `python -I tests/fixtures/mytube/make_export.py` | sidebar export `{version:1, exportedAt, state, watchHistory}`: 15 channels, 3 nested folders (Ciência › Espaço › Lançamentos), 4 tags |
| `mytube/mytube-backup-2026-11-09.dashboard.json` | **synthetic, MyTube v0.9.0 format** | made 2026-11-09 | same | options page export `{...state, watchHistory}` (flattened), same content |
| `mytube/make_export.py` | synthetic (generator) | — | — | writes the two exports; cites `ExportImport.tsx:50-66`, `Settings.tsx:35-48`, `background/index.ts:228-231`, `shared/types.ts:14-50`, `storage.ts`, `db.ts:151-154` |
| `mytube/youtube-channel-videos.html` | copy of MyTube's own test fixture `test/fixtures/youtube-channel-videos.html` (the real `@Fireship/videos` page cut down to 3 items by MyTube) | copied 2026-11-09 | `cp` | `ytInitialData` → `richGridRenderer` → `richItemRenderer` → video `lockupViewModel` |
| `mytube/feed-channels.synthetic.html` | **synthetic, MyTube v0.9.0 format** (the real `/feed/channels` needs a sign-in) | made 2026-11-09 | `python -I tests/fixtures/mytube/make_feed_channels.py` | `ytInitialData` with `channelRenderer` (6 + 1 duplicate), `gridChannelRenderer` (2), `lockupViewModel` (2) + a matching DOM |
| `mytube/feed-channels.dom-only.synthetic.html` | **synthetic, MyTube v0.9.0 format** | made 2026-11-09 | same | DOM only, no `ytInitialData` → the scraper's fallback path |
| `mytube/make_feed_channels.py` | synthetic (generator) | — | — | writes the two `/feed/channels` pages; cites `scraper.ts` and `selectors.ts` |
| `mytube/subscribe-button.synthetic.html` | **synthetic, MyTube v0.9.0 format** (the real "Subscribed" button needs a sign-in) | written 2026-11-09 | by hand | button states (not subscribed, subscribed classic, subscribed new layout EN/PT-BR), menu with "Unsubscribe" and the confirm dialog open/hidden, one per `<section data-fixture-state>` |

## MyTube selectors reproduced in the synthetic pages

Paths below are in the MyTube v0.9.0 source.

`/feed/channels` (`feed-channels*.synthetic.html`):

- `src/content/scraper.ts:340-372` — `ytInitialData` read from an inline `<script>` by the markers
  `var ytInitialData = ` / `window["ytInitialData"] = `, cut by counting braces (so no string in the synthetic
  JSON contains `{` or `}`)
- `scraper.ts:101-128` — recursive search (depth ≤ 20) for `gridChannelRenderer`, `channelRenderer`, `lockupViewModel`
- `scraper.ts:130-221` — fields read from each renderer; `scraper.ts:250-253` — dedup by `channelId`
- `scraper.ts:269-302` + `src/shared/selectors.ts:15-18` — DOM fallback:
  `subscriptionItem` = `ytd-channel-renderer, ytd-grid-channel-renderer, ytd-rich-item-renderer:has(ytd-channel-renderer), yt-lockup-view-model`;
  `subscriptionItemName` = `#channel-info #text, #info #text, .yt-lockup-metadata-view-model-wiz__title`;
  `subscriptionItemLink` = `#channel-info a, #main-link, a.yt-lockup-metadata-view-model-wiz__title`;
  `subscriptionItemAvatar` = `#avatar img, #img img, .yt-lockup-view-model-wiz__content-image img`

Subscribe and unsubscribe button (`subscribe-button.synthetic.html`):

- `src/content/unsubscribe.ts:103-106` — container `ytd-subscribe-button-renderer, yt-subscribe-button-view-model`
- `unsubscribe.ts:112` — `container.querySelector('button')`
- `unsubscribe.ts:118-122` — subscribed if `button[subscribed]`, `aria-label` contains `unsubscribe`/`inscrit`,
  `container[subscribed]` or `container [subscribed]`
- `unsubscribe.ts:131-134` — dialog `tp-yt-paper-dialog:not([aria-hidden="true"]), yt-confirm-dialog-renderer, ytd-popup-container tp-yt-paper-dialog`
- `unsubscribe.ts:137-139` — confirm `#confirm-button button, #confirm-button yt-button-renderer button, [slot="primaryAction"] button`
- `unsubscribe.ts:149-163` — menu `tp-yt-paper-item, ytd-menu-service-item-renderer, tp-yt-paper-listbox tp-yt-paper-item` with
  the text `unsubscribe` / `cancelar inscri` / `desinscrever`; `unsubscribe.ts:165-168` — confirmation after the menu
- `src/shared/selectors.ts:9` — `channelSubscribeButton` = `#subscribe-button, ytd-subscribe-button-renderer`;
  `src/content/injector.ts:588-593` — anchors `#inner-header-container`, `#channel-header-container`,
  `.page-header-view-model-wiz__page-header-headline`

MyTube queries `document`; in the tests, scope the query to the `<section data-fixture-state="…">` you want.

## Notes

- **Premiere:** not found. Searches sorted by date ("premiere official video", "trailer premiere"…) and the
  `/videos` page of 18 channels (music, K-pop, science) showed no video with a "Premiere" badge or
  `upcomingEventData` without a sign-in. The scheduled stream `upcoming.9XM0lpVlvo0.html` stands in: it has the
  same "not started yet" shape (`isUpcoming`, `startTimestamp`, `LIVE_STREAM_OFFLINE`).
- **Language:** the `hl=pt-BR` parameter is **not** enough. With `Accept-Language: en-US` YouTube answered `HL=en`
  (only `gl=BR` took effect). The Portuguese interface came only with `Accept-Language: pt-BR` (answer `HL=pt`).
- **`/c/<name>`:** `/c/Fireship` still resolves (200); `/c/kurzgesagt` gives a real 404. Both answers are saved.
- **Signed out, the subscribe button** of a real channel page is a "Subscribe" `buttonRenderer` that opens the
  "Sign in to subscribe to this channel." modal. There is no `subscribeButtonViewModel` and no "subscribed" state.
- Total size ≈ 22 MB (< 25 MB). The HackerTube zip, `mentions.jsonl` and `embeddings.npy` are not versioned.

### Channel `/videos` page — the fallback when RSS fails (2026-11-10 UTC)

| File | Source | Use |
|---|---|---|
| `youtube/channel_videos.UCsBjURrPoezykLs9EqgamOA.html` | real (Fireship), only a trimmed `ytInitialData` | current format (`lockupViewModel`) |
| `youtube/channel_videos.UCHnyfMqiRRG1u-2MsSQLbXA.html` | real (Veritasium), only a trimmed `ytInitialData` | current format, varied relative dates |
| `youtube/channel_videos.legacy.synthetic.html` | **synthetic** (the file header says how) | old format (`videoRenderer`/`gridVideoRenderer`) |
| `youtube/channel_videos.missing.UCzzzzzzzzzzzzzzzzzzzzzz.html` | real (channel that does not exist, HTTP 404) | 404 page = the channel does not exist |

### Uploads playlists and Short page — duration and type (2026-11-10 UTC)

Default command + `-b 'SOCS=CAI'`, `?list=<id>&hl=en`; only what the parser reads (the header of each file gives the
URL and time).

| File | Source | Use |
|---|---|---|
| `youtube/playlist/uploads.UUHnyfMqiRRG1u-2MsSQLbXA.html` | real (Veritasium, `UU…`, 17:19:35Z), 100 `lockupViewModel` | duration in the badge, **Shorts included**; the 15 videos of `rss/veritasium.xml` are in it |
| `youtube/playlist/shorts.UUSHHnyfMqiRRG1u-2MsSQLbXA.html` | real (Veritasium, `UUSH…`, 17:19:38Z), 95 `shortsLockupViewModel` | which videos are Shorts (no duration); the 10 Shorts of the RSS are in it |
| `youtube/playlist/uploads.UUsBjURrPoezykLs9EqgamOA.html` | real (Fireship, `UU…`, 17:19:40Z), 100 items | channel with only videos over 5 min (the 15 of `rss/fireship.xml`) |
| `youtube/playlist/shorts.UUSHsBjURrPoezykLs9EqgamOA.html` | real (Fireship, `UUSH…`, 17:19:43Z), 48 items | old Shorts of the channel |
| `youtube/playlist/missing.UUSHXUPKJO5MZQN11PqgIvyuvQ.html` | real (Andrej Karpathy, `UUSH…`, ~17:05Z) | channel **without Shorts**: HTTP 200 + `alerts` "The playlist does not exist." |
| `youtube/shorts/page.rL0qEmTRI-I.html` | real (`/shorts/rL0qEmTRI-I`, 17:19:45Z), only `ytInitialPlayerResponse.videoDetails` | Short: the 200 page carries `lengthSeconds` (86) |
