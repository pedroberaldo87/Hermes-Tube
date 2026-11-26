# Extension ↔ plugin protocol

Schemas of each route: `contract/api.yaml` (paths with `x-transport: ext`); TS types: `ExtRoutes` in
`shared/api-types.ts`; the extension's internal messages: `shared/ext-messages.ts`; constants: `shared/ids.ts`.
`<id>` = `PLUGIN_ID`.

## 1. Address and discovery

- **The plugin's own HTTP server** (stdlib, `ThreadingHTTPServer`) on `http://127.0.0.1:<port>` by default.
  Preferred port **47615**, a range of 10 (**47615–47624**, `EXT_PORTS`).
- **The local network, only when the person chose it.** The choice is stored in `meta` under `ext_bind` (`any` = the local
  network, set by `POST /network` `{bind: "local_network"}` from the Desktop; anything else = loopback). It is a
  preference, not owner state: a stop, an unload or an update keep it. With `any` **and** the `cryptography` package
  importable (`channel_ready`), the server listens on `0.0.0.0` (`LISTEN_ANY`); without `cryptography` it stays on
  `127.0.0.1` whatever the choice (`POST /network` answers `invalid` with `reason: needs_crypto`). On the wide bind:
  - **Admission of the TCP peer** (before any thread, `verify_request`): loopback, or a private IPv4 address (10/8,
    172.16/12, 192.168/16) inside the subnet (the interface's own netmask) of one of this computer's interfaces that
    is up, not loopback and not point to point (`IFF_POINTOPOINT`; `plugin/core/netaddresses.py`). Anyone else is
    closed without a reply. IPv6 and link-local are not served. Inside WSL nothing is served (`reason: wsl`).
  - **`Host`** must be loopback or one of those served addresses, with the server's port (§4; never the machine's
    name). The served subnets are read again every 30 s (`HOSTS_TTL_S`).
  - **`Origin`**, when present, must be `chrome-extension://…` (§4), as on loopback.
  - Every authenticated request from another computer goes through the sealed channel (§4.1); Bearer is refused off
    loopback. The owner publishes where it listens in `meta.ext_host` (`GET /network` `listening`); a server whose
    bind is no longer the stored choice stops within 5 s and the next `ensure` starts it on the new bind.
- The dashboard routes
  (`/api/plugins/<id>/ext/*`) do **not** work: in the served-profile topology the gateway strips `Authorization`
  (measured 401). No `/ext/*` in `plugin_api`.
- **On demand**, never in `register()`: the first process that calls `ensure_server` starts it — `GET /status`
  (plugin host, every ≤ 5 s while the Desktop is visible), `POST /pair/start` (host), RPC `pair.start` (gateway) and
  the `tube_status` tool (gateway). A single owner through `flock` on `<data_dir>/ext-server.lock` + `meta` (`ext_port`,
  `ext_instance`, `ext_owner_pid`, `ext_owner_role`) + `GET /health` with `instance`; the other process reuses it.
  Dead owner → the next `ensure` takes over the same port.
- Before the bind: a connection probe on `127.0.0.1:P` (if something accepts, move on to P+1) and `SO_REUSEADDR` on.
- **Discovery by the extension:** the user types **only the 6-digit code**. The background does `GET /health` on the
  10 ports in parallel (~20 ms), keeps those that answer `service === PLUGIN_ID` and tries the code **only where
  `pairing_open` is `true`** (trying on the wrong server spends an attempt). It stores `{port, device_id}` (and the
  token apart, §3). If the stored port refuses the connection, it scans again and keeps a port only after its proof
  (§2).
- **Hermes on another computer.** The person types `address:port` (a literal private IPv4 address and a port of
  `EXT_PORTS`, never a name) with the code; the stored connection gains `host`. That pairing is asked only at its own
  host and port (no scan of this computer's ports), and it only ever talks through the sealed channel (§4.1).
- **"Open Hermes to reconnect"** (`MESSAGE_KEYS.reconnectOpenHermes`): none of the 10 ports answers (gateway just
  restarted and Desktop closed: the server only exists after something of the plugin has run). State
  `ConnectionState = 'reconnect_needed'` in the popup/sidebar; the 30 s alarm keeps trying. In the Desktop the same
  text appears when `GET /status.ext_endpoint_up` is false.

## 2. Health

`GET /health` (no auth; also without `Origin`) → `{ok: true, data: {service, instance, pairing_open}}`.
`service` = `PLUGIN_ID`; `instance` = random id of the instance (never expose the pid or the profile path).

**Channel session.** With `cryptography` on the host, every answer also carries `channel: {v: 2, nonce}`: a session
of the sealed channel issued and signed by this server instance (§4.1). Without it the field is absent.

**Server proof (additive).** `GET /health?device=<device_id>&nonce=<32–128 hex>` also answers
`proof = HMAC-SHA256(key = hex sha256(token) as text, "hermestube-server-v2|" + nonce + "|" + port + "|" + channel
nonce)` when `device` is a live (not revoked) device; otherwise the field is absent. `channel nonce` is the `nonce` of
the `channel` in the same answer (`""` when none is announced), so a session stripped or swapped on the way does not
prove. The database already holds `sha256(token)`. The extension uses a port only after that port proved it
(remembered 60 s, forgotten as soon as the port stops answering), on the stored port and on every port found by a new
scan. No proof → nothing is sent; the connection becomes `unauthorized` with `reason: server_unverified`.

**Pairing hello (additive).** `GET /health?seen=pairing` (no auth, no token, no body, **no** `device`) answers exactly
what `GET /health` answers (same `data`, same status); its only effect is a timestamp. The extension's pairing screen
sends it when it opens while not paired (`conn.status {probe}` from the first-load tab or the popup; again when it is
shown or focused again, at most once every 5 s): the background
scans the 10 ports once and, when none of our servers answered yet, tries again twice, 2 s apart (pages open together
share the round). The server (`_pairing_hello` in `plugin/ext/_server.py`) records it only when **all** hold:

- `seen=pairing` and no `device` parameter (the port scan, the `device&nonce` proof and the owner checks of other
  processes never record anything);
- a pairing code is active (`pairing_open`, the same read as the `data` field);
- the request carries a browser extension's marks: `Origin: chrome-extension://…`, or, with no `Origin` at all (what
  Chrome sends for a GET from the extension to a host it has permission for), `Sec-Fetch-Site: none` together with
  `Sec-Fetch-Mode: cors`. A web page cannot produce either (its CORS request carries its own `Origin` and gets
  `403 origin_forbidden` before any route, §4; its `no-cors` request says `cross-site`). A request without browser
  marks (a script, another process) records nothing.

What it records: `meta.ext_pairing_seen_at` = UTC seconds, nothing else (no device, no row, no log of the request); at
most one write per second; a database error is swallowed (the `/health` answer never fails because of it). The
Desktop reads it as `GET /status` `ext_pairing_seen_at` (UTC seconds; `null` = never; absent = an older backend) and
moves the welcome dialog to the code step once it passes the value known when Hermes opened the browser. A forged
hello (a local process can forge headers) only moves that dialog one step early; its "Previous step" stays.

## 3. Pairing and the token's life cycle

**The code never travels (additive, PAKE).** The extension must not hand the 6-digit code to whatever listens on
47615–47624. `POST /pair/complete` also accepts two rounds of SPAKE2 over the 2048-bit MODP group of RFC 3526
(prime-order subgroup, generator 2; `M`/`N` = SHA-256 expansion of `hermestube-pair-v1|M`/`|N` squared mod p; password
`w = SHA-256("hermestube-pair-v1|" + code) mod q`; transcript bound to the authority the extension dialled,
`<host>:<port>`, which the server reads from its own `Host` (§4 limits it); implementations:
`plugin/ext/proof.py`, `extension/src/lib/pake.ts`, shared test vectors):

1. `{name, pake: {x}}` (`x` = 512 hex digits) → `{pake: {session, y, confirm, remaining}}`. The server spends one
   attempt of the code (as a wrong code does) and answers with `confirm = HMAC(key, "…|server")`.
2. The extension checks `confirm`. Mismatch = wrong code **or** a program that is not Hermes (indistinguishable):
   nothing more is sent; with `remaining` it shows "wrong code, N attempts left" (`invalid_code`,
   `reason: server_unverified`). The next open server of the scan is tried.
3. `{name, pake: {session, confirm}}` (`confirm = HMAC(key, "…|client")`) → `{device, sealed_token}`: the token
   sealed under the SPAKE2 key, never in clear (§4.1 "Pairing"). Wrong confirmation →
   `invalid_code` (another attempt spent); unknown/expired session (60 s, single use) → `expired`; a new code in
   between → `no_active_code`.

The mount injects the port the server listens on in `query["_port"]` (reserved, like `_origin`): a relay to the real
server on another port does not confirm. The server keeps only a salted hash of the code, so it recovers the code
from its own hash once per code (10⁶ candidates, ~0.4 s, cached in memory). `{code, name}` keeps working for older
extensions, only from a loopback peer (from another computer → `403 host_forbidden`: the code and the token would
cross the network in clear); this extension never sends it (a server that answers `invalid` to round 1 predates the PAKE →
`reason: server_outdated`). The stored connection gains `auth: 'pake1'`; connections stored before keep working
(they are checked by the `/health` proof like any other). Schemas: `PairPakeStartBody`, `PairPakeConfirmBody` and
`PairPakeChallenge` in api.yaml.

1. Desktop: RPC `pair.start` (preferred) or `POST /pair/start` (no RPC) → `{code, expires_at, port}`.
   Starts the server if needed. Code: 6 digits (`secrets.randbelow`), **300 s**, single use, **5 attempts**,
   a new code invalidates the previous one; the database keeps only `sha256(salt+code)` (`pair_codes`).
2. Popup → `pair.submit {code}` to the background → discovery (§1) → `POST /pair/complete` (the PAKE rounds above).
3. Answer `{device, sealed_token}` (PAKE) or `PairedDevice` `{device, token}` (the legacy body, loopback only); the
   database keeps only `sha256(token)`. Token: `tok_` + 32 urlsafe bytes (opaque to the extension). The extension
   stores `{port, host?, device_id, paired_at, auth, channel?}` in `chrome.storage.local` (`STORAGE_KEYS.connection`)
   and the token itself in its own origin's IndexedDB (`lib/token-store`); it never logs it.
4. Pairing errors (HTTP 400, envelope body): `no_active_code`, `invalid_code` (spends 1 attempt;
   `details.remaining`), `expired`, `used`, `locked`; `origin_required` (403) if the POST comes without `Origin`.
   The error is raised only **after the COMMIT** (otherwise the attempt count is lost).
5. Use: every authenticated `/ext/*` route goes through the sealed channel (§4.1): the token never travels again.
   An `Authorization` Bearer header with the token is accepted only from a loopback peer, for a pairing that has not
   had a sealed exchange yet (older extensions, a host without `cryptography`). The token survives restarts,
   disable/enable and a change of owner (it lives in SQLite); the channel sessions do not (§4.1). A valid tag or
   Bearer updates `devices.last_seen` (it becomes `devices_online`/"device online").
6. End: unpairing in the popup → `POST /ext/unpair` (revokes its own token; best effort) and wipes the local state:
   **all** of `chrome.storage.local` (`chrome.storage.local.clear()`: credential, caches, outboxes, progress and the
   queue ledger, `pair_info`, `pair_port`) and both alarms (`ALARMS.state`, `ALARMS.sync`). Nothing of one pairing
   is left for the next; the same goes for "Pair again" after `unauthorized`. Revoking from the Desktop:
   `POST /devices/{id}/revoke`. Revoked/wrong token → `401 unauthorized` + `WWW-Authenticate: Bearer`; a revoked
   device also gets no proof (§2) → `ConnectionState = 'unauthorized'` (pair again).
7. Manual address (the popup's "Connect another way"): `pair.submit {code, port}` uses only that port (loopback,
   47615–47624), and "Hermes on another computer" `pair.submit {code, host, port}` only that private IPv4 address and
   port (§1); without them = discovery (§1). The background keeps the choice in `STORAGE_KEYS.pairPort` only as the
   field's memory. A stored connection whose address is neither loopback nor a private IPv4 address (a public address,
   a name, or the `base` a withdrawn build left) is cleared when the service worker starts: the extension is then not
   paired.
8. First sync: right after pairing (~1.5 s), `sync.now {trigger: 'pair'}` — a **visible** tab, like
   "Sync now"; `SyncStatus.trigger = 'pair'`.
9. Pairing again (additive): `pair.submit` in a browser that already had a token. Once the new pairing succeeded,
   the extension sends `POST /ext/unpair` with the **previous** token (best effort, only to a port that proves it
   knows that token; it never delays nor undoes the new pairing and never touches the new credential), so the old
   pairing does not stay behind with the same name.
10. Removing the extension tells Hermes (additive). While paired, the extension asks `POST /ext/uninstall-key`
    (Bearer) for a disconnect-only key — when it pairs, when its service worker starts paired and when the stored
    port changes — and registers `http://<host>:<port>/ext/uninstalled?d=<device_id>&k=<key>` (the pairing's host) with
    `chrome.runtime.setUninstallURL` (unpairing clears it: `setUninstallURL('')`). The key is random (32 urlsafe
    bytes), can only revoke that device, and the database keeps only `sha256(key)` (`meta.ext_uninstall_keys`, one
    per device; a new call replaces it; revoking the device drops it). When the person removes the extension the
    browser opens that address in a tab: `GET /ext/uninstalled` (no token; the key is compared in constant time)
    revokes that device and nothing else, and answers a minimal page in the Hermes language, with no external
    resource. A wrong key, an unknown device or one already revoked change nothing and get the same neutral page
    (`404`). Nothing else disconnects a browser by itself: a browser that just stops answering (closed, uninstalled
    while Hermes was off, profile deleted) is shown as such in Hermes, with a Disconnect button.

### The invitation (additive): connecting with no code

Every extension folder Hermes writes carries a single-use invitation, so the extension connects by itself the
first time it runs. Implementations: `plugin/core/ext_invite.py`, `plugin/ext/pair.py` (`pair_invite`),
`extension/src/lib/invite.ts` (the file), `extension/src/background/pairing.ts` (`pair.invite`, the exchange).

- **Who can ask for one.** Only the Desktop route behind the dashboard gate: `POST /extension/setup` (the folder
  Hermes writes on its own computer). The extension's own server never serves an invitation (no route;
  `/extension/*` there is `404`).
- **What is in the folder.** `<id>-invite.json` at the root of the extension folder:
  `{kind: "extension-invite", v: 1, created_by, address, invite, expires_at, note}`. `invite` = `inv_` + 32 random
  bytes (urlsafe, 256 bits). `address` = where the extension sends it: `http://127.0.0.1:<port>` (the extension server
  of this computer); `null` = look on this computer's ports. Hermes never writes any other address.
- **What stays on disk in Hermes.** Only `sha256(invite)`, its creation and expiry times, in `meta.ext_invite`, and
  the hashes of the last 20 closed invitations with how they closed (to name a refusal). Never the ticket; never
  logged.
- **Validity.** 30 minutes (`INVITE_TTL_S`): time to open the file, turn on Developer mode and drag the folder, with
  room for a pause; short enough that a copy left in Downloads is soon worth nothing. Single use: the exchange closes
  it in the same transaction (`BEGIN IMMEDIATE`) that creates the device. Every folder write issues a
  new invitation and closes the previous unused one (`replaced`).
- **The exchange.** The extension reads the file from its own folder (`chrome.runtime.getURL`) when it runs without a
  pairing, checks its shape, and sends `POST /pair/invite {invite, name}` once to `address` (a loopback address that
  does not answer → the ports of §1 that answer `service === PLUGIN_ID`, one at a time; another profile answers
  `unknown`). Only from a loopback peer: from another computer the server answers `403 host_forbidden` (the answer
  carries the token in clear). A good ticket → `PairedDevice`: the same device row, token and pinned origin as the code (§3 above,
  `core/devices.create_device`). Refused → `invite_refused` with `reason`: `unknown` · `used` · `expired` ·
  `replaced`; nothing is created and the extension shows the code field (the code keeps working as the other way).
  An address that is not loopback is never used: the extension treats the file as absent. While the invitation is in
  use (not known yet, or running) the popup shows no code field; the code shows only once it failed (refused,
  expired or unreachable).
  The extension remembers the outcome (`STORAGE_KEYS.invite`: a short hash of the ticket, never the ticket), so a
  refused or used invitation is not sent again; one that found nobody (Hermes closed) is tried again when the popup
  opens or the service worker starts, until it expires.
- **A pairing the browser kept.** Chrome keeps an unpacked extension's storage for the same folder until the extension
  is removed, so a folder loaded where an earlier copy was may find that copy's pairing. While Hermes accepts it, it is
  kept and the invitation is not sent. When Hermes refuses it (unknown or revoked token, or no port proves it), the
  invitation not tried yet is sent by itself; that pairing's cache (with the language of the Hermes it belonged to)
  goes at once, and the new pairing replaces its connection. The popup does not show "Pair again" while that runs.
- **Every attempt ends.** An error inside the extension, or a step that does not answer within 60 s
  (`INVITE_DEADLINE_MS`), ends the attempt as `unreachable` with a reason code (`internal:<ErrorName>` or `timeout`),
  recorded and logged without the ticket or a token; the next try (the popup's "Try again") runs a new attempt. Each
  operation on the extension's token store ends within 5 s (`TOKEN_STORE_DEADLINE_MS`), with an error if need be.
- **Threat.** The ticket is a bearer secret for 30 minutes: whoever reads the file in that window, before the
  extension uses it, can pair a browser of their own. Reading it needs access to the person's files (Downloads, the
  extension folder) on the browser's computer; such an attacker can already read far more. The theft is visible: the
  extra browser shows in Hermes's list (Disconnect), and the person's own extension gets `used` and asks for the code.
  A program squatting on a loopback port could receive the ticket from the extension; the same program could read
  the file. The exchange cannot be brute-forced (256 bits) and creates nothing on a refusal.

### Updating in place (additive): Update, then Save changes

The extension updates its own folder, only after the person asks (it never updates by itself):

1. **It knows it is old.** `ExtState.extension_version` (every state read) is the version of the extension shipped
   in the plugin. Newer than its own manifest → the popup and the bar on YouTube show "Update".
2. **The click opens a page of the extension** (`popup/index.html?update=1`, a tab: a popup closes when a picker
   opens; `extension/src/popup/update-page.tsx`, `extension/src/lib/self-update.ts`). The first time, it asks for the
   extension folder (`showDirectoryPicker({mode: 'readwrite', id, startIn: 'downloads'})`: the downloaded folder is
   usually there, and the `id` makes Chrome remember the place afterwards). The folder Hermes writes on its own
   computer (`POST /extension/setup`) has `path` in its marker, the folder as the person sees it on that system
   (`display_path`; never in a downloaded package or in `GET /ext/package`): the page reads it from its own package
   (`extension/src/lib/folder-path.ts`, no network), names that path instead of Downloads and leaves `startIn` out
   (it takes only well-known folders), so the picker opens where Chrome would. Or the page takes the folder the person drops onto
   the page (`DataTransferItem.getAsFileSystemHandle()`; a file, such as the `.zip`, is refused by name). A dropped
   folder is checked (step 3) with the read access the drop gives before Chrome is asked anything; a folder that is
   not this extension's is never asked for write access. The page keeps the handle in the extension's IndexedDB;
   later it reuses it and calls `requestPermission({mode: 'readwrite'})`. Chrome then asks "Save changes
   to <folder>?" (Chrome forgets the write permission when the extension reloads, so it asks on every update). When
   the folder is already known, the popup's own "Update" click asks it, and the page (`&go=1`) runs at once: Update,
   then Save changes. The bar on YouTube cannot ask (a content script): its "Update" opens the page
   (`update.open`), which then needs its own click. `update.fetch` (`GET /ext/package`) answers only the extension's
   own pages.
3. **It checks the folder before anything is written.** The folder's `manifest.json` must have the same `name` and
   `version` as the running extension, and the folder's marker (`<id>-folder.json`, `created_by` = `PLUGIN_ID`,
   `kind: chrome-extension-folder`) must be there. Another folder → a clear message, nothing written.
4. **It downloads and checks everything before it writes.** `GET /ext/package` (Bearer) → `ExtPackageFiles`; the manifest
   comes byte for byte as built. Every path must be relative and plain (§ "What Hermes can make it write" below), no
   duplicates, the new manifest's `name` must be the running one and its `version` newer, and every file's `sha256`
   must match. One mismatch → nothing written.
5. **It writes.** Every file except the manifest and the marker; then removes the files the old marker lists that the
   new build no longer ships (regular files only, never one outside that list, never the invitation); then the
   marker; then `manifest.json`, last. Then `chrome.runtime.reload()`.
6. **What carries over.** The same folder path keeps the same extension id; `chrome.storage.local` (the pairing) is
   kept across a reload; `onInstalled` arrives with `reason: "update"` and the state is read at once (Hermes learns the
   new version).

**A failure in the middle** (a write refused, the disk full, the page closed) can leave a mix of old and new files
under the old manifest. The page says so and what to do: download the extension again in Hermes and replace the
folder with the new one, in the same place, then press Reload. Developer mode must stay on: Chrome disables an
unpacked extension that reloads without it (`unsupportedDeveloperExtension`); it is on anyway, since loading the
folder needs it.

**What Hermes can make it write (threat).** A compromised or impersonated Hermes could try to make the extension
write outside its folder or plant code. Limits: the folder is the one the person picked and Chrome confirmed; the
File System Access API itself only reaches inside that folder; every path is checked before anything is written (not
empty, at most 200 characters, `/`-separated, no empty, `.` or `..` part, no leading `/`, no backslash, no `:`, no
control character, no part ending in a dot or space, no Windows device name); only the paths of the list are written
and only the old marker's paths are removed. The extension never runs code it downloaded (no `eval`, no remote
script): the new files only run after the reload, as the person's own unpacked extension, exactly as replacing the
folder by hand would. The token travels only to a server that proved it knows it (§2), so only the person's own Hermes
can hand out a package; that Hermes already ships the extension.

## 4. Transport security (answered by `_server.py`, before the handler)

| Rule | Answer |
|---|---|
| TCP peer neither loopback nor inside a served subnet (wide bind only, §1) | connection closed without a reply, before any thread |
| `Host` ≠ `127.0.0.1:<port>` / `localhost:<port>` and, on the wide bind, ≠ `<served address>:<port>` (anti DNS rebinding; never the machine's name) | `403 host_forbidden` |
| A header that only a program relaying the request adds (`Forwarded`, `Via`, `X-Real-IP`, any `X-Forwarded-*`), whatever the `Origin` or the token | `403 host_forbidden`, **without** CORS headers |
| `Origin` present and not `chrome-extension://…` (a web page) — `OPTIONS` and `/health` included | `403 origin_forbidden`, **without** CORS headers |
| `Origin` absent | accepted (a service worker GET with `host_permissions` sends no `Origin`; the channel or the token is the boundary) |
| Token with an origin pinned at pairing and a different `Origin` present | `403 origin_mismatch` |
| A request with any `X-HTBox-*` channel header (routes with `deviceToken`) | the channel gate of §4.1, from the head; any failure → `401 unauthorized` `channel: refused` |
| `Authorization` from a peer that is not loopback | the same `401` `channel: refused` (Bearer is loopback only) |
| No `Authorization`, `Basic`, wrong or revoked token (routes with `deviceToken`, loopback peer) | `401 unauthorized` + `WWW-Authenticate: Bearer` |
| Plugin disabled in the profile (a guard reads `plugins.enabled` every ≤ 5 s) | `503 plugin_disabled` and the server shuts down |
| Exception in the handler | `500 internal` (short message) |
| Unknown route, missing or wrong token or channel tag, or a `Content-Length` over the route's cap: decided from the head, **before** any byte of the body is read. Caps: 16 KiB for pairing, 1 MiB by default, 16 MiB only for `POST /ext/sync/subscriptions` and a search page result; `Transfer-Encoding` is refused | `404` / `401` / `422 invalid`, connection closed |
| More than 32 connections at once | `503 ext_endpoint_down` ("too many connections"), closed without a thread and without CORS headers |

`OPTIONS` preflight (only without `host_permissions`): `204`, `Access-Control-Allow-Origin: <origin>`, `Vary: Origin`,
methods `GET, POST, PATCH, OPTIONS` (`PATCH` since 0.2, for the browser routes of §6; the service worker has
`host_permissions` on `http://127.0.0.1/*` and sends no preflight there; to another computer it does), headers
`Authorization, Content-Type, X-HTBox-Device, X-HTBox-Session, X-HTBox-Counter, X-HTBox-Auth`, `Max-Age: 600`;
echoes `Access-Control-Allow-Private-Network`/`-Local-Network` when asked. Answers with a valid `Origin` carry
`Access-Control-Allow-Origin: <origin>`, `Access-Control-Expose-Headers: X-HTBox-Sealed` + `Vary: Origin`.

**HTTP status** (only on this server): the one in `x-error-codes[code].http` in api.yaml; success = 200. The body is
always the envelope. The extension decides by the body (`ok`/`error.code`), not by the status alone. One exception,
the page the browser opens itself after removing the extension (`GET /ext/uninstalled` with `Accept: text/html`):
HTML, `200`/`404`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; …`,
`Referrer-Policy: no-referrer` (§3, item 10).

## 4.1 Sealed channel v2

Every authenticated route (`deviceToken` in api.yaml) travels sealed: after the pairing the token itself never
crosses the wire again, each request is signed and its body sealed, a captured request cannot be replayed, and the
server answers sealed too. It is the only way in from another computer; on this computer it is what this extension
uses whenever the server announces it. Implementations: `plugin/core/secure_channel.py` (primitives),
`plugin/ext/channel.py` (the gate, the window, the session state), `plugin/ext/_mount.py` (the gate per route and the
sealed replies), `plugin/ext/pair.py` (`sealed_token`), `extension/src/lib/channel.ts` and `extension/src/lib/client.ts`.
Shared vectors: `contract/vectors/channel-v2.json` (written by `contract/vectors/make_channel_v2.py`), reproduced by
`tests/test_secure_channel.py` and `extension/test/channel.test.ts`; the real client against the real server:
`tests/test_pairing_interop.py`. No version before 0.2.2 shipped a channel, so there is no compatibility with an
earlier format.

**Session.** `GET /health` announces `channel: {v: 2, nonce}`. `nonce` = 64 lowercase hex digits =
`r(12 bytes) || t(4 bytes, big-endian, seconds since this server instance started) || HMAC-SHA256(secret,
"hermestube-session-v2|" || r || t)[:16]`. The 32-byte secret and every window belong to the server instance
(`ExtServer.channel`): they are born with it and die at its stop, so a change of bind, a `stop_local` +
`ensure_server` or a reload invalidates every session. A session is refused when it is not 64 lowercase hex digits,
when its HMAC is not this instance's, when its `t` is ahead of the instance clock or older than 600 s
(`SESSION_TTL_S`), and when it was evicted. A session's state is born only with its first valid tag. Limits:
8 live sessions per device and 4096 in total (`MAX_SESSIONS_PER_DEVICE`, `MAX_SESSIONS`), least recently used
evicted first; an evicted session is marked dead until its `t` expires and is never created again (past 16 384 dead
marks the oldest go, and every session up to their `t` is refused).

**Keys.** `ikm = bytes.fromhex(token_hash)` (the 32 bytes of the hex `sha256(token)` the database already keeps: the
server never needs the token), `salt = bytes.fromhex(session)`, HKDF-SHA256 with 32-byte output, one key per purpose:

| Key | HKDF `info` | Use |
|---|---|---|
| `k_auth` | `hermestube-auth-v2` | the request tag |
| `k_c2s` | `hermestube-body-c2s-v2` | request bodies |
| `k_s2c` | `hermestube-body-s2c-v2` | replies |

**Target.** The client signs `u.pathname + u.search` of `new URL(base + path)`; the server checks the request target
exactly as it arrived on the request line (`self.path`, not decoded). The query is covered.

**Signed text.** `S = "v2\n" + METHOD + "\n" + target + "\n" + device + "\n" + session + "\n" + counter`, with the
counter in decimal (no leading zero, 0 to 2^53 − 1). The request carries, and no `Authorization`:

| Header | Value |
|---|---|
| `X-HTBox-Device` | the device id (at most 64 characters) |
| `X-HTBox-Session` | the session of the last proven `/health` |
| `X-HTBox-Counter` | the counter, decimal |
| `X-HTBox-Auth` | `hex(HMAC-SHA256(k_auth, S + "\n" + length of the sealed body in bytes))`, `0` without a body |

The sealed reply carries `X-HTBox-Sealed` = `2` (exposed to the extension by CORS, §4).

**Request body.** `nonce12 = 4 zero bytes || counter (8 bytes, big-endian)`; body = `nonce12 || AES-GCM(k_c2s,
nonce12, the JSON body, AAD = S)`, sent as `application/octet-stream`. The nonce must carry the counter of the header:
the server opens it with the counter the tag authenticated.

**Reply.** After the gate, every reply (2xx or a domain error, with the HTTP status of its error code) is sealed:
`X-HTBox-Sealed: 2`, `application/octet-stream`, body = `nonce12 || AES-GCM(k_s2c, nonce12, the envelope JSON,
AAD = S')`, where `S'` is `S` with `v2-resp` in place of `v2` and `nonce12` carries the request's own counter. There
is no counter of replies: the client opens each one with its own request's counter, so replies may arrive in any
order; with one key per direction a nonce never repeats under one key, and a reply sent back as a request does not
open.

**Gate** (`_mount._channel_gate` and `channel.check_head`, from the head, before a byte of the body is read), in
order: a route that declares a body and comes with `Content-Length: 0` → refused; a known, not revoked device; a
valid session (above); the right tag, with the declared length equal to `Content-Length`; the counter inside the
window. The counter is then marked under the state's lock (test and mark at once: two requests with the same counter
→ exactly one passes) and `devices.last_seen` moves (never before a valid tag). After that: a token paired with
another origin and a different `Origin` present → sealed `403 origin_mismatch`; a `Content-Length` over the route's
cap → sealed `422 invalid`, the connection closed unread. Only then is the body read and opened; a body that does not
open under that counter → the refusal below (the counter stays spent).

**Window.** Per device and session: a bitmap of `WINDOW = 64` behind the highest counter seen; each counter in
`[highest − 63, highest + MAX_SKIP]`, with `MAX_SKIP = 64`, is accepted once, out of order too. A new session starts
below 0, so its first counter is at most 63.

**Errors.** Every failure of the channel (unknown or revoked device, bad or dead session, wrong tag, a counter used
or outside the window, a body that does not open) answers the same `401 {"ok": false, "error": {"code":
"unauthorized", "message": "channel: refused"}}` in clear, with `WWW-Authenticate: Bearer`: nothing tells the cases
apart.

**Proof.** `GET /health?device=&nonce=` answers `proof = HMAC-SHA256(key = token_hash hex as text,
"hermestube-server-v2|" + client nonce + "|" + port + "|" + channel nonce)`, where the channel nonce is the session
the same answer announces (`""` without one). The client arms a channel only from an answer whose proof covers its
session.

**Without `cryptography`.** The `/health` announces no `channel`, the server never listens on `0.0.0.0` (the stored
choice stays, `POST /network` `local_network` → `invalid`, `GET /network` `reason: needs_crypto`), and an extension
on this computer keeps Bearer while its pairing is not `channel: 2`.

**Bearer only from loopback.** `Authorization: Bearer` is accepted only when the TCP peer (`Request.peer`, the
address of the connection) is loopback; from any other peer the answer is the refusal above. A request that carries
any `X-HTBox-*` header goes to the channel gate and never to the Bearer check.

**Pairing.** PAKE round 2 answers `{device, sealed_token}` and no `token`: `sealed_token = base64(iv12 ||
AES-GCM(HKDF-SHA256(ikm = the SPAKE2 key, salt = empty, info = "hermestube-token-v2"), iv12, token, AAD = device id))`
with a random `iv12`, so only the two ends of the PAKE can read it. The legacy body `{code, name}` and
`POST /pair/invite` answer the token in clear, so they are served only to a loopback peer (from another computer
→ `403 host_forbidden`).

**Client** (`client.ts`). It proves the address (§2) and arms the channel of that answer (a new session: new keys,
counters from 0). A `401` of the channel (a restart of Hermes kills every session) drops the channel and the proof of
that address, proves again and repeats the request **once**: the refusal comes before any handler ran, so repeating
is safe. Only a proof that fails ends in `unauthorized` (`reason: server_unverified`). A pairing whose token came as
`sealed_token`, or that had one sealed exchange, is stored with `channel: 2`; from then on, and always when `host`
is not loopback, it never sends Bearer: a proven `/health` without a channel is `server_unverified`, a 2xx in clear
on an authenticated route is `internal`, and a sealed reply that does not open is `internal`.

## 5. Routes

All on `http://<host>:<port>` (`127.0.0.1`, or a served address on the wide bind, §1), JSON body/answer, envelope;
every authenticated route goes sealed (§4.1), Bearer only from loopback. `x-handler` = function in `x-module`;
`x-deps` = services injected by `wiring` (§9). Owners: `contract/owners.yaml`.

| Method and path | Auth | x-module (x-handler) | x-deps | `data` |
|---|---|---|---|---|
| `GET /health?device&nonce` | — | `plugin/ext/_server.py` | — | `HealthResponse` |
| `GET /health?seen=pairing` | — | `plugin/ext/_server.py` (`_pairing_hello`) | — | `HealthResponse` (records `meta.ext_pairing_seen_at`, §2) |
| `POST /pair/complete` | — (`Origin` required) | `plugin/ext/pair.py` (`pair_complete`) | devices | `PairedDevice` (PAKE round 1: `PairPakeChallenge`) |
| `POST /pair/invite` | — (`Origin` required) | `plugin/ext/pair.py` (`pair_invite`) | db, devices | `PairedDevice` (§3 "The invitation") |
| `POST /ext/unpair` | Sealed (Bearer on loopback) | `plugin/ext/pair.py` (`unpair`) | devices | `{revoked}` |
| `POST /ext/uninstall-key` | Sealed (Bearer on loopback) | `plugin/ext/pair.py` (`uninstall_key`) | db | `{key}` (§3, item 10) |
| `GET /ext/uninstalled?d&k` | — (opened by the browser) | `plugin/ext/pair.py` (`uninstalled`) | db, devices, settings | `{revoked, lang}`; `Accept: text/html` → the page (`plugin/ext/pages.py`), 200 / 404 |
| `GET /ext/state?v` | Sealed (Bearer on loopback) | `plugin/ext/state.py` (`get_state`) | sync, taxonomy, db | `ExtState` |
| `POST /ext/sync/subscriptions` | Sealed (Bearer on loopback) | `plugin/ext/sync.py` (`sync_subscriptions`) | sync | `SyncReport` |
| `POST /ext/sync/watch` | Sealed (Bearer on loopback) | `plugin/ext/sync.py` (`sync_watch`) | sync | `{count}` |
| `GET /ext/feed?tab=\|folder=\|channel=&limit&cursor` | Sealed (Bearer on loopback) | `plugin/ext/feed.py` (`get_feed`) | feed | `FeedPage` |
| `POST /ext/videos/state` | Sealed (Bearer on loopback) | `plugin/ext/feed.py` (`post_videos_state`) | video_state | `ExtVideoStateResult` |
| `POST /ext/read` | Sealed (Bearer on loopback) | `plugin/ext/feed.py` (`post_read`) | refresher | `{changed}` |
| `GET /ext/queue?peek` | Sealed (Bearer on loopback) | `plugin/ext/queue.py` (`get_queue`) | cleanup, channels | `ExtQueueView` |
| `POST /ext/queue/{id}/result` | Sealed (Bearer on loopback) | `plugin/ext/queue.py` (`post_queue_result`) | cleanup | `QueueItem` |
| `GET /ext/search-jobs?limit` | Sealed (Bearer on loopback) | `plugin/ext/search.py` (`get_search_jobs`) | searcher | `{items: SearchJob[]}` |
| `POST /ext/search-jobs/{id}/result` | Sealed (Bearer on loopback) | `plugin/ext/search.py` (`post_search_result`) | searcher | `SearchJob` |
| `GET /ext/library` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`get_library`) | taxonomy, channels, feed | `ExtLibrary` |
| `GET /ext/channels/{id}` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`get_channel`) | channels, taxonomy, feed | `ExtChannelView` |
| `PATCH /ext/channels/{id}` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`patch_channel`) | db, channels, taxonomy, changelog | `ExtChannelChange` |
| `POST /ext/channels/follow` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`follow_channel`) | db, channels, taxonomy, changelog, refresher | `ExtChannelChange` |
| `POST /ext/folders` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`create_folder`) | db, taxonomy, channels, changelog | `ExtFolderChange` |
| `PATCH /ext/folders/{id}` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`patch_folder`) | db, taxonomy, changelog | `ExtFolderChange` |
| `POST /ext/folders/reorder` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`reorder_folders`) | db, taxonomy, changelog | `ExtReorderResult` |
| `POST /ext/changes/{id}/undo` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`undo_change`) | changelog, channels, taxonomy | `UndoResult` |
| `GET /ext/prefs` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`get_prefs`) | db, clock | `BrowserPrefs` |
| `PATCH /ext/prefs` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`patch_prefs`) | db, clock | `BrowserPrefs` |
| `GET /ext/playlists?video_id` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`get_playlists`) | db, clock | `PlaylistsView` |
| `POST /ext/playlists/{id}/items` | Sealed (Bearer on loopback) | `plugin/ext/library.py` (`add_playlist_items`) | db, clock, video_store | `ExtPlaylistItemsResult` |
| `GET /ext/package` | Sealed (Bearer on loopback) | `plugin/ext/package.py` (`get_package`) | — | `ExtPackageFiles` (§3 "Updating in place") |

Gate: the channel (`plugin/ext/channel.py`, §4.1) or, from a loopback peer, the Bearer check (`plugin/ext/auth.py`),
both called by `_mount.py` from the request head, before any handler.

## 6. Semantics per route

### `GET /ext/state` — `ExtState`
- Read by the background **every 30 s while paired** through `chrome.alarms` (`ALARMS.state`, `EXT_STATE_ALARM_S`),
  even with no YouTube tab open (the alarm wakes the service worker). Cached in `STORAGE_KEYS.stateCache`.
- The handler calls `SyncIngest.ext_state(device_id)`, which calls `Refresher.kick_if_due()` (non-blocking) and
  answers right away (< 2 s; target < 100 ms).
- Fields: `new_total`; `tabs[]` (`TabCount`: `tab_id`, `name`, `icon`, `count` of new ones) and `folders[]`
  (`FolderCount`: `folder_id`, `name`, `parent_id`, recursive `count`, and since 0.2 `favorite` and `sort`) for the
  sidebar; `search_pending`; `queue_pending`; `home_on_youtube`; Extras `extras_honest_thumbnails`, `extras_hn_lens`,
  `extras_hn_channels`, `extras_import_lists`; `refresh_running`; `last_rss_at`; `language`; `device_id`;
  `server_time`; since 0.2 `prefs` (`BrowserPrefs`, the same record as `GET /ext/prefs`); then
  `favorites_new_total`: the new videos of the channels inside the ⭐ folders (subfolders included)
  together with the ⭐ channels, each video counted once, by the same rules as `new_total` (the bar's
  top count with "Only favorites" on; a ⭐ channel inside a ⭐ folder is not counted twice).
- **The running version.** `GET /ext/state?v=<version>` carries the `version` of the extension's
  `manifest.json` (`N.N.N`, optional query parameter; no new header, the preflight does not change).
  The server keeps, per device, the last version reported and when (`meta`, JSON; cleared when the
  device is revoked); a malformed value is ignored, never an error. `GET /devices` answers it as
  `ext_version` on every item (`null` when that browser never reported one: an older extension). The
  Desktop compares it with `GET /extension/setup` `bundled_version` (the version the plugin ships)
  to tell that the browser still runs an older copy than the folder Hermes wrote.
- **The running build.** The same call carries `b=<stamp>`: the build stamp compiled into the extension's service
  worker, 64 lowercase hex (the SHA-256 of the built extension folder, every file sorted by path, with the stamp's
  place holding a placeholder of 64 zeros; written by `extension/build-stamp.mjs`). A browser keeps running the service
  worker it loaded until the person presses Reload on the extension's card, even after the folder's files are
  replaced and the worker is stopped and started again; a page of the extension (popup, update page) is loaded fresh
  from the folder. So only the service worker sends `b`, and only the stamp compiled into it. The server stores it
  with the version in the same per-device entry (same lifetime: cleared on revoke); a malformed `b`, or one sent
  without a valid `v`, is ignored, never an error, and a report without one leaves the entry without a stamp (an
  extension older than the stamp keeps working). `GET /devices` answers it as `ext_build` on every item (`null` when
  none); `GET /extension/setup` answers `bundled_build`, the stamp of the copy the plugin ships, read from its
  `background.js`. The Desktop asks for the update when the browser's version is older than `bundled_version`, or equal
  with `ext_build` other than `bundled_build` (a missing `ext_build` counts as other once the plugin answers
  `bundled_build`); a newer version is never asked to go back. A plugin that answers no `bundled_build` is compared by
  version only.
- **Additive fields, both directions.** A 0.1 extension ignores `prefs`, `favorite` and `sort`. A 0.2 extension
  talking to a 0.1 plugin gets none of them and uses the defaults: `prefs` absent = `BrowserPrefs` defaults
  (`bar_position: left`, the rest `false`), `favorite` absent = `false`, `sort` absent = the order of the list,
  `favorites_new_total` absent = add up the ⭐ folders and channels on the extension's side.
  The library routes below answer `404 not_found` on a 0.1 plugin (unknown route): the bar then works read-only,
  as in 0.1.
- The extension's reactions: `search_pending > 0` → turns on the search poll (§6, searches; an extension that
  executes searches also calls `GET /ext/search-jobs` once per state read, see "Declaring the executor");
  `queue_pending > 0` → lists the approved items and waits for "Run now" in the popup before the executor runs (below);
  `extras_honest_thumbnails` turns `content/thumbs` on/off (undoes it when off); `home_on_youtube` turns
  `content/home` on/off.

### `GET /ext/feed` — `FeedPage`
- Same engine and same tab as the Desktop (`FeedEngine.page`/`preview`). Exactly one of `tab`, `folder`, `channel`.
  Opaque `next_cursor` (`null` = end). Each item carries `video`, `channel` (or `null`), `state`, `reaction`,
  `is_new`, `why {via, label, detail}`, `badges` (e.g. `hn`).
- Thumbnail: `https://i.ytimg.com/vi/<id>/hqdefault.jpg`; with the honest-thumbnails Extra, `…/hq2.jpg`.

### `POST /ext/sync/subscriptions` — subscriptions, signal `complete|partial`
- Body: `{channels: ChannelIn[], signal}` with the **whole list** in one request (up to 5000).
- `complete` = the scraper scrolled `/feed/channels` to the end: only then do absent `subscribed` channels become
  `ex` ("cancelled outside the app"). `partial` (scrolling interrupted, timeout) **never** marks absent ones.
  Resending is idempotent.
- When: every 6 h (`ALARMS.sync`) and on demand (the popup's "sync now", `sync.now`).

### `POST /ext/sync/watch` — history batch
- The tracker counts a video as watched at > 60% of it **or** > 4 min; it sends `sync.watch` to the background, which
  collects it in `STORAGE_KEYS.watchOutbox` and sends batches of up to 500 (on the 30 s alarm or when 50 pile up).
  Idempotent by `(video_id, watched_at)`; it leaves the outbox only after the `ok`.

### Unsubscribe queue — `GET /ext/queue` and `POST /ext/queue/{id}/result`
- `GET /ext/queue` hands out **only** `approved` items with `approved_via` (human approval: RPC `cleanup.approve`
  from Hermes Desktop, or `/tube cleanup` at the local Hermes CLI prompt; a chat app only lists), oldest first, with the channel (`url`/`handle`) to open the page.
- The executor runs **one at a time**: `POST …/result {status: running}` → opens the channel in a **visible** tab
  (Chrome does not render a background tab) — **one tab per round**, next to the tab it started from, reused across
  the items and closed at the end (focus goes back to the original tab) → `queue.execute` in the content script
  (checks the channel, clicks, confirms, verifies) → `POST …/result {status: done|failed, error}` → random pause of
  3–6 s → next. Up to 20 items per round. `done` of an `unsubscribe` → the channel becomes `ex`; of a `resubscribe` →
  `subscribed`. Repeating the same result is idempotent; an `undone` item (undone in the Desktop before it ran) →
  `409 conflict`: the extension skips it. It never runs an item that did not come from `GET /ext/queue`.
- **One human click releases the current queue ("Run now").** Approval in Hermes is not enough for the extension to
  act; one Run now click releases the items listed at that moment (up to 100) for 2 hours, and the rounds that follow
  run them with no further click. Why: it
  cannot tell who wrote an approved row into the plugin's database. With `queue_pending > 0` the service worker calls
  `GET /ext/queue?peek=1` (additive query parameter: **every** approved item with a human `approved_via`, oldest
  first, at most 100, with their channels; **nothing is lent**; an older server ignores the parameter and lends one
  item, which is harmless), stores the list in `chrome.storage.session` (`queue_waiting`) and shows the count on the
  toolbar badge. The popup shows "N approved unsubscribes are waiting" (or "N approved changes are waiting" when a
  resubscribe is in the list) with the channel names, **Run now** and **Not now**. Run now writes exactly the listed
  ids to `chrome.storage.session` (`queue_release`, `{ids, at}`) and sends `queue.resume`; the executor runs a round
  only with a release, takes items from `GET /ext/queue` as before and runs **only released ids, each once** (an id
  is removed from the release as soon as it starts). An item handed out that is not in the release ends the round
  before any click; it shows up in the next prompt. Not now writes `queue_snooze` (no badge for those ids).
  `chrome.storage.session` is reachable only by extension pages and the service worker (the extension never widens
  its access level to content scripts), so no page, content script, server response or message can release a round;
  Chrome clears it when the browser closes or the extension reloads, which drops any release. A release older than
  2 h is ignored. Holds and Stop keep the remaining released ids (Resume continues with them).
- `error` (a short, stable reason, `QUEUE_REASONS` in `background/queue.ts`): `button_not_found`,
  `confirm_not_found`, `state_unchanged`, `wrong_channel` (no click), `logged_out`, `challenge`, `timeout`,
  `stopped`, `interrupted`, `tab_closed`, `invalid_item`, `page_error`; notes on `done`: `not_subscribed`,
  `already_subscribed`.
- **Stop / Resume.** "Stop" (the button of the notice on the page, `Esc`, the queue tab closed by the user, or the
  popup through the `queue.stop` message) writes `STORAGE_KEYS.queueCtl` and the queue stops after the click in
  progress; it **stays stopped until someone resumes it** (no deadline). "Resume" (popup: the `queue.resume`
  message, also the "Try again" of a held queue) only **releases** the queue and asks for a fresh `ExtState` — what
  runs is still exclusively what `GET /ext/queue` hands out. The popup does not write to storage nor create, choose
  or approve an item.
- **Held** (not running until the deadline, or until Resume): logged out of YouTube 1 h, verification/captcha 6 h,
  two failures in a row 30 min, the 20-item cap 5 min. Progress for the screens in `STORAGE_KEYS.queueRun`
  (`QueueProgress`, `shared/ext-messages.ts`).
- **Service worker restart**: the item that was in progress becomes `failed/interrupted` (or the real result, if it
  was already done), is reported once and **never repeated** (ledger `STORAGE_KEYS.queueLedger`); the orphan tab is
  closed and focus is given back.

### Delegated searches — `search_jobs`
- The brain (`Searcher.search_many`) creates one job per search with `expires_at = created_at + 15 s` (one window
  for the whole batch) and `ExtState.search_pending` goes up. It only waits for the extension when **all** of these
  hold: a device was seen in the last 60 s, the server is up, and a device called `GET /ext/search-jobs` in the last
  90 s (`SEARCH_EXECUTOR_WINDOW_S`; the server stores the instant of every such call, with or without jobs). Otherwise
  the jobs are born `expired` and the host runs every search at once.
- **Declaring the executor.** An extension that executes delegated searches calls `GET /ext/search-jobs` once on
  **every state read** (the 30 s alarm), even with `search_pending = 0` — usually an empty `{items: []}`. That call is
  the only thing that tells the server to wait for it. An extension without a search executor never calls the route,
  so a paired browser never makes a search wait. Nothing else changes on the server for a later version that executes
  searches.
- The background polls `GET /ext/search-jobs` **every 3 s while `search_pending > 0`** (`SEARCH_JOBS_POLL_MS`);
  with 0, it goes back to the one call per state read. Each `GET` moves the jobs handed out to `claimed` (up to
  `limit`, default 4).
- For each job: if `expires_at` has already passed (server clock: use `ExtState.server_time` for the skew), drop it.
  Otherwise open `https://www.youtube.com/results?search_query=…` (with `sp=EgIIBA%3D%3D`, the "uploaded this month"
  filter, when `order = date` — YouTube's sort by date stopped working) in a background tab, `search.extract` returns
  the `ytInitialData`, and `POST /ext/search-jobs/{id}/result {payload}` (or `{error}`). Expired on the server →
  `409 conflict` (the host already covered it): ignore it.

### `POST /ext/videos/state`, `POST /ext/read`
- Quick actions of the Home and the sidebar on youtube.com; same semantics as `POST /videos/state` and `POST /read`.
- `POST /ext/videos/state` (the bar's "Watch later" too) → `ExtVideoStateResult {changed, change_id}`: a browser
  write under rules 2 and 3 of "Browser library and actions" (`actor=extension`, device id, `change_id` for the bar's
  Undo; `null` when the video was already in that state). An older server answers `{changed}` only: no Undo.

### Browser library and actions (0.2)

The bar on youtube.com and the popup can organize the library: move a channel to a folder, create a folder while
moving, reorder sibling folders, star a channel or a folder, follow a channel without subscribing, add the page's
video to a local playlist, and change the browser preferences. Every one of these goes through the same services the
Desktop uses (no SQL of its own in the handlers).

**What the server guarantees (protocol rules, each one backed by a test over every `/ext/*` route):**

1. **Scope of the writes.** The write routes only change channels (folder, ⭐, follow), folders (create, ⭐, order),
   the browser preferences, local playlists (add) and a video's state ("Watch later", `POST /ext/videos/state`).
   Nothing else.
2. **History.** Every write to a channel, a folder, a video's state or a playlist's items records a `ChangeLog` entry
   with `actor=extension`, and the device id in the entry's `payload` (`device_id`); a request that changes several
   things records one history group, and the answer's `change_id` undoes the whole request. A playlist add records
   only the videos it added (`playlist_add`; the video already there → no entry, `change_id: null`), and a video
   already in the state asked for records nothing. Preferences are not history (no `change_id`, no undo), exactly
   like the Desktop's own writes of the same data.
3. **Undo.** `POST /ext/changes/{id}/undo` only undoes a change made by the extension from the same browser (every
   entry of the group has `actor=extension` and the calling device's id); a change made in Hermes or by another paired
   browser → `409 undo_refused` with `reason: other_actor` and nothing changes. It also answers `409 undo_refused`
   with `reason: not_undoable` when the group holds something the browser routes never write (a sync's `ex` marking,
   a follow that brought an `ex` channel back) or when a later history entry, not undone and outside the group,
   touches the same channel or folder: an old state never overwrites a newer choice, and undoing a follow never
   deletes a channel that was organized since. For videos, the same: a later history entry on the video's state, a
   state no longer what the change set (a sync marked it watched), or a playlist item taken out or added again since
   (or the playlist deleted) → `not_undoable`. Undoing "Watch later" puts the video back exactly as it was; undoing
   an add to a playlist takes out only the items that add put there. A write the browser could never undo answers `change_id: null`, so
   the bar offers no Undo that always fails. The Desktop's `POST /changes/{id}/undo` keeps undoing everything, the
   browser's changes included.
4. **Never the unsubscribe queue.** No `ext` route outside `/ext/queue*` touches the queue: the browser never creates,
   approves or changes an item of the unsubscribe queue, never reaches the cleanup, and never sets a channel's
   relation to `subscribed` or `ex` (following makes it `followed`, nothing more). Cancelling a subscription keeps
   needing the approval in Hermes and the "Run now" click in the popup (§6, unsubscribe queue).
5. **No destructive edits.** The browser does not delete or rename a folder and does not delete a channel; it does not
   change a channel's title, tags, mute or note. Those stay in Hermes.
6. **Closed bodies.** A write body with an unknown field, a wrong type or a value out of range → `422 invalid`, and
   nothing is written (no partial effect). Limits are the Desktop's (folder name 1–200 characters,
   sibling-only reorder of at most 500 ids, 1–200 video ids). Folders created from the browser sit at most 10 levels
   deep and stop at 500 folders in the library (Hermes is not limited).
7. **Errors are clean.** A busy database answers `409 busy` on a write (nothing half done) and never `500` on a read.
8. **Who calls.** Only the extension's background (service worker) calls these routes, with the device token;
   content scripts only send messages to the background (§7), and the bar acts only on a real click
   (`event.isTrusted`). The AI features (topic tabs, "Organize with Hermes") are not reachable from here.

**Routes:**

- `GET /ext/library` → `ExtLibrary`: every folder in tree order (a parent before its children; siblings by `sort`)
  as `FolderCount` with recursive new count, `favorite` and `sort`; the `subscribed` and `followed` channels
  (`Channel`, by title) with `folder_id`, `favorite`, `relation`; `new_by_channel` (only channels with news);
  `unfiled_new` (channels without a folder); `new_total`. Read when the bar opens or enters edit mode.
- `GET /ext/channels/{id}` → `ExtChannelView` for the page's channel. `{id}` is the `UC…` id or the `@handle`
  (URL-encoded) when that is all the page shows. `known: false` (and `channel: null`) when the channel is not in the
  library under any relation: the card offers "Follow". Otherwise `channel.relation` says subscribed, followed, ex
  or ignored; `folder_path` gives the folder and its parents, root first; `new_count`.
- `PATCH /ext/channels/{id}` `{folder_id?, favorite?}` → `ExtChannelChange {channel, change_id}`. Unknown channel →
  `404 not_found` (follow it first); unknown folder → `404 not_found`.
- `POST /ext/channels/follow` `{url_or_handle, folder_id?}` → `ExtChannelChange`. Same path as pasting a channel in
  Hermes; a `UC…` id needs no lookup. Already subscribed or followed → the channel with `change_id: null`; `ex` or
  `ignored` → `followed` (an `ex` one answers `change_id: null` too: only Hermes can undo it, since undoing would set
  `ex` again). Never `subscribed`; nothing is written to the YouTube account. A lookup slower than the deadline answers
  `timeout` (`details.pending: true`) and keeps going: the channel shows up shortly and its first videos are fetched
  then; the same request sent again meanwhile joins the running lookup instead of asking YouTube again.
- `POST /ext/folders` `{name, parent_id?, channel_id?}` → `ExtFolderChange {folder, change_id}`. With `channel_id`,
  the channel moves into the new folder in the same history group (one undo reverts both). From the browser a
  folder sits at most 10 levels deep (`422 invalid`, `details.field: parent_id`) and no folder is created once the
  library has 500 (`409 conflict`).
- `PATCH /ext/folders/{id}` `{favorite}` → `ExtFolderChange`. Only ⭐.
- `POST /ext/folders/reorder` `{ids}` → `ExtReorderResult {count, change_id}`: sibling folders only.
- `POST /ext/changes/{id}/undo` → `UndoResult {undone}` (rule 3).
- `GET /ext/prefs` / `PATCH /ext/prefs` → `BrowserPrefs`. The PATCH is partial; `updated_at` is the server's. The
  Desktop edits the same record (`GET/PATCH /prefs/browser`); a change made there reaches the browser on the next
  state read (`ExtState.prefs`, up to 30 s, or at once when the tab gets focus).
- `GET /ext/playlists?video_id` → `PlaylistsView {items, member_of}`; `POST /ext/playlists/{id}/items`
  `{video_ids}` → `ExtPlaylistItemsResult {playlist, changed, change_id}` (rules 2 and 3; an older server answers
  without `change_id`: no Undo). Local playlists only; only videos the library knows (read through
  `VideoStore.get`, dependency `video_store`).

**Preferences: what syncs and what stays in the browser.** `bar_position` (`left` inside YouTube's menu, `right` as a
dock, `off` = nothing injected), `only_favorites`, `home_enabled` and `home_replaces_youtube` live in the plugin and
sync both ways. The block collapsed or open, the dock open or closed and the folders open in the tree stay in
`chrome.storage.local` (`STORAGE_KEYS.barUi`, `STORAGE_KEYS.sidebarTree`) of each browser.

## 7. Internal messages (popup/content ↔ background)

Contract in `shared/ext-messages.ts` (`ExtRequests`, `ExtTabCommands`, `ConnectionStatus`, `STORAGE_KEYS`,
`ALARMS`). Only the background does `fetch` to the server (a web page and a content script get "Failed to fetch" on
loopback). Every answer is `Envelope<res>`. Router and typed client: `extension/src/lib/**`.

Browser library and actions (0.2): `library.get`, `channel.get`, `channel.update`, `channel.follow`,
`folder.create`, `folder.update`, `folders.reorder`, `change.undo` (background module `background/library`) and
`prefs.get`, `prefs.set` (background module `background/prefs`); `playlists.get`, `playlist.add` (with the library
module). One message per route of §6 "Browser library and actions"; the background forwards to the route and answers
its envelope. The content script sends a write message only after a real click (`event.isTrusted`).

## 8. Manifest per module (MV3)

| Module | `permissions` | `host_permissions` / content script |
|---|---|---|
| `background/index` + client | `storage`, `alarms` | `http://127.0.0.1/*` (covers the 10 ports; no preflight) |
| `background/pairing` + `popup` | `storage` | — (`action.default_popup`) |
| `background/sync`, `background/history` + `content/scraper`, `content/tracker` | `tabs`, `scripting`, `alarms` | `https://www.youtube.com/*` |
| `background/queue` + `content/unsubscribe` | `tabs`, `scripting` | `https://www.youtube.com/*` |
| `background/search` + `content/search` | `tabs`, `scripting`, `alarms` | `https://www.youtube.com/*` |
| `content/sidebar`, `content/thumbs` | — | content script on `https://www.youtube.com/*` |
| `content/home` | — | content script on `https://www.youtube.com/*` |

Final manifest: `"permissions": ["storage", "alarms", "tabs", "scripting"]`,
`"host_permissions": ["http://127.0.0.1/*", "https://www.youtube.com/*"]`, no `optional_host_permissions`,
`background.service_worker` =
`background.js` (`type: module`), `content_scripts` on `https://www.youtube.com/*` (`content.js`; `main-world.js`
with `world: MAIN` if it exists), `action.default_popup` = `popup/index.html`; optional `"key"` for a stable id. No
`cookies`, no `webRequest`, no password reading.

## 9. Signatures of the transports and of the handlers

```python
# plugin/ext/_mount.py

# {"ok": True, "data": <JSON>} | {"ok": False, "error": {"code", "message", "reason"?, "details"?}}
Envelope = dict[str, Any]

# (device, body, query) -> Envelope.
# - device: the authenticated device (None on routes without Bearer)
# - body: JSON of the body (None on GET)
# - query: query parameters + path parameters (/ext/queue/{id}/result → query["id"])
# Pure function: no process state, no os.environ, no get_hermes_home(). It may raise
# TubeError: the mount turns it into an envelope + the HTTP status from x-error-codes.
Handler = Callable[[Device | None, Mapping[str, Any] | None, Mapping[str, str]], Envelope]

# (Authorization, Origin) -> Device; raises Unauthorized / an origin error
Authenticator = Callable[[str | None, str | None], Device]


@dataclass(frozen=True)
class ExtHandlers:
    """One field per `x-handler` of api.yaml (x-transport: ext routes, except /health)."""

    authenticate: Authenticator
    pair_complete: Handler
    pair_invite: Handler
    unpair: Handler
    uninstall_key: Handler
    uninstalled: Handler
    get_state: Handler
    sync_subscriptions: Handler
    sync_watch: Handler
    get_feed: Handler
    post_videos_state: Handler
    post_read: Handler
    get_queue: Handler
    post_queue_result: Handler
    get_search_jobs: Handler
    post_search_result: Handler
    get_library: Handler
    get_channel: Handler
    patch_channel: Handler
    follow_channel: Handler
    create_folder: Handler
    patch_folder: Handler
    reorder_folders: Handler
    undo_change: Handler
    get_prefs: Handler
    patch_prefs: Handler
    get_playlists: Handler
    add_playlist_items: Handler
    get_package: Handler


# Binds the §5 routes to the own server (the only mounter); applies §4 first.
def mount(server, *, handlers: ExtHandlers) -> None: ...


# plugin/ext/_server.py


# Starts (or reuses) the server and returns the port; None if it could not (→ ext_endpoint_down).
# Receives the profile ALREADY resolved by the caller (a new thread in the gateway sees the launch
# profile). Builds the handlers with wiring.ext_handlers(db=, settings=).
def ensure_server(
    *,
    db: Db,  # must live as long as the server: one Db per process/profile, never per request
    settings: Settings,
    data_dir: str | Path,
    handlers: ExtHandlers | None = None,  # None → wiring.ext_handlers(db=, settings=)
    port_base: int = 47615,
    port_span: int = 10,
    pairing_open: Callable[[], bool] | None = None,  # wiring passes DeviceAuth.pairing_open
    role: str | None = None,  # "gateway" | "host" | "cron" (diagnostics in meta)
) -> int | None: ...


# pair_complete receives the request's Origin in query["_origin"] and the server's port in
# query["_port"] (the mount injects both; the same keys coming from the client are dropped) and
# passes the origin on to DeviceAuth.complete_pairing(..., origin=).


# Real health: meta.ext_port answers /health with the stored ext_instance (short timeout).
# Becomes the ext_endpoint_up of BUILDS (Refresher, Searcher) and of GET /status.
def endpoint_up(*, db: Db, data_dir: str | Path) -> bool: ...


def current_port(*, db: Db) -> int | None: ...


# on_unload (registered in register(ctx))
def stop_local(data_dir: str | Path) -> None: ...


PORT_BASE = 47615
PORT_SPAN = 10
```

Each handler (a pure function with dependencies by name = `x-deps` in api.yaml):

```python
# plugin/ext/state.py
def get_state(
    device: Device | None, body: Mapping | None, query: Mapping[str, str], *, sync: SyncIngest
) -> Envelope: ...


# plugin/ext/auth.py
def authenticate(
    authorization: str | None, origin: str | None, *, devices: DeviceAuth
) -> Device: ...
```

`wiring` builds `ExtHandlers(get_state=functools.partial(state.get_state, sync=services.sync), …)` with the
services built on the `db` received in `ensure_server`. Service names = dependency names of
`BUILDS`/`DEPENDENCY_TYPES` in `plugin/core/types.py` (`sync`, `feed`, `video_state`, `refresher`, `cleanup`,
`channels`, `searcher`, `devices`, and for the browser routes `taxonomy`, `changelog`, `db`, `clock`). Services that
are built on the `Db` at the time of use (`BrowserPrefsService` of `core/prefs.py`, the local playlists of
`core/playlists.py`) are not in `BUILDS`: their handlers receive `db` (and `clock`) and call `build(db=…, clock=…)`.

## 10. Life cycle and accepted risks

- Nothing starts in `register()`; `on_unload` calls `stop_local` when the gateway is the owner. With the plugin host
  as owner, the `plugins.enabled` guard shuts the server down within ≤ 5 s (`plugin_disabled`).
- Python code under the alias does not reload on disable/enable: a Python change in the development profile
  (`HERMES_TUBE_DEV_PROFILE`) needs a gateway restart.
- Several profiles with the plugin = several servers in the range; `pairing_open` avoids spending attempts on the
  wrong one.
- The MV3 alarm has a 30 s minimum; the extension depends on nothing faster, except the search poll (3 s, only with
  `search_pending > 0`, as a chained `setTimeout` while the service worker is awake).
