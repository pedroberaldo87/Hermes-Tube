// shared/ext-messages.ts
/**
* Keys in chrome.storage.local (Hermes is the source of truth; here only cache and the connection's non-secret
* fields). The pairing's token is not here: it lives in the extension's own IndexedDB (`extension/src/lib/token-store.ts`).
*/
var STORAGE_KEYS = {
	/**
	* `{ port, device_id, paired_at, auth?, cred, status? }` (`StoredRecord`, `extension/src/lib/client.ts`): the connection
	* without its token; `cred` is the non-secret id of the token kept in `lib/token-store`. Never log the token.
	*/
	connection: "conn",
	/** last `ExtState` + `fetched_at` (ms). */
	stateCache: "state_cache",
	/** local queue of `WatchEvent`s not sent yet. */
	watchOutbox: "watch_outbox",
	/** `SyncStatus` of the last subscriptions sync (the popup reads it; the service worker dies). */
	syncStatus: "sync_status",
	/** scraped batch not sent yet (resend; after 15 min it goes as `partial`). */
	syncPending: "sync_pending",
	/** sync in progress (tab, start) — to close an orphan tab when the service worker restarts. */
	syncRun: "sync_run",
	/** history events refused by the server (`invalid`): diagnostics, never resent. */
	watchRejected: "watch_rejected",
	/** `{ device_name, paired_at }` of the current pairing (pairing writes it, the popup shows it). */
	pairInfo: "pair_info",
	/** port chosen in the popup's "advanced" (absent = automatic discovery). */
	pairPort: "pair_port",
	/** `QueueProgress` of the unsubscribe queue (the executor writes it, the popup shows it) + item in progress. */
	queueRun: "queue_run",
	/** `{ stopped, by, at }` — "Stop" (popup/notice on the page). It only stops; never tells anything to run. */
	queueCtl: "queue_ctl",
	/** items already started: never run again. */
	queueLedger: "queue_ledger",
	/** folders open in the youtube.com sidebar (`{expanded: string[]}`). */
	sidebarTree: "sidebar_tree",
	/**
	* `BarUiState`: what only this browser remembers about the bar (block collapsed, dock open). The synced preferences
	* (position, only favorites) live in the plugin (`ExtState.prefs`), never here.
	*/
	barUi: "bar_ui",
	/**
	* `InviteRecord`: what became of the invitation in the extension package (a short hash of the ticket, never the
	* ticket), so a used or refused one is never sent again.
	*/
	invite: "invite_state"
};
/** Names of the chrome.alarms alarms. */
var ALARMS = {
	/** every 30 s while paired: `GET /ext/state` (+ `kick_if_due` on the server). */
	state: "tube-state",
	/** every 6 h: sync subscriptions. */
	sync: "tube-sync"
};
// shared/ids.ts
var PLUGIN_ID = "hermes-tube";
/** Common message keys (i18n namespace `common`). */
var MESSAGE_KEYS = {
	/** No RPC on this backend (`-32601`/no `plugin-rpc-v1`): `{message}` fallback of the rpc.yaml methods. */
	openDesktopBackend: "open_desktop_backend",
	/** `ext_endpoint_up` false / the extension cannot find the server: "open Hermes to reconnect". */
	reconnectOpenHermes: "reconnect_open_hermes",
	/** Undo refused with reason `already_executed`. */
	alreadyExecuted: "already_executed",
	/** `llm_unavailable`: set a model for the `curator` task (Settings → Models). */
	noModel: "no_model"
};
var EXT_HOST = "127.0.0.1";
var EXT_PORT_BASE = 47615;
/** The 10 ports the extension scans with `GET /health` (keeps `service === PLUGIN_ID`). */
var EXT_PORTS = Array.from({ length: 10 }, (_, i) => EXT_PORT_BASE + i);
/**
* The address of the extension server: this computer by default, or `host` (a private IPv4 address of another
* computer on the local network, already checked by `isPrivateIPv4`).
*/
function extBaseUrl(port, host = EXT_HOST) {
	return `http://${host}:${port}`;
}
/** This computer, as the extension names it (`127.0.0.1`, or `localhost` typed by the person). */
function isLoopback(host) {
	return host === "127.0.0.1" || host === "localhost";
}
/**
* A literal private IPv4 address (10/8, 172.16/12, 192.168/16) in plain dotted decimal: four parts of 0–255, no
* leading zero, nothing around it. Never a name, never a shortened or hex form (the browser would read those as
* another address).
*/
function isPrivateIPv4(host) {
	if (typeof host !== "string" || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(host)) return false;
	const [a, b, c, d] = host.split(".").map(Number);
	if ([
		a,
		b,
		c,
		d
	].some((n) => n > 255)) return false;
	return a === 10 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168;
}
// extension/src/background/reinject.ts
/** Content scripts declared in the manifest: the URL patterns and the files to inject. */
function contentScripts(manifest) {
	return (manifest?.content_scripts ?? []).map((cs) => ({
		matches: (cs.matches ?? []).filter((m) => typeof m === "string"),
		files: (cs.js ?? []).filter((f) => typeof f === "string")
	})).filter((cs) => cs.matches.length > 0 && cs.files.length > 0);
}
/** Time limit for one tab: a renderer that does not answer is given up on (the next load brings the script). */
var REINJECT_TAB_TIMEOUT_MS = 1e4;
/** Injects into one tab; `true` when it took the script. Never throws, never waits past the time limit. */
async function injectInto(tabId, files) {
	let timer;
	const timeout = new Promise((resolve) => {
		timer = setTimeout(() => resolve("timeout"), REINJECT_TAB_TIMEOUT_MS);
	});
	try {
		const out = await Promise.race([chrome.scripting.executeScript({
			target: { tabId },
			files
		}).then(() => "ok"), timeout]);
		if (out === "timeout") console.debug("[tube] content script not re-injected in a tab: no answer in time");
		return out === "ok";
	} catch (e) {
		console.debug("[tube] content script not re-injected in a tab:", e instanceof Error ? e.message : String(e));
		return false;
	} finally {
		clearTimeout(timer);
	}
}
/**
* Injects the content scripts into the open tabs they match, all tabs at once, each with its own time limit: a tab
* that fails or hangs holds none of the others. Never throws; returns how many tabs got them.
*/
async function reinjectContentScripts() {
	const runs = [];
	for (const cs of contentScripts(chrome.runtime.getManifest?.())) {
		let tabs = [];
		try {
			tabs = await chrome.tabs.query({ url: cs.matches });
		} catch (e) {
			console.warn("[tube] could not list the open tabs", e);
			continue;
		}
		for (const tab of tabs) {
			if (typeof tab.id !== "number" || tab.discarded) continue;
			runs.push(injectInto(tab.id, cs.files));
		}
	}
	return (await Promise.all(runs)).filter(Boolean).length;
}
/** `chrome.runtime.onInstalled` handler: install and extension update (a reload on the Extensions page counts as one). */
function onInstalledReinject(details) {
	if (details?.reason === "install" || details?.reason === "update") reinjectContentScripts();
}
// extension/src/lib/token-store.ts
/** Records of an older version moved out in this context: their token → the id they got (moving is not a new pairing). */
var moved = /* @__PURE__ */ new Map();
/** The connection store moved an older record's `token` to this store under `cred` (see `credentialId`). */
function noteMoved(token, cred) {
	moved.set(token, cred);
}
/**
* Non-secret id of the pairing's credential in a `STORAGE_KEYS.connection` value: it changes with every new token, so a
* listener can tell a new pairing from a status change. A record from an older version still holds its token there
* (moved out on the next load): the id it gets when moved, once the move happened in this context, else a stand-in
* built from the token (the service worker's own listeners only). `null` = not paired.
*/
function credentialId(value) {
	const c = value;
	if (!c || typeof c !== "object") return null;
	if (typeof c.cred === "string" && c.cred) return c.cred;
	if (typeof c.token !== "string" || !c.token) return null;
	return moved.get(c.token) ?? `legacy:${c.token}`;
}
var DB = "tube-credential";
var STORE = "credential";
var KEY = "pairing";
/**
* A new non-secret id for a token: 16 random bytes in hex. It says nothing about the token; it only changes when the
* token does. Only the service worker writes the connection, one operation at a time (`lib/client`).
*/
function newCredentialId() {
	return [...crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/**
* The longest one operation of the store may take. IndexedDB answers in milliseconds; a request that gets neither a
* success nor an error (a browser whose storage for this extension is in a bad state) would otherwise hold the
* connection store's queue of reads and writes, and every pairing step behind it, forever.
*/
var TOKEN_STORE_DEADLINE_MS = 5e3;
/** `op` ended, or a `TimeoutError` once `TOKEN_STORE_DEADLINE_MS` passed (a late answer is then never acted on). */
function bounded(op) {
	const slot = {
		ended: false,
		db: null
	};
	let timer;
	const deadline = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new DOMException("the token store did not answer", "TimeoutError")), TOKEN_STORE_DEADLINE_MS);
	});
	return Promise.race([op(slot), deadline]).finally(() => {
		clearTimeout(timer);
		slot.ended = true;
		closeQuietly(slot.db);
	});
}
function closeQuietly(db) {
	try {
		db?.close();
	} catch {}
}
function indexedDbTokenStore(idb) {
	const open = (slot) => new Promise((resolve, reject) => {
		const req = (idb ?? indexedDB).open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => {
			if (slot.ended) {
				closeQuietly(req.result);
				reject(new DOMException("the token store answered too late", "TimeoutError"));
				return;
			}
			slot.db = req.result;
			resolve(req.result);
		};
		req.onerror = () => reject(req.error);
	});
	const write = (fn) => bounded(async (slot) => {
		const db = await open(slot);
		await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE, "readwrite");
			fn(tx.objectStore(STORE));
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error ?? new DOMException("the token store write was aborted", "AbortError"));
		});
	});
	return {
		get: () => bounded(async (slot) => {
			const db = await open(slot);
			return new Promise((resolve, reject) => {
				const req = db.transaction(STORE).objectStore(STORE).get(KEY);
				req.onsuccess = () => {
					const v = req.result;
					resolve(v && typeof v.cred === "string" && typeof v.token === "string" && v.token ? {
						cred: v.cred,
						token: v.token
					} : null);
				};
				req.onerror = () => reject(req.error);
			});
		}),
		set: (rec) => write((s) => s.put({
			cred: rec.cred,
			token: rec.token
		}, KEY)),
		clear: () => write((s) => s.delete(KEY))
	};
}
/** Kept in memory only (a client over a connection that is never stored, and browsers without IndexedDB). */
function memoryTokenStore() {
	let rec = null;
	return {
		get: async () => rec,
		set: async (next) => {
			rec = { ...next };
		},
		clear: async () => {
			rec = null;
		}
	};
}
/**
* The store the extension uses: IndexedDB of the extension origin. Without IndexedDB (only the unit tests' jsdom) the
* token is kept in memory for this context's lifetime: never in chrome.storage.
*/
function defaultTokenStore() {
	return typeof indexedDB === "undefined" ? sharedMemory : indexedDbTokenStore();
}
var sharedMemory = memoryTokenStore();
// extension/src/background/welcome.ts
/** The popup page in tab mode (relative to the extension root). */
var WELCOME_PAGE = "popup/index.html?welcome=1";
/** Opens the pairing tab unless a pairing already exists. Never throws; `true` = a tab was opened. */
async function openWelcomeTab() {
	try {
		if (credentialId((await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection]) !== null) return false;
		await chrome.tabs.create({
			url: chrome.runtime.getURL(WELCOME_PAGE),
			active: true
		});
		return true;
	} catch (e) {
		console.warn("[tube] could not open the pairing tab", e);
		return false;
	}
}
/** `chrome.runtime.onInstalled` handler: only a fresh install opens the tab. */
function onInstalledWelcome(details) {
	if (details?.reason === "install") openWelcomeTab();
}
// shared/api-types.ts
/** Every error code, in x-error-codes order. */
var ERROR_CODES = [
	"not_found",
	"conflict",
	"invalid",
	"unauthorized",
	"undo_refused",
	"approval_refused",
	"timeout",
	"busy",
	"llm_unavailable",
	"llm_invalid",
	"youtube_error",
	"http_error",
	"origin_forbidden",
	"origin_required",
	"origin_mismatch",
	"host_forbidden",
	"plugin_disabled",
	"no_active_code",
	"invalid_code",
	"expired",
	"used",
	"locked",
	"invite_refused",
	"ext_endpoint_down",
	"internal"
];
// extension/src/lib/envelope.ts
var ok = (data) => ({
	ok: true,
	data
});
function fail(code, message, extra = {}) {
	const error = {
		code,
		message
	};
	if (extra.reason !== void 0) error.reason = extra.reason;
	if (extra.details !== void 0) error.details = extra.details;
	return {
		ok: false,
		error
	};
}
var CODES = new Set(ERROR_CODES);
/** Does the value have the shape of a contract envelope? (decided by the body, not the HTTP status) */
function isEnvelope(v) {
	if (!v || typeof v !== "object") return false;
	const e = v;
	if (e.ok === true) return "data" in e;
	if (e.ok !== false || !e.error || typeof e.error !== "object") return false;
	const err = e.error;
	return typeof err.code === "string" && CODES.has(err.code) && typeof err.message === "string";
}
/** Short message for any exception (no stack). */
function errorMessage(e) {
	if (e instanceof Error) return e.message || e.name;
	return String(e);
}
// extension/src/lib/i18n.ts
var CATALOGS = {
	en: {
		common: {
			reconnect_open_hermes: "Open Hermes to reconnect",
			unpaired: "Not connected to Hermes yet",
			unauthorized: "Hermes did not accept this browser. Pair again.",
			connected: "Connected to Hermes",
			connected_port: "Connected to Hermes (port {port})",
			timeout: "Hermes took too long to answer",
			error: "Something went wrong talking to Hermes",
			invalid_response: "Unexpected answer from Hermes",
			server_unverified: "The program answering on this port could not prove it is your Hermes, so the extension did not send anything. Open Hermes, or pair again.",
			server_outdated: "Hermes needs a newer version of the HermesTube plugin to pair with this extension.",
			code_mismatch: "The code did not match the one Hermes is showing.",
			plugin_absent: "HermesTube is not installed or is turned off in the Hermes this browser connects to."
		},
		popup: {
			app_name: "HermesTube",
			loading: "Loading…",
			pill_connected: "Connected",
			pill_checking: "Checking…",
			pill_unpaired: "Not connected",
			pill_reconnect_needed: "Hermes closed",
			pill_unauthorized: "Pairing refused",
			pill_error: "Needs attention",
			tagline: "Connect this browser to Hermes to organize your YouTube subscriptions.",
			code_label: "Pairing code",
			code_hint: "6 digits, shown in Hermes. Pasting works.",
			connect: "Connect",
			pairing: "Looking for Hermes…",
			where_code: "Where do I find the code?",
			where_step1: "Open the Hermes desktop app.",
			where_step2: "Open HermesTube in the Hermes sidebar.",
			where_step3: "Click “Pair now”. If you don't see it, open Manage, click “Connect a browser” and then “Connect”. A 6-digit code appears; it is valid for 5 minutes.",
			advanced: "Connect another way",
			another_computer: "Hermes on another computer: type the address and port that Hermes shows, then the code.",
			address_label: "Hermes address",
			address_placeholder: "automatic",
			address_hint: "Leave empty to find Hermes on this computer by itself.",
			address_invalid: "Use the address Hermes shows, like 192.168.1.20:47615, or one on this computer, like 127.0.0.1:47615.",
			err_invalid_code_one: "Wrong code. {count} attempt left.",
			err_invalid_code_other: "Wrong code. {count} attempts left.",
			err_invalid_code: "Wrong code. Check the digits in Hermes.",
			err_expired: "This code has expired (each code lasts 5 minutes). Get a new one in Hermes.",
			err_used: "This code was already used. Get a new one in Hermes.",
			err_locked: "Too many wrong tries, so the code was blocked. Get a new one in Hermes.",
			err_no_active_code: "Hermes is open but has no active code. Open HermesTube and click “Pair now”, or “Connect a browser” in Manage.",
			err_ext_endpoint_down: "Can't find Hermes. Open Hermes and the plugin page, then try again. If Hermes is on another computer, check the address and that Hermes is open to your network.",
			err_invalid: "The code has 6 digits.",
			err_timeout: "Hermes took too long to answer. Try again.",
			err_plugin_disabled: "The plugin is turned off in Hermes. Turn it on and try again.",
			err_refused: "Hermes refused this browser. Get a new code and try again.",
			err_other: "Couldn't connect. Try again.",
			err_server_unverified: "Something at that address answered instead of Hermes, so the code was not used. Open Hermes Desktop on the pairing screen and try again.",
			err_server_outdated: "Update the HermesTube plugin in Hermes, then pair again.",
			this_browser: "This browser",
			paired_on: "Paired {date}",
			seen: "Hermes answered {when}",
			details: "Details",
			details_address: "Address: {address}",
			details_device: "Device: {id}",
			just_now: "just now",
			last_sync: "Last sync",
			sync_never: "Not synced yet.",
			sync_channels_one: "{count} channel",
			sync_channels_other: "{count} channels",
			sync_complete: "full list",
			sync_partial: "partial",
			sync_partial_note: "Partial list: nothing was marked as unsubscribed.",
			sync_last_ok: "Last successful sync: {when}.",
			sync_never_ok: "No successful sync yet.",
			needs_visible: "Needs a visible sync: in the background, YouTube didn't load the whole list. Click “Sync now”.",
			reason_scroll_stalled: "YouTube stopped loading the list before the end.",
			reason_timeout: "Reading the list took too long.",
			reason_logged_out: "It looks like you're not signed in to YouTube.",
			reason_missing_ids: "Some channels could not be identified and were left out.",
			reason_too_many: "More than 5000 channels: only the first ones were sent.",
			reason_stale: "The list was sent late, so it counts as partial.",
			reason_cancelled: "Reading was cancelled.",
			reason_aborted: "Reading was interrupted.",
			reason_empty: "The subscriptions page was empty.",
			reason_server_partial: "Many channels were missing from the list at once, so Hermes did not mark them as unsubscribed. Nothing changed on YouTube.",
			reason_other: "YouTube's page looked different than expected.",
			sync_err_tab_closed: "The YouTube tab was closed before the end.",
			sync_err_tab_timeout: "YouTube took too long to load your subscriptions.",
			sync_err_scrape_failed: "Couldn't read your subscriptions on YouTube.",
			sync_err_nothing_to_send: "No subscriptions found on the page.",
			sync_err_logged_out: "Sign in to YouTube in this browser to sync.",
			sync_err_ext_endpoint_down: "Hermes was closed; the list goes out when it's back.",
			sync_err_timeout: "Hermes took too long to answer; the list will be sent again.",
			sync_err_invalid: "Hermes rejected the list (extension bug).",
			sync_err_cancelled: "Sync cancelled; nothing was sent.",
			sync_err_unauthorized: "Hermes did not accept this browser.",
			sync_err_not_started: "The sync didn't start. Try again.",
			sync_err_other: "The sync failed.",
			sync_now: "Sync now",
			syncing: "Reading your subscriptions on YouTube…",
			syncing_since: "Started {when}.",
			syncing_note: "A YouTube tab stays open meanwhile. Nothing changes in your account.",
			open_hermes: "Open in Hermes",
			disconnect: "Disconnect",
			disconnect_title: "Disconnect this browser?",
			disconnect_body: "Hermes stops getting your subscriptions from here, and what the extension saved in this browser is erased. Nothing changes on YouTube.",
			cancel: "Cancel",
			disconnect_yes: "Disconnect",
			disconnecting: "Disconnecting…",
			problem_closed_title: "Hermes is closed",
			problem_closed_body: "Open Hermes and the plugin page. The extension reconnects by itself.",
			problem_unauthorized_title: "Hermes no longer recognizes this browser",
			problem_unauthorized_body: "The pairing was removed in Hermes. Pair again with a new code.",
			problem_unverified_title: "Hermes couldn't be confirmed",
			problem_logged_out_title: "Sign in to YouTube",
			problem_logged_out_body: "To read your subscriptions, sign in to your YouTube account in this browser. Then sync again.",
			problem_error_title: "Something is off with Hermes",
			problem_error_body: "Hermes answered with an error. Try again in a moment.",
			retry: "Try again",
			checking: "Checking…",
			pair_again: "Pair again",
			open_youtube: "Open YouTube",
			seen_last: "Hermes last answered {when}",
			queue_label: "Subscription changes",
			queue_waiting_one: "{count} approved unsubscribe is waiting",
			queue_waiting_other: "{count} approved unsubscribes are waiting",
			queue_waiting_changes_one: "{count} approved change is waiting",
			queue_waiting_changes_other: "{count} approved changes are waiting",
			queue_waiting_note: "Nothing changes on YouTube until you click Run now. A YouTube tab then opens and stays in view.",
			queue_waiting_more: "and {count} more",
			queue_waiting_resubscribe_item: "Resubscribe: {channel}",
			queue_run_now: "Run now",
			queue_not_now: "Not now",
			queue_starting: "Starting the approved queue…",
			queue_running_unsubscribe: "Unsubscribing {index} of {total} · {channel}",
			queue_running_resubscribe: "Resubscribing {index} of {total} · {channel}",
			queue_running_note: "Only what you approved in Hermes. A YouTube tab stays in view and closes by itself.",
			queue_stop: "Stop",
			queue_stopping: "Stopping after the current channel…",
			queue_stopped: "Queue stopped",
			queue_stopped_one: "Queue stopped · {count} left",
			queue_stopped_other: "Queue stopped · {count} left",
			queue_stopped_note: "Nothing else changes until you resume.",
			queue_stopped_tab: "The queue tab was closed, so the queue stopped. Nothing else changes until you resume.",
			queue_resume: "Resume",
			queue_resuming: "Resuming the queue…",
			queue_resuming_note: "It continues only with what you approved in Hermes.",
			queue_held_logged_out_title: "Queue on hold: you're signed out of YouTube",
			queue_held_logged_out_body: "Sign in to your YouTube account in this browser, then click Try again.",
			queue_held_challenge_title: "Queue on hold: YouTube verification",
			queue_held_challenge_body: "YouTube asked to confirm it's you. Open YouTube, complete the check, then click Try again.",
			queue_held_failures_title: "Queue on hold: two failures in a row",
			queue_held_failures_body: "The queue stopped so it doesn't keep failing. Check the channel on YouTube, then click Try again.",
			queue_held_cap_title: "Paused after {count} channels",
			queue_held_cap_body: "A short break between batches, so YouTube isn't rushed.",
			queue_held_until: "It tries again by itself {when}.",
			queue_held_cap_until: "It continues by itself {when}.",
			queue_retry: "Try again",
			queue_continue_now: "Continue now",
			queue_done_unsubscribe_one: "{count} unsubscribed",
			queue_done_unsubscribe_other: "{count} unsubscribed",
			queue_done_resubscribe_one: "{count} resubscribed",
			queue_done_resubscribe_other: "{count} resubscribed",
			queue_failed_one: "{count} failed",
			queue_failed_other: "{count} failed",
			queue_finished: "Finished {when}.",
			queue_err: "The extension didn't respond. Try again.",
			queue_reason_button_not_found: "The subscribe button didn't show up on the channel page.",
			queue_reason_confirm_not_found: "YouTube's confirmation didn't show up.",
			queue_reason_state_unchanged: "The button didn't change after the click; the next sync will check.",
			queue_reason_wrong_channel: "The page that opened wasn't this channel; nothing was clicked.",
			queue_reason_logged_out: "Signed out of YouTube.",
			queue_reason_challenge: "YouTube asked for a verification.",
			queue_reason_timeout: "YouTube took too long to respond.",
			queue_reason_stopped: "Stopped by you before the click.",
			queue_reason_interrupted: "The extension was interrupted midway; nothing is retried on its own.",
			queue_reason_tab_closed: "The tab was closed before the end.",
			queue_reason_invalid_item: "Invalid item; nothing was done.",
			queue_reason_page_error: "The YouTube page looked different than expected.",
			queue_reason_other: "Something unexpected happened on the page.",
			bar_title: "On YouTube",
			bar_position: "Where the bar goes",
			bar_left: "In YouTube's menu",
			bar_right: "Dock on the right",
			bar_off: "Hidden",
			bar_only_favorites: "Only favorites",
			bar_only_favorites_hint: "Shows only your favorite folders and the Favorites tab.",
			bar_error: "Couldn't save.",
			bar_shortcut: "Shortcut to open and close the bar: {keys}",
			bar_shortcut_none: "No shortcut set for the bar.",
			bar_shortcut_change: "Change shortcut",
			bar_error_unreachable: "Couldn't save: Hermes isn't answering. Check that it's open.",
			bar_error_plugin_absent: "Couldn't save: HermesTube isn't installed or is off in Hermes.",
			bar_error_unpaired: "Couldn't save: this browser isn't connected to Hermes.",
			invite_connecting: "Connecting to Hermes…",
			invite_failed: "The automatic connection didn't work. Connect with the code shown in Hermes.",
			invite_unreachable: "Hermes isn't answering yet. Open it and try again, or connect with the code.",
			invite_retry: "Try again",
			update_available: "Version {version} is ready.",
			update_button: "Update",
			update_title: "Update the extension",
			update_intro: "The new version is written into this extension's folder. Chrome asks for permission to save changes there on every update.",
			update_pick: "Choose the folder in Downloads",
			update_pick_hint: "A window opens in Downloads. Click the HermesTube Extension folder once (the one you dragged into Chrome), then click Select. When Chrome asks to save changes, click Save changes. Your connection and settings stay.",
			update_pick_here: "Choose the folder",
			update_pick_hint_here: "A window opens. Go to the HermesTube Extension folder at {path}, click it once, then click Select. When Chrome asks to save changes, click Save changes. Your connection and settings stay.",
			update_drop: "Or drag the HermesTube Extension folder onto this page.",
			update_dropped: "That's the right folder. Click Update now, then Save changes.",
			update_not_a_folder: "That's a file. Drag the HermesTube Extension folder (the one that appears when you open the .zip), not the .zip.",
			update_go: "Update now",
			update_checking: "Downloading and checking…",
			update_writing: "Updating…",
			update_done: "Updated. Restarting the extension…",
			update_wrong_folder: "That isn't this extension's folder. Choose the HermesTube Extension folder you dragged into Chrome. Nothing was changed.",
			update_denied: "Chrome didn't get permission to save changes. Nothing was changed. Try again and click Save changes.",
			update_bad_package: "The download didn't match what Hermes sent. Nothing was changed. Try again.",
			update_not_newer: "This extension is already up to date.",
			update_download_failed: "Couldn't get the new version from Hermes. Nothing was changed. Check that Hermes is open and try again.",
			update_write_failed: "The update stopped halfway. In Hermes, click Update the extension, then click Reload in chrome://extensions.",
			update_permissions_grow: "This version asks for more access than the extension has now, so it was not installed. Nothing was changed. To accept it, click Set up the extension in Hermes and load its folder in Chrome, which shows what it asks for.",
			update_unsupported: "This browser can't update the folder. In Hermes, click Update the extension, then click Reload in chrome://extensions.",
			update_retry: "Try again"
		},
		sync: {
			running: "Syncing subscriptions…",
			done_complete: "Subscriptions synced ({count} channels)",
			done_partial: "Partly synced ({count} channels); nothing was marked as unsubscribed",
			error_invalid: "Hermes rejected the list (extension bug); it will not be resent",
			error_unauthorized: "Hermes did not accept this browser. Pair again.",
			error_ext_endpoint_down: "Open Hermes to sync; the list will be sent when it is back",
			error_timeout: "Hermes took too long; the list will be sent again",
			error_tab_closed: "The subscriptions tab was closed before the end",
			error_tab_timeout: "YouTube took too long to load your subscriptions",
			error_scrape_failed: "Could not read your subscriptions on YouTube",
			error_nothing_to_send: "No subscriptions found. Are you signed in to YouTube?",
			error_logged_out: "Sign in to YouTube in this browser to sync your subscriptions",
			error_other: "Sync failed",
			done_partial_needs_visible: "Partly synced ({count} channels): YouTube did not load the whole list in the background. Use \"Sync now\" to read it all",
			error_cancelled: "Sync cancelled; nothing was sent",
			overlay_title: "Hermes is reading your subscriptions",
			overlay_count: "Channels read: {count}",
			overlay_safe: "Read-only: nothing is changed in your YouTube account.",
			overlay_keep: "Keep this tab in view; it closes by itself when done.",
			overlay_cancel: "Cancel"
		},
		queue: {
			overlay_title_unsubscribe: "Hermes is cancelling subscriptions you approved",
			overlay_title_resubscribe: "Hermes is resubscribing to channels you approved",
			progress_unsubscribe: "Unsubscribing {index} of {total} · {channel}",
			progress_resubscribe: "Resubscribing {index} of {total} · {channel}",
			overlay_note: "Only items you approved in Hermes. Keep this tab in view; it closes by itself.",
			overlay_stop: "Stop",
			overlay_stopped: "Stopping. Nothing else will be changed.",
			overlay_result_done: "Done · {channel}",
			overlay_result_failed: "Skipped · {channel} ({reason})",
			status_starting: "Starting the approved queue…",
			status_idle: "Queue: {done} done, {failed} failed",
			status_stopped: "Queue stopped by you. Resume it in the extension popup.",
			status_paused_logged_out: "Sign in to YouTube in this browser to continue the queue",
			status_paused_challenge: "YouTube asked for a verification; the queue is paused for a few hours",
			status_paused_failures: "Paused after 2 failures in a row; it will try again later",
			status_paused_cap: "Paused after {count} items; it continues in a few minutes",
			reason_none: "",
			reason_not_subscribed: "already not subscribed",
			reason_already_subscribed: "already subscribed",
			reason_button_not_found: "subscribe button not found",
			reason_confirm_not_found: "confirmation did not appear",
			reason_state_unchanged: "the button did not change",
			reason_wrong_channel: "the page is not this channel",
			reason_logged_out: "signed out of YouTube",
			reason_challenge: "YouTube asked for a verification",
			reason_timeout: "took too long",
			reason_stopped: "stopped",
			reason_interrupted: "interrupted",
			reason_tab_closed: "tab closed",
			reason_invalid_item: "invalid item",
			reason_page_error: "unexpected page"
		},
		sidebar: {
			title: "HermesTube",
			tab_all_new: "All new",
			tab_favorites: "Favorites",
			tree_label: "HermesTube tabs and folders",
			refreshing: "Checking for new videos…",
			new_count_one: "{count} new",
			new_count_other: "{count} new",
			none_new: "Nothing new",
			empty_hint: "Organize your channels into folders in Hermes",
			disconnected: "Open Hermes to reconnect",
			unauthorized: "Hermes no longer accepts this browser. Pair again from the extension icon.",
			conn_error: "Hermes is not answering right now",
			expand: "Expand",
			collapse: "Collapse",
			back: "Back",
			close: "Close",
			mark_read: "Mark as read",
			marked_read: "Marked as read",
			undo: "Undo",
			mark_failed: "Couldn't mark as read. Try again in a moment.",
			load_more: "Load more",
			more_error: "Couldn't load more",
			feed_empty: "Nothing new here",
			feed_empty_hint: "New videos from these channels will show up here.",
			feed_error: "Couldn't load the videos",
			feed_error_hint: "Check that Hermes is open.",
			retry: "Try again",
			settings: "Bar settings",
			settings_title: "Where the bar goes",
			pos_left: "In YouTube's menu",
			pos_right: "Dock on the right",
			pos_off: "Hidden",
			only_favorites: "Only favorites",
			off_note: "Hidden turns the bar off. You can turn it back on from the extension icon or in Hermes.",
			saving: "Saving…",
			save_failed: "Couldn't save.",
			fav_empty: "No favorite folders yet",
			fav_empty_hint: "Star a folder with Edit in this bar, or in Hermes, and it shows up here.",
			show_all: "Show everything",
			open_bar: "Open HermesTube",
			close_bar: "Close HermesTube",
			card_label: "This channel",
			card_unknown: "Not in HermesTube yet",
			rel_subscribed: "Subscribed",
			rel_followed: "Followed in HermesTube",
			follow: "Follow in HermesTube",
			following: "Following…",
			follow_hint: "This does not subscribe you on YouTube.",
			star_label: "Favorite: {name}",
			folder_label: "Folder",
			no_folder: "No folder",
			new_folder: "New folder…",
			new_folder_name: "New folder name",
			create: "Create",
			cancel: "Cancel",
			watch_later: "Watch later",
			add_playlist: "Add to playlist",
			playlists_label: "Your playlists",
			playlists_loading: "Loading playlists…",
			playlists_empty: "No playlists yet. Create one in Hermes.",
			playlists_error: "Couldn't load the playlists. Check that Hermes is open.",
			card_offline: "Open Hermes to use these actions.",
			card_unauthorized: "Pair this browser again from the extension icon to use these actions.",
			card_error: "Hermes couldn't look up this channel.",
			edit: "Edit",
			edit_title: "Edit folders and channels",
			edit_hint: "Drag a folder to reorder it, or a channel to move it. Alt and the arrow keys move a folder too.",
			edit_loading: "Loading your folders…",
			edit_error: "Couldn't load your folders. Check that Hermes is open.",
			move_up: "Move {name} up",
			move_down: "Move {name} down",
			move_to: "Move to…",
			move_to_label: "Move {name} to a folder",
			channels_one: "{count} channel",
			channels_other: "{count} channels",
			n_followed: "Following {name} in HermesTube.",
			n_starred: "{name} is now a favorite.",
			n_unstarred: "{name} is no longer a favorite.",
			n_moved: "Moved {name} to {folder}.",
			n_unfiled: "Moved {name} out of its folder.",
			n_created: "Created {folder} with {name} in it.",
			n_reordered: "Folders reordered.",
			n_later: "Saved to Watch later.",
			n_later_already: "Already in Watch later.",
			n_playlist: "Added to {name}.",
			n_playlist_already: "Already in {name}.",
			n_undone: "Change undone.",
			err_offline: "Nothing changed because Hermes is closed or not answering.",
			err_unauthorized: "Nothing changed because Hermes no longer accepts this browser.",
			err_not_found: "Nothing changed because this item is no longer in Hermes.",
			err_busy: "Nothing changed because Hermes is busy. Try again in a moment.",
			err_refused: "Nothing changed because Hermes refused the change.",
			err_video_unknown: "This video is not in HermesTube yet, so it can't go in a playlist.",
			undo_refused: "This change can only be undone in Hermes.",
			undo_not_undoable: "This was changed again since. Undo it in Hermes.",
			undo_other_actor: "This change was made in another browser. Undo it in Hermes.",
			pos_enter_hint: "With the keyboard, pick a place with the arrow keys and press Enter.",
			playlist_member: "{name}, already has this video",
			save_failed_unreachable: "Couldn't save: Hermes isn't answering. Check that it's open.",
			save_failed_plugin_absent: "Couldn't save: HermesTube isn't installed or is off in Hermes.",
			save_failed_unpaired: "Couldn't save: this browser isn't connected to Hermes. Open the extension to connect.",
			update_available: "A new version of the extension is ready ({version}).",
			update_button: "Update"
		}
	},
	"pt-BR": {
		common: {
			reconnect_open_hermes: "Abra o Hermes para reconectar",
			unpaired: "Ainda não conectado ao Hermes",
			unauthorized: "O Hermes não aceitou este navegador. Pareie de novo.",
			connected: "Conectado ao Hermes",
			connected_port: "Conectado ao Hermes (porta {port})",
			timeout: "O Hermes demorou demais para responder",
			error: "Algo deu errado na conversa com o Hermes",
			invalid_response: "Resposta inesperada do Hermes",
			server_unverified: "O programa que respondeu nesta porta não provou que é o seu Hermes, então a extensão não enviou nada. Abra o Hermes ou pareie de novo.",
			server_outdated: "O Hermes precisa de uma versão mais nova do plugin HermesTube para parear com esta extensão.",
			code_mismatch: "O código não bateu com o que o Hermes está mostrando.",
			plugin_absent: "O HermesTube não está instalado ou está desligado no Hermes ao qual este navegador se conecta."
		},
		popup: {
			app_name: "HermesTube",
			loading: "Carregando…",
			pill_connected: "Conectado",
			pill_checking: "Verificando…",
			pill_unpaired: "Não conectado",
			pill_reconnect_needed: "Hermes fechado",
			pill_unauthorized: "Pareamento recusado",
			pill_error: "Com problema",
			tagline: "Conecte este navegador ao Hermes para organizar suas inscrições do YouTube.",
			code_label: "Código de pareamento",
			code_hint: "6 dígitos, mostrados no Hermes. Dá para colar.",
			connect: "Conectar",
			pairing: "Procurando o Hermes…",
			where_code: "Onde acho o código?",
			where_step1: "Abra o Hermes Desktop.",
			where_step2: "Abra o HermesTube na barra lateral do Hermes.",
			where_step3: "Clique em “Parear agora”. Se não aparecer, abra Gerenciar, clique em “Conectar um navegador” e depois em “Conectar”. Aparece um código de 6 dígitos, que vale por 5 minutos.",
			advanced: "Conectar de outro jeito",
			another_computer: "Hermes em outro computador: digite o endereço e a porta que o Hermes mostra e depois o código.",
			address_label: "Endereço do Hermes",
			address_placeholder: "automático",
			address_hint: "Deixe vazio para a extensão achar o Hermes sozinha neste computador.",
			address_invalid: "Use o endereço que o Hermes mostra, como 192.168.1.20:47615, ou um deste computador, como 127.0.0.1:47615.",
			err_invalid_code_one: "Código errado. Resta {count} tentativa.",
			err_invalid_code_other: "Código errado. Restam {count} tentativas.",
			err_invalid_code: "Código errado. Confira os dígitos no Hermes.",
			err_expired: "Esse código expirou (cada código vale 5 minutos). Gere um novo no Hermes.",
			err_used: "Esse código já foi usado. Gere um novo no Hermes.",
			err_locked: "Muitas tentativas erradas: o código foi bloqueado. Gere um novo no Hermes.",
			err_no_active_code: "O Hermes está aberto, mas sem código ativo. Abra o HermesTube e clique em “Parear agora”, ou em “Conectar um navegador” em Gerenciar.",
			err_ext_endpoint_down: "Não achei o Hermes. Abra o Hermes e a página do plugin, e tente de novo. Se o Hermes estiver em outro computador, confira o endereço e se o Hermes está aberto para a sua rede.",
			err_invalid: "O código tem 6 dígitos.",
			err_timeout: "O Hermes demorou para responder. Tente de novo.",
			err_plugin_disabled: "O plugin está desligado no Hermes. Ligue-o e tente de novo.",
			err_refused: "O Hermes recusou este navegador. Gere um código novo e tente de novo.",
			err_other: "Não deu para conectar. Tente de novo.",
			err_server_unverified: "Outro programa nesse endereço respondeu no lugar do Hermes, então o código não foi usado. Abra o Hermes Desktop na tela de pareamento e tente de novo.",
			err_server_outdated: "Atualize o plugin HermesTube no Hermes e pareie de novo.",
			this_browser: "Este navegador",
			paired_on: "Pareado em {date}",
			seen: "Hermes respondeu {when}",
			details: "Detalhes",
			details_address: "Endereço: {address}",
			details_device: "Aparelho: {id}",
			just_now: "agora mesmo",
			last_sync: "Última sincronização",
			sync_never: "Ainda não sincronizado.",
			sync_channels_one: "{count} canal",
			sync_channels_other: "{count} canais",
			sync_complete: "lista completa",
			sync_partial: "parcial",
			sync_partial_note: "Lista parcial: nenhuma inscrição foi marcada como cancelada.",
			sync_last_ok: "Última vez que deu certo: {when}.",
			sync_never_ok: "Ainda não deu certo nenhuma vez.",
			needs_visible: "Precisa de uma sincronização visível: em segundo plano o YouTube não carregou a lista inteira. Clique em “Sincronizar agora”.",
			reason_scroll_stalled: "O YouTube parou de carregar a lista antes do fim.",
			reason_timeout: "Ler a lista demorou demais.",
			reason_logged_out: "Parece que você não está logado no YouTube.",
			reason_missing_ids: "Alguns canais não foram identificados e ficaram de fora.",
			reason_too_many: "Mais de 5000 canais: só os primeiros foram enviados.",
			reason_stale: "A lista foi enviada com atraso, então vale como parcial.",
			reason_cancelled: "A leitura foi cancelada.",
			reason_aborted: "A leitura foi interrompida.",
			reason_empty: "A página de inscrições veio vazia.",
			reason_server_partial: "Muitos canais sumiram da lista de uma vez, então o Hermes não os marcou como cancelados. Nada mudou no YouTube.",
			reason_other: "A página do YouTube veio diferente do esperado.",
			sync_err_tab_closed: "A aba do YouTube foi fechada antes do fim.",
			sync_err_tab_timeout: "O YouTube demorou demais para carregar suas inscrições.",
			sync_err_scrape_failed: "Não deu para ler suas inscrições no YouTube.",
			sync_err_nothing_to_send: "Nenhuma inscrição encontrada na página.",
			sync_err_logged_out: "Entre no YouTube neste navegador para sincronizar.",
			sync_err_ext_endpoint_down: "O Hermes estava fechado; a lista vai quando ele voltar.",
			sync_err_timeout: "O Hermes demorou para responder; a lista será reenviada.",
			sync_err_invalid: "O Hermes recusou a lista (erro da extensão).",
			sync_err_cancelled: "Sincronização cancelada; nada foi enviado.",
			sync_err_unauthorized: "O Hermes não aceitou este navegador.",
			sync_err_not_started: "A sincronização não começou. Tente de novo.",
			sync_err_other: "A sincronização falhou.",
			sync_now: "Sincronizar agora",
			syncing: "Lendo suas inscrições no YouTube…",
			syncing_since: "Começou {when}.",
			syncing_note: "Uma aba do YouTube fica aberta enquanto isso. Nada muda na sua conta.",
			open_hermes: "Abrir no Hermes",
			disconnect: "Desconectar",
			disconnect_title: "Desconectar este navegador?",
			disconnect_body: "O Hermes para de receber suas inscrições daqui, e o que a extensão guardou neste navegador é apagado. Nada muda no YouTube.",
			cancel: "Cancelar",
			disconnect_yes: "Desconectar",
			disconnecting: "Desconectando…",
			problem_closed_title: "O Hermes está fechado",
			problem_closed_body: "Abra o Hermes e a página do plugin. A extensão reconecta sozinha.",
			problem_unauthorized_title: "O Hermes não reconhece mais este navegador",
			problem_unauthorized_body: "O pareamento foi desfeito no Hermes. Pareie de novo com um código novo.",
			problem_unverified_title: "Não deu para confirmar que é o seu Hermes",
			problem_logged_out_title: "Entre no YouTube",
			problem_logged_out_body: "Para ler suas inscrições, entre na sua conta do YouTube neste navegador. Depois, sincronize de novo.",
			problem_error_title: "Algo não vai bem com o Hermes",
			problem_error_body: "O Hermes respondeu com um erro. Tente de novo daqui a pouco.",
			retry: "Tentar de novo",
			checking: "Verificando…",
			pair_again: "Parear de novo",
			open_youtube: "Abrir o YouTube",
			seen_last: "Última resposta do Hermes {when}",
			queue_label: "Mudanças nas inscrições",
			queue_waiting_one: "{count} cancelamento aprovado está esperando",
			queue_waiting_other: "{count} cancelamentos aprovados estão esperando",
			queue_waiting_changes_one: "{count} alteração aprovada está esperando",
			queue_waiting_changes_other: "{count} alterações aprovadas estão esperando",
			queue_waiting_note: "Nada muda no YouTube até você clicar em Executar agora. Aí uma aba do YouTube abre e fica à vista.",
			queue_waiting_more: "e mais {count}",
			queue_waiting_resubscribe_item: "Reinscrever: {channel}",
			queue_run_now: "Executar agora",
			queue_not_now: "Agora não",
			queue_starting: "Começando a fila aprovada…",
			queue_running_unsubscribe: "Cancelando a inscrição {index} de {total} · {channel}",
			queue_running_resubscribe: "Reinscrevendo {index} de {total} · {channel}",
			queue_running_note: "Só o que você aprovou no Hermes. Uma aba do YouTube fica à vista e fecha sozinha.",
			queue_stop: "Parar",
			queue_stopping: "Parando depois do canal atual…",
			queue_stopped: "Fila parada",
			queue_stopped_one: "Fila parada · {count} restante",
			queue_stopped_other: "Fila parada · {count} restantes",
			queue_stopped_note: "Nada mais é alterado até você retomar.",
			queue_stopped_tab: "A aba da fila foi fechada, então a fila parou. Nada mais é alterado até você retomar.",
			queue_resume: "Retomar",
			queue_resuming: "Retomando a fila…",
			queue_resuming_note: "Continua só com o que você aprovou no Hermes.",
			queue_held_logged_out_title: "Fila em espera: você saiu da conta do YouTube",
			queue_held_logged_out_body: "Entre na sua conta do YouTube neste navegador e clique em Tentar de novo.",
			queue_held_challenge_title: "Fila em espera: verificação do YouTube",
			queue_held_challenge_body: "O YouTube pediu para confirmar que é você. Abra o YouTube, resolva a verificação e clique em Tentar de novo.",
			queue_held_failures_title: "Fila em espera: duas falhas seguidas",
			queue_held_failures_body: "A fila parou para não insistir no erro. Confira o canal no YouTube e clique em Tentar de novo.",
			queue_held_cap_title: "Pausa depois de {count} canais",
			queue_held_cap_body: "Um intervalo curto entre lotes, para não apressar o YouTube.",
			queue_held_until: "Tenta sozinha {when}.",
			queue_held_cap_until: "Continua sozinha {when}.",
			queue_retry: "Tentar de novo",
			queue_continue_now: "Continuar agora",
			queue_done_unsubscribe_one: "{count} cancelada",
			queue_done_unsubscribe_other: "{count} canceladas",
			queue_done_resubscribe_one: "{count} reinscrição",
			queue_done_resubscribe_other: "{count} reinscrições",
			queue_failed_one: "{count} falhou",
			queue_failed_other: "{count} falharam",
			queue_finished: "Terminou {when}.",
			queue_err: "A extensão não respondeu. Tente de novo.",
			queue_reason_button_not_found: "O botão de inscrição não apareceu na página do canal.",
			queue_reason_confirm_not_found: "A confirmação do YouTube não apareceu.",
			queue_reason_state_unchanged: "O botão não mudou depois do clique; a próxima sincronização confere.",
			queue_reason_wrong_channel: "A página aberta não era deste canal; nada foi clicado.",
			queue_reason_logged_out: "Fora da conta do YouTube.",
			queue_reason_challenge: "O YouTube pediu uma verificação.",
			queue_reason_timeout: "O YouTube demorou demais para responder.",
			queue_reason_stopped: "Parado por você antes do clique.",
			queue_reason_interrupted: "A extensão foi interrompida no meio; nada é repetido sozinho.",
			queue_reason_tab_closed: "A aba foi fechada antes do fim.",
			queue_reason_invalid_item: "Item inválido; nada foi feito.",
			queue_reason_page_error: "A página do YouTube estava diferente do esperado.",
			queue_reason_other: "Algo inesperado aconteceu na página.",
			bar_title: "No YouTube",
			bar_position: "Onde fica a barra",
			bar_left: "No menu do YouTube",
			bar_right: "Painel à direita",
			bar_off: "Escondida",
			bar_only_favorites: "Só favoritos",
			bar_only_favorites_hint: "Mostra só as suas pastas favoritas e a aba Favoritos.",
			bar_error: "Não deu para salvar.",
			bar_shortcut: "Atalho para abrir e fechar a barra: {keys}",
			bar_shortcut_none: "Nenhum atalho definido para a barra.",
			bar_shortcut_change: "Trocar atalho",
			bar_error_unreachable: "Não deu para salvar: o Hermes não responde. Confira se ele está aberto.",
			bar_error_plugin_absent: "Não deu para salvar: o HermesTube não está instalado ou está desligado no Hermes.",
			bar_error_unpaired: "Não deu para salvar: este navegador não está conectado ao Hermes.",
			invite_connecting: "Conectando ao Hermes…",
			invite_failed: "A conexão automática não funcionou. Conecte com o código que o Hermes mostra.",
			invite_unreachable: "O Hermes ainda não responde. Abra-o e tente de novo, ou conecte com o código.",
			invite_retry: "Tentar de novo",
			update_available: "A versão {version} está pronta.",
			update_button: "Atualizar",
			update_title: "Atualizar a extensão",
			update_intro: "A versão nova é gravada na pasta desta extensão. O Chrome pede permissão para salvar alterações nela a cada atualização.",
			update_pick: "Escolher a pasta em Downloads",
			update_pick_hint: "Abre uma janela em Downloads. Clique uma vez na pasta HermesTube Extension (a que você arrastou para o Chrome) e depois em Selecionar. Quando o Chrome pedir para salvar alterações, clique em Salvar alterações. A conexão e as preferências continuam.",
			update_pick_here: "Escolher a pasta",
			update_pick_hint_here: "Abre uma janela. Vá até a pasta HermesTube Extension em {path}, clique uma vez nela e depois em Selecionar. Quando o Chrome pedir para salvar alterações, clique em Salvar alterações. A conexão e as preferências continuam.",
			update_drop: "Ou arraste a pasta HermesTube Extension para esta página.",
			update_dropped: "É essa a pasta. Clique em Atualizar agora e depois em Salvar alterações.",
			update_not_a_folder: "Isso é um arquivo. Arraste a pasta HermesTube Extension (a que aparece ao abrir o .zip), não o .zip.",
			update_go: "Atualizar agora",
			update_checking: "Baixando e conferindo…",
			update_writing: "Atualizando…",
			update_done: "Atualizada. Reiniciando a extensão…",
			update_wrong_folder: "Essa não é a pasta desta extensão. Escolha a pasta HermesTube Extension que você arrastou para o Chrome. Nada foi alterado.",
			update_denied: "O Chrome não recebeu permissão para salvar alterações. Nada foi alterado. Tente de novo e clique em Salvar alterações.",
			update_bad_package: "O download não bateu com o que o Hermes mandou. Nada foi alterado. Tente de novo.",
			update_not_newer: "Esta extensão já está atualizada.",
			update_download_failed: "Não deu para pegar a versão nova no Hermes. Nada foi alterado. Confira se o Hermes está aberto e tente de novo.",
			update_write_failed: "A atualização parou no meio. No Hermes, clique em Atualizar a extensão e depois em Recarregar em chrome://extensions.",
			update_permissions_grow: "Esta versão pede mais acesso do que a extensão tem hoje, por isso não foi instalada. Nada foi alterado. Para aceitar, clique em Configurar a extensão no Hermes e carregue a pasta dela no Chrome, que mostra o que ela pede.",
			update_unsupported: "Este navegador não consegue atualizar a pasta. No Hermes, clique em Atualizar a extensão e depois em Recarregar em chrome://extensions.",
			update_retry: "Tentar de novo"
		},
		sync: {
			running: "Sincronizando inscrições…",
			done_complete: "Inscrições sincronizadas ({count} canais)",
			done_partial: "Sincronização parcial ({count} canais); nenhuma inscrição foi marcada como cancelada",
			error_invalid: "O Hermes recusou a lista (bug da extensão); ela não será reenviada",
			error_unauthorized: "O Hermes não aceitou este navegador. Pareie de novo.",
			error_ext_endpoint_down: "Abra o Hermes para sincronizar; a lista vai quando ele voltar",
			error_timeout: "O Hermes demorou demais; a lista será reenviada",
			error_tab_closed: "A aba de inscrições foi fechada antes do fim",
			error_tab_timeout: "O YouTube demorou demais para carregar suas inscrições",
			error_scrape_failed: "Não deu para ler suas inscrições no YouTube",
			error_nothing_to_send: "Nenhuma inscrição encontrada. Você está logado no YouTube?",
			error_logged_out: "Entre no YouTube neste navegador para sincronizar suas inscrições",
			error_other: "A sincronização falhou",
			done_partial_needs_visible: "Sincronização parcial ({count} canais): em segundo plano o YouTube não carregou a lista inteira. Use \"Sincronizar agora\" para ler tudo",
			error_cancelled: "Sincronização cancelada; nada foi enviado",
			overlay_title: "Hermes está lendo suas inscrições",
			overlay_count: "Canais lidos: {count}",
			overlay_safe: "Só leitura: nada é alterado na sua conta do YouTube.",
			overlay_keep: "Deixe esta aba à vista; ela fecha sozinha ao terminar.",
			overlay_cancel: "Cancelar"
		},
		queue: {
			overlay_title_unsubscribe: "Hermes está cancelando inscrições que você aprovou",
			overlay_title_resubscribe: "Hermes está reinscrevendo em canais que você aprovou",
			progress_unsubscribe: "Cancelando a inscrição {index} de {total} · {channel}",
			progress_resubscribe: "Reinscrevendo {index} de {total} · {channel}",
			overlay_note: "Só itens que você aprovou no Hermes. Deixe esta aba à vista; ela fecha sozinha.",
			overlay_stop: "Parar",
			overlay_stopped: "Parando. Nada mais será alterado.",
			overlay_result_done: "Feito · {channel}",
			overlay_result_failed: "Pulado · {channel} ({reason})",
			status_starting: "Começando a fila aprovada…",
			status_idle: "Fila: {done} feitos, {failed} com falha",
			status_stopped: "Fila parada por você. Retome pelo popup da extensão.",
			status_paused_logged_out: "Entre no YouTube neste navegador para continuar a fila",
			status_paused_challenge: "O YouTube pediu uma verificação; a fila fica pausada por algumas horas",
			status_paused_failures: "Pausada depois de 2 falhas seguidas; tenta de novo mais tarde",
			status_paused_cap: "Pausada depois de {count} itens; continua em alguns minutos",
			reason_none: "",
			reason_not_subscribed: "já não estava inscrito",
			reason_already_subscribed: "já estava inscrito",
			reason_button_not_found: "botão de inscrição não encontrado",
			reason_confirm_not_found: "a confirmação não apareceu",
			reason_state_unchanged: "o botão não mudou",
			reason_wrong_channel: "a página não é deste canal",
			reason_logged_out: "fora da conta do YouTube",
			reason_challenge: "o YouTube pediu uma verificação",
			reason_timeout: "demorou demais",
			reason_stopped: "parado",
			reason_interrupted: "interrompido",
			reason_tab_closed: "aba fechada",
			reason_invalid_item: "item inválido",
			reason_page_error: "página inesperada"
		},
		sidebar: {
			title: "HermesTube",
			tab_all_new: "Tudo novo",
			tab_favorites: "Favoritos",
			tree_label: "Abas e pastas do HermesTube",
			refreshing: "Procurando vídeos novos…",
			new_count_one: "{count} novo",
			new_count_other: "{count} novos",
			none_new: "Nada novo",
			empty_hint: "Organize seus canais em pastas no Hermes",
			disconnected: "Abra o Hermes para reconectar",
			unauthorized: "O Hermes não aceita mais este navegador. Pareie de novo pelo ícone da extensão.",
			conn_error: "O Hermes não está respondendo agora",
			expand: "Abrir",
			collapse: "Fechar",
			back: "Voltar",
			close: "Fechar",
			mark_read: "Marcar como lido",
			marked_read: "Marcado como lido",
			undo: "Desfazer",
			mark_failed: "Não deu para marcar como lido. Tente de novo daqui a pouco.",
			load_more: "Carregar mais",
			more_error: "Não deu para carregar mais",
			feed_empty: "Nada novo aqui",
			feed_empty_hint: "Os vídeos novos destes canais aparecem aqui.",
			feed_error: "Não deu para carregar os vídeos",
			feed_error_hint: "Confira se o Hermes está aberto.",
			retry: "Tentar de novo",
			settings: "Ajustes da barra",
			settings_title: "Onde fica a barra",
			pos_left: "No menu do YouTube",
			pos_right: "Painel à direita",
			pos_off: "Escondida",
			only_favorites: "Só favoritos",
			off_note: "Escondida desliga a barra. Dá para ligar de novo pelo ícone da extensão ou no Hermes.",
			saving: "Salvando…",
			save_failed: "Não deu para salvar.",
			fav_empty: "Nenhuma pasta favorita ainda",
			fav_empty_hint: "Marque uma pasta com estrela em Editar, nesta barra, ou no Hermes, e ela aparece aqui.",
			show_all: "Mostrar tudo",
			open_bar: "Abrir o HermesTube",
			close_bar: "Fechar o HermesTube",
			card_label: "Este canal",
			card_unknown: "Ainda não está no HermesTube",
			rel_subscribed: "Inscrito",
			rel_followed: "Seguido no HermesTube",
			follow: "Seguir no HermesTube",
			following: "Seguindo…",
			follow_hint: "Isso não faz inscrição no YouTube.",
			star_label: "Favorito: {name}",
			folder_label: "Pasta",
			no_folder: "Sem pasta",
			new_folder: "Nova pasta…",
			new_folder_name: "Nome da nova pasta",
			create: "Criar",
			cancel: "Cancelar",
			watch_later: "Ver depois",
			add_playlist: "Adicionar à playlist",
			playlists_label: "Suas playlists",
			playlists_loading: "Carregando playlists…",
			playlists_empty: "Nenhuma playlist ainda. Crie uma no Hermes.",
			playlists_error: "Não deu para carregar as playlists. Confira se o Hermes está aberto.",
			card_offline: "Abra o Hermes para usar estas ações.",
			card_unauthorized: "Pareie este navegador de novo pelo ícone da extensão para usar estas ações.",
			card_error: "O Hermes não conseguiu achar este canal.",
			edit: "Editar",
			edit_title: "Editar pastas e canais",
			edit_hint: "Arraste uma pasta para mudar a ordem, ou um canal para mudar de pasta. Alt e as setas também movem uma pasta.",
			edit_loading: "Carregando suas pastas…",
			edit_error: "Não deu para carregar suas pastas. Confira se o Hermes está aberto.",
			move_up: "Subir {name}",
			move_down: "Descer {name}",
			move_to: "Mover para…",
			move_to_label: "Mover {name} para uma pasta",
			channels_one: "{count} canal",
			channels_other: "{count} canais",
			n_followed: "Seguindo {name} no HermesTube.",
			n_starred: "{name} agora é favorito.",
			n_unstarred: "{name} não é mais favorito.",
			n_moved: "{name} foi para {folder}.",
			n_unfiled: "{name} saiu da pasta.",
			n_created: "Pasta {folder} criada com {name} dentro.",
			n_reordered: "Ordem das pastas mudada.",
			n_later: "Salvo em Ver depois.",
			n_later_already: "Já está em Ver depois.",
			n_playlist: "Adicionado a {name}.",
			n_playlist_already: "Já está em {name}.",
			n_undone: "Mudança desfeita.",
			err_offline: "Nada mudou porque o Hermes está fechado ou não responde.",
			err_unauthorized: "Nada mudou porque o Hermes não aceita mais este navegador.",
			err_not_found: "Nada mudou porque este item não está mais no Hermes.",
			err_busy: "Nada mudou porque o Hermes está ocupado. Tente de novo daqui a pouco.",
			err_refused: "Nada mudou porque o Hermes recusou a mudança.",
			err_video_unknown: "Este vídeo ainda não está no HermesTube, então não pode entrar numa playlist.",
			undo_refused: "Esta mudança só pode ser desfeita no Hermes.",
			undo_not_undoable: "Isso mudou de novo depois. Desfaça no Hermes.",
			undo_other_actor: "Esta mudança foi feita em outro navegador. Desfaça no Hermes.",
			pos_enter_hint: "Pelo teclado, escolha o lugar com as setas e aperte Enter.",
			playlist_member: "{name}, já tem este vídeo",
			save_failed_unreachable: "Não deu para salvar: o Hermes não responde. Confira se ele está aberto.",
			save_failed_plugin_absent: "Não deu para salvar: o HermesTube não está instalado ou está desligado no Hermes.",
			save_failed_unpaired: "Não deu para salvar: este navegador não está conectado ao Hermes. Abra a extensão para conectar.",
			update_available: "Há uma versão nova da extensão ({version}).",
			update_button: "Atualizar"
		}
	}
};
function pickLanguage(tag) {
	return tag && /^pt(-|_|$)/i.test(tag) ? "pt-BR" : "en";
}
var browserLanguage = () => typeof navigator === "undefined" ? void 0 : navigator.language;
var current = pickLanguage(browserLanguage());
var languageListeners = /* @__PURE__ */ new Set();
/**
* `ExtState.language` is `auto` when the user has not chosen: then the browser language applies. Surfaces do not call
* this directly: they go through the shared rule in lib/language.ts.
*/
function setLanguage(tag) {
	const next = pickLanguage(!tag || tag === "auto" ? browserLanguage() : tag);
	const changed = next !== current;
	current = next;
	if (changed) for (const cb of [...languageListeners]) try {
		cb(next);
	} catch (e) {
		console.warn("[tube] language listener failed", e);
	}
	return current;
}
/** Text for the key in the current language; falls back to en and then to the key itself. `{name}` is interpolated. */
function t(ns, key, vars) {
	const raw = CATALOGS[current][ns][key] ?? CATALOGS.en[ns][key] ?? key;
	if (!vars) return raw;
	return raw.replace(/\{(\w+)\}/g, (m, name) => name in vars ? String(vars[name]) : m);
}
// extension/src/lib/channel.ts
var INFO_AUTH = "hermestube-auth-v2";
var INFO_C2S = "hermestube-body-c2s-v2";
var INFO_S2C = "hermestube-body-s2c-v2";
var INFO_TOKEN = "hermestube-token-v2";
var IV_LEN = 12;
/** the session the server issues: 64 lowercase hex digits */
var SESSION_RE = /^[0-9a-f]{64}$/;
var MAX_COUNTER = Number.MAX_SAFE_INTEGER;
var DEVICE_HEADER = "X-HTBox-Device";
var SESSION_HEADER = "X-HTBox-Session";
var COUNTER_HEADER = "X-HTBox-Counter";
var TAG_HEADER = "X-HTBox-Auth";
var encoder = new TextEncoder();
/** A plain `ArrayBuffer` view of the bytes, which is what WebCrypto accepts without a cast fight. */
function bufferOf(bytes) {
	return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
function toHex$1(bytes) {
	let out = "";
	for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
	return out;
}
function fromHex(hex) {
	if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error("channel: bad hex");
	const out = new Uint8Array(hex.length / 2);
	for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return out;
}
/** `sha256(token)` in hex: what the server stores, and the material the keys come from. */
async function tokenHash(token) {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
	return toHex$1(new Uint8Array(digest));
}
async function hkdf(material, salt, info) {
	const base = await crypto.subtle.importKey("raw", bufferOf(material), "HKDF", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits({
		name: "HKDF",
		hash: "SHA-256",
		salt: bufferOf(salt),
		info: bufferOf(encoder.encode(info))
	}, base, 256);
	return new Uint8Array(bits);
}
/** The three keys of a session, from the stored `token_hash` (hex) and the session the server issued. */
async function deriveKeysFromHash(hashHex, session) {
	if (!SESSION_RE.test(session)) throw new Error("channel: bad session");
	const salt = fromHex(session);
	const material = fromHex(hashHex);
	return {
		auth: await hkdf(material, salt, INFO_AUTH),
		c2s: await hkdf(material, salt, INFO_C2S),
		s2c: await hkdf(material, salt, INFO_S2C)
	};
}
async function deriveKeys(token, session) {
	return deriveKeysFromHash(await tokenHash(token), session);
}
function checkCounter(counter) {
	if (!Number.isSafeInteger(counter) || counter < 0 || counter > MAX_COUNTER) throw new Error("channel: bad counter");
}
/** `4 zero bytes || counter (64-bit big-endian)`: the IV of both the request body and its reply. */
function counterNonce(counter) {
	checkCounter(counter);
	const head = new Uint8Array(IV_LEN);
	new DataView(head.buffer).setBigUint64(4, BigInt(counter), false);
	return head;
}
/**
* The signed text `S`: `kind \n METHOD \n target \n device \n session \n counter`. `kind` is `v2` for a
* request (tag and body AAD) and `v2-resp` for the reply's AAD. `target` is the raw path with query.
*/
function signedText(kind, method, target, device, session, counter) {
	checkCounter(counter);
	return [
		kind,
		method.toUpperCase(),
		target,
		device,
		session,
		String(counter)
	].join("\n");
}
async function hmac(key, message) {
	const base = await crypto.subtle.importKey("raw", bufferOf(key), {
		name: "HMAC",
		hash: "SHA-256"
	}, false, ["sign"]);
	const tag = await crypto.subtle.sign("HMAC", base, bufferOf(message));
	return toHex$1(new Uint8Array(tag));
}
/** `X-HTBox-Auth`: hex HMAC over `S + "\n" + length of the sealed body (0 without one)`. */
async function authTag(authKey, signed, sealedLength) {
	return hmac(authKey, encoder.encode(`${signed}\n${sealedLength}`));
}
/** `nonce12 || AES-GCM(key, nonce12, plaintext, AAD = aad)`; the counter is the one of the request. */
async function sealWith(key, counter, aad, plaintext) {
	const iv = counterNonce(counter);
	const k = await crypto.subtle.importKey("raw", bufferOf(key), "AES-GCM", false, ["encrypt"]);
	const sealed = new Uint8Array(await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv: bufferOf(iv),
		additionalData: bufferOf(encoder.encode(aad))
	}, k, bufferOf(plaintext)));
	const out = new Uint8Array(iv.length + sealed.length);
	out.set(iv, 0);
	out.set(sealed, iv.length);
	return out;
}
/**
* Opens what `sealWith` sealed, only under `counter`: a reply carrying any other counter than the
* request it answers is refused before decrypting.
*/
async function openWith(key, counter, aad, body) {
	if (body.length < 28) throw new Error("channel: short body");
	const iv = body.slice(0, IV_LEN);
	if (toHex$1(iv) !== toHex$1(counterNonce(counter))) throw new Error("channel: wrong counter");
	const k = await crypto.subtle.importKey("raw", bufferOf(key), "AES-GCM", false, ["decrypt"]);
	return new Uint8Array(await crypto.subtle.decrypt({
		name: "AES-GCM",
		iv: bufferOf(iv),
		additionalData: bufferOf(encoder.encode(aad))
	}, k, bufferOf(body.slice(IV_LEN))));
}
/** The key that wraps the token in the pairing reply: HKDF of the SPAKE2 session key, empty salt. */
function tokenWrapKey(pakeKey) {
	return hkdf(pakeKey, /* @__PURE__ */ new Uint8Array(0), INFO_TOKEN);
}
function fromBase64(text) {
	const bin = atob(text);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
	return out;
}
/**
* The token of pairing round 2: `sealed_token = base64(iv12 || AES-GCM(wrap key, iv12, token, AAD =
* device id))`. Throws when it does not open (another key, another device, tampered bytes).
*/
async function openSealedToken(pakeKey, deviceId, sealedB64) {
	const raw = fromBase64(sealedB64);
	if (raw.length < 28) throw new Error("channel: short token");
	const key = await crypto.subtle.importKey("raw", bufferOf(await tokenWrapKey(pakeKey)), "AES-GCM", false, ["decrypt"]);
	const plain = await crypto.subtle.decrypt({
		name: "AES-GCM",
		iv: bufferOf(raw.slice(0, IV_LEN)),
		additionalData: bufferOf(encoder.encode(deviceId))
	}, key, bufferOf(raw.slice(IV_LEN)));
	return new TextDecoder().decode(plain);
}
var P = BigInt(`0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3BE39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA051015728E5A8AACAA68FFFFFFFFFFFFFFFF`);
var Q = (P - 1n) / 2n;
var G = 2n;
var PAKE_VERSION = "hermestube-pair-v1";
var SERVER_PROOF_VERSION = "hermestube-server-v2";
var enc = new TextEncoder();
function subtle() {
	const s = globalThis.crypto?.subtle;
	if (!s) throw new Error("WebCrypto is not available");
	return s;
}
function modPow(base, exp, mod) {
	let result = 1n;
	let b = base % mod;
	let e = exp;
	while (e > 0n) {
		if (e & 1n) result = result * b % mod;
		e >>= 1n;
		if (e > 0n) b = b * b % mod;
	}
	return result;
}
var toHexBytes = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
var bytesToBigInt = (bytes) => bytes.length ? BigInt(`0x${toHexBytes(bytes)}`) : 0n;
var toHex = (v) => v.toString(16).padStart(512, "0");
async function sha256(data) {
	const buf = new Uint8Array(typeof data === "string" ? enc.encode(data) : data);
	return new Uint8Array(await subtle().digest("SHA-256", buf));
}
async function sha256Hex(data) {
	return toHexBytes(await sha256(data));
}
async function hmacHex(key, message) {
	const k = await subtle().importKey("raw", new Uint8Array(key), {
		name: "HMAC",
		hash: "SHA-256"
	}, false, ["sign"]);
	return toHexBytes(new Uint8Array(await subtle().sign("HMAC", k, enc.encode(message))));
}
/** An element of the order-q subgroup nobody knows the discrete log of: a hash squared mod p. */
async function hashToGroup(label) {
	const parts = [];
	for (let i = 0; i < 9; i++) parts.push(await sha256(`${label}|${i}`));
	const all = new Uint8Array(parts.length * 32);
	parts.forEach((p, i) => all.set(p, i * 32));
	return modPow(bytesToBigInt(all) % P, 2n, P);
}
var constants = null;
function groupConstants() {
	constants ??= (async () => ({
		M: await hashToGroup(`${PAKE_VERSION}|M`),
		N: await hashToGroup(`${PAKE_VERSION}|N`)
	}))();
	return constants;
}
/** Jacobi symbol (a/n), n odd and positive. For the prime p it is the Legendre symbol: 1 = a square mod p. */
function jacobi(a, n) {
	let x = (a % n + n) % n;
	let m = n;
	let t = 1;
	while (x !== 0n) {
		while ((x & 1n) === 0n) {
			x >>= 1n;
			const r = m & 7n;
			if (r === 3n || r === 5n) t = -t;
		}
		[x, m] = [m, x];
		if ((x & 3n) === 3n && (m & 3n) === 3n) t = -t;
		x %= m;
	}
	return m === 1n ? t : 0;
}
/**
* A received element, only if it is in the order-q subgroup (and not 1). p is a safe prime, so the subgroup is
* exactly the squares mod p: the Legendre symbol answers that much faster than `v^q mod p`.
*/
function parseElement(text) {
	if (typeof text !== "string" || text.length !== 512 || !/^[0-9a-f]+$/.test(text)) return null;
	const v = BigInt(`0x${text}`);
	if (!(v > 1n && v < P - 1n) || jacobi(v, P) !== 1) return null;
	return v;
}
async function passwordScalar(code) {
	return bytesToBigInt(await sha256(`${PAKE_VERSION}|${code}`)) % Q;
}
function randomScalar() {
	const bytes = /* @__PURE__ */ new Uint8Array(32);
	globalThis.crypto.getRandomValues(bytes);
	return bytesToBigInt(bytes) % (Q - 1n) + 1n;
}
/** The session key, bound to the `host:port` the extension dialled. */
async function sessionKey(authority, x, y, k) {
	return sha256(`${PAKE_VERSION}|${authority}|${toHex(x)}|${toHex(y)}|${toHex(k)}`);
}
function confirmOf(key, role) {
	return hmacHex(key, `${PAKE_VERSION}|${role}`);
}
/** Constant-time-ish comparison of two hex strings of the same length. */
function sameHex(a, b) {
	if (typeof a !== "string" || a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}
/** Round 1 (extension): `x = g^a · M^w`. `a` may be fixed (tests). */
async function clientStart(code, a = randomScalar()) {
	const { M } = await groupConstants();
	const w = await passwordScalar(code);
	const x = modPow(G, a, P) * modPow(M, w, P) % P;
	return {
		a,
		x,
		xHex: toHex(x)
	};
}
/**
* After round 1 (extension): the session key if `y` is valid **and** the server's confirmation matches;
* `null` otherwise (the server does not know the code, or answered for another port).
*/
async function clientFinish(code, start, yHex, serverConfirm, authority) {
	const y = parseElement(yHex);
	if (y === null) return null;
	const { N } = await groupConstants();
	const k = modPow(y * modPow(N, Q - await passwordScalar(code), P) % P, start.a, P);
	const key = await sessionKey(authority, start.x, y, k);
	return sameHex(serverConfirm, await confirmOf(key, "server")) ? key : null;
}
/**
* `proof` of `GET /health?device=&nonce=`: HMAC keyed by the hex sha256 of the token, bound to the port and to the
* channel session announced in the same answer (`channelNonce`, `""` when none is announced).
*/
async function serverProof(token, nonce, port, channelNonce = "") {
	const tokenHash = await sha256Hex(token);
	return hmacHex(enc.encode(tokenHash), `${SERVER_PROOF_VERSION}|${nonce}|${port}|${channelNonce}`);
}
function newNonce() {
	const bytes = /* @__PURE__ */ new Uint8Array(16);
	globalThis.crypto.getRandomValues(bytes);
	return toHexBytes(bytes);
}
// extension/src/lib/client.ts
/** How long a port's proof is trusted before it is asked again. */
var VERIFY_TTL_MS = 6e4;
/** The connection store's reads and writes, one at a time in this context (an old record is moved only once). */
var storeChain = Promise.resolve();
function serial(fn) {
	const run = storeChain.then(fn, fn);
	storeChain = run.catch(() => void 0);
	return run;
}
/**
* The connection in `chrome.storage.local` (non-secret fields and `cred`) joined with its token from `tokens` (plan
* B23). A record an older version left with its token inside is moved on load: the token goes to `tokens` first, then
* the record is rewritten without it.
*/
function chromeConnectionStore(tokens = defaultTokenStore()) {
	/** `base`: the address field a withdrawn build kept for a Hermes elsewhere; read only to drop it. */
	async function readRecord() {
		const c = (await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection];
		return c && typeof c === "object" && typeof c.port === "number" ? c : null;
	}
	/** the token in `tokens` (same token: same id; a new one: a new id, stored first), then the record without it */
	async function write(conn) {
		const held = await tokens.get().catch(() => null);
		let cred = held && held.token === conn.token ? held.cred : null;
		if (!cred) {
			cred = newCredentialId();
			await tokens.set({
				cred,
				token: conn.token
			});
		}
		const { token: _token, cred: _old, ...rest } = conn;
		const rec = {
			...rest,
			cred
		};
		await chrome.storage.local.set({ [STORAGE_KEYS.connection]: rec });
	}
	return {
		load: () => serial(async () => {
			const rec = await readRecord();
			if (!rec) return null;
			if (!storableHost(rec.host) || rec.base !== void 0 && rec.base !== extBaseUrl(Number(rec.port), hostOf(rec))) {
				await chrome.storage.local.clear();
				await tokens.clear().catch(() => void 0);
				return null;
			}
			if (typeof rec.token === "string" && rec.token) {
				const { cred: _cred, base: _base, ...old } = rec;
				const conn = {
					...old,
					token: rec.token
				};
				const cred = newCredentialId();
				noteMoved(rec.token, cred);
				await tokens.set({
					cred,
					token: rec.token
				});
				if ((await readRecord())?.token !== rec.token) {
					await tokens.clear().catch(() => void 0);
					return null;
				}
				await write(conn);
				return conn;
			}
			if (typeof rec.cred !== "string" || !rec.cred) return null;
			const held = await tokens.get().catch(() => null);
			if (!held || held.cred !== rec.cred) return null;
			const { cred: _cred, base: _base, ...rest } = rec;
			return {
				...rest,
				token: held.token
			};
		}),
		save: (conn) => serial(() => write(conn)),
		clear: () => serial(async () => {
			await chrome.storage.local.remove([STORAGE_KEYS.connection, STORAGE_KEYS.stateCache]);
			await tokens.clear().catch(() => void 0);
		})
	};
}
/**
* A connection kept only in memory: a client over it never reads or writes `chrome.storage` (the request that revokes
* the previous pairing after a new one, `background/pairing`).
*/
function memoryConnectionStore(initial) {
	let conn = initial;
	return {
		async load() {
			return conn;
		},
		async save(next) {
			conn = next;
		},
		async clear() {
			conn = null;
		}
	};
}
/** `http://127.0.0.1:…`, `http://localhost:…`, `http://[::1]:…` */
function isLoopbackBase(base) {
	try {
		const host = new URL(base).hostname;
		return host === "localhost" || host === "[::1]" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
	} catch {
		return false;
	}
}
/** `{"detail": "Plugin not found"}`: what a Hermes answers for a plugin it does not have. */
function pluginNotFound(raw) {
	const detail = raw && typeof raw === "object" ? raw.detail : void 0;
	return typeof detail === "string" && /plugin not found/i.test(detail);
}
/** Errors answered by the transport before the handler: the token was not checked. */
var TRANSPORT_ERRORS = /* @__PURE__ */ new Set([
	"origin_forbidden",
	"origin_required",
	"origin_mismatch",
	"host_forbidden",
	"plugin_disabled",
	"internal"
]);
/** Writes `last_ok_at` to storage at most once a minute (the rest of the status only when it changes). */
var PERSIST_OK_EVERY_MS = 6e4;
var is401 = (a) => a.kind === "response" && (a.envelope ? !a.envelope.ok && a.envelope.error.code === "unauthorized" : a.status === 401);
var ExtClient = class ExtClient {
	fetchImpl;
	store;
	ports;
	host;
	healthTimeoutMs;
	requestTimeoutMs;
	proofRetryMs;
	now;
	lastEmitted = null;
	/** port address → until when its proof is trusted (memory of this service-worker lifetime only) */
	verified = /* @__PURE__ */ new Map();
	/** port address → the proof being asked now, shared by the requests that start meanwhile (for one token) */
	proving = /* @__PURE__ */ new Map();
	/** address → its sealed channel, or `none` when its proven `/health` announced no channel */
	channels = /* @__PURE__ */ new Map();
	listeners = /* @__PURE__ */ new Set();
	constructor(opts = {}) {
		this.fetchImpl = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
		this.store = opts.store ?? chromeConnectionStore();
		this.ports = opts.ports ?? EXT_PORTS;
		this.host = opts.host ?? "127.0.0.1";
		this.healthTimeoutMs = opts.healthTimeoutMs ?? 800;
		this.requestTimeoutMs = opts.requestTimeoutMs ?? 1e4;
		this.proofRetryMs = opts.proofRetryMs ?? 250;
		this.now = opts.now ?? (() => Date.now());
	}
	/** `GET /health` on one port (no auth); `null` if it does not answer or is not a valid envelope. */
	async health(port, host = EXT_HOST) {
		const a = await this.send(extBaseUrl(port, host), "GET", "/health", {}, this.healthTimeoutMs);
		if (a.kind !== "response" || !a.envelope?.ok) return null;
		const d = a.envelope.data;
		if (!d || typeof d.service !== "string") return null;
		return {
			service: d.service,
			instance: String(d.instance ?? ""),
			pairing_open: d.pairing_open === true
		};
	}
	/**
	* Scans the ports in parallel and returns those of our service, in port order. `at` = where to look; without it,
	* this computer's ports, unless the stored pairing is with Hermes on another computer: then only its host and port
	* (this computer's ports are never asked for a pairing that lives elsewhere).
	*/
	async discover(at) {
		const where = at ?? await this.scanTarget();
		return (await Promise.all(where.ports.map(async (port) => ({
			port,
			host: where.host,
			health: await this.health(port, where.host)
		})))).filter((s) => s.health?.service === PLUGIN_ID);
	}
	async scanTarget() {
		if (!isLoopback(this.host)) return {
			host: this.host,
			ports: this.ports
		};
		const conn = await this.store.load().catch(() => null);
		const host = conn ? hostOf(conn) : EXT_HOST;
		return isLoopback(host) ? {
			host: EXT_HOST,
			ports: this.ports
		} : {
			host,
			ports: [conn.port]
		};
	}
	/**
	* The pairing screen is open (first-load tab, or the popup while not paired): one parallel `GET /health?seen=pairing`
	* on the ports, like the discovery scan — no credential, no device, nothing about the person. Hermes records only the
	* instant, and only while a code is active, so its welcome dialog can move to the code step by itself.
	* `sent` = a server of ours had a code open; `closed` = ours answered without one; `none` = no server of ours yet.
	*/
	async helloPairing() {
		const answers = await Promise.all(this.ports.map(async (port) => {
			const a = await this.send(extBaseUrl(port), "GET", "/health?seen=pairing", {}, this.healthTimeoutMs);
			const d = a.kind === "response" && a.envelope?.ok ? a.envelope.data : null;
			return d?.service === "hermes-tube" ? d.pairing_open === true ? "sent" : "closed" : "none";
		}));
		return answers.includes("sent") ? "sent" : answers.includes("closed") ? "closed" : "none";
	}
	/** 6-digit code → token. Tries only the servers with `pairing_open`. */
	async pair(code, name = "Chrome") {
		const clean = code.trim();
		if (!/^\d{6}$/.test(clean)) return fail("invalid", "pairing code must have 6 digits", { details: { field: "code" } });
		const servers = await this.discover({
			host: this.host,
			ports: this.ports
		});
		if (servers.length === 0) return this.reconnectError();
		const open = servers.filter((s) => s.health.pairing_open);
		if (open.length === 0) return fail("no_active_code", "no active pairing code in Hermes");
		let last = fail("no_active_code", "no active pairing code in Hermes");
		for (const s of open) {
			const res = await this.pakePair(extBaseUrl(s.port, s.host), s.port, clean, name);
			if (res.ok) return this.paired(res.data, s.port, "pake1", s.host);
			last = res;
		}
		return last;
	}
	/**
	* The invitation in the extension package (`POST /pair/invite`): sent once per server, never to anything that is not
	* our service. `address` = a loopback `http://127.0.0.1:<port>` (tried first) or `null`; the other ports of ours are tried in turn
	* while they answer `invite_refused` `unknown` (another profile).
	*/
	async pairInvite(address, invite, name = "Chrome") {
		const json = { "Content-Type": "application/json" };
		const exchange = async (base) => {
			if (!isLoopbackBase(base)) return fail("invalid", t("common", "invalid_response"));
			const a = await this.send(base, "POST", "/pair/invite", json, this.requestTimeoutMs, {
				invite,
				name
			});
			if (a.kind === "response" && a.envelope?.ok) {
				const paired = a.envelope.data;
				if (paired && typeof paired.token === "string" && typeof paired.device?.id === "string") return ok(paired);
				return fail("internal", t("common", "invalid_response"));
			}
			return this.attemptError(a);
		};
		let hinted = null;
		try {
			const port = address ? Number(new URL(address).port) : NaN;
			if (Number.isInteger(port) && port > 0 && (await this.health(port))?.service === "hermes-tube") hinted = port;
		} catch {
			hinted = null;
		}
		let last = null;
		const tryPort = async (port) => {
			const res = await exchange(extBaseUrl(port));
			if (res.ok) return this.paired(res.data, port, "invite1");
			last = res;
			return res.error.code === "invite_refused" && res.error.reason === "unknown" ? null : last;
		};
		if (hinted !== null) {
			const done = await tryPort(hinted);
			if (done) return done;
		}
		for (const s of await this.discover()) {
			if (s.port === hinted) continue;
			const done = await tryPort(s.port);
			if (done) return done;
		}
		return last ?? this.reconnectError();
	}
	async paired(paired, port, auth = "pake1", host = EXT_HOST) {
		const conn = {
			port,
			...isLoopback(host) ? {} : { host },
			token: paired.token,
			device_id: paired.device.id,
			paired_at: this.now(),
			auth,
			...paired.sealed ? { channel: 2 } : {},
			status: {
				state: "connected",
				last_ok_at: this.now(),
				error: null
			}
		};
		await this.store.save(conn);
		this.verified.set(extBaseUrl(port, hostOf(conn)), this.now() + VERIFY_TTL_MS);
		const st = this.toStatus(conn);
		this.emit(st);
		return ok(st);
	}
	/**
	* Both PAKE rounds at one address. The code itself never leaves; round 2 only after the server confirmed, and its
	* answer carries the token sealed with the SPAKE2 key (`sealed_token`), opened here. A token in clear is taken only
	* from this computer (a server without the cipher); off loopback it is refused.
	*/
	async pakePair(base, port, code, name) {
		const json = { "Content-Type": "application/json" };
		const start = await clientStart(code);
		const a1 = await this.send(base, "POST", "/pair/complete", json, this.requestTimeoutMs, {
			name,
			pake: { x: start.xHex }
		});
		if (a1.kind !== "response" || !a1.envelope?.ok) {
			if (a1.kind === "response" && a1.envelope && !a1.envelope.ok && a1.envelope.error.code === "invalid") return fail("invalid", t("common", "server_outdated"), { reason: "server_outdated" });
			return this.attemptError(a1);
		}
		const pake = a1.envelope.data?.pake;
		const authority = new URL(base).host;
		const key = pake && typeof pake.session === "string" ? await clientFinish(code, start, pake.y, pake.confirm, authority) : null;
		if (!key || !pake) {
			const remaining = pake?.remaining;
			if (typeof remaining === "number" && Number.isInteger(remaining) && remaining >= 0 && remaining < 5) return fail("invalid_code", t("common", "code_mismatch"), {
				reason: "server_unverified",
				details: { remaining }
			});
			return fail("unauthorized", t("common", "server_unverified"), { reason: "server_unverified" });
		}
		const a2 = await this.send(base, "POST", "/pair/complete", json, this.requestTimeoutMs, {
			name,
			pake: {
				session: pake.session,
				confirm: await confirmOf(key, "client")
			}
		});
		if (a2.kind === "response" && a2.envelope?.ok) {
			const got = a2.envelope.data;
			const device = got?.device;
			if (!got || !device || typeof device.id !== "string") return fail("internal", t("common", "invalid_response"));
			if (typeof got.sealed_token === "string") try {
				return ok({
					device,
					token: await openSealedToken(key, device.id, got.sealed_token),
					sealed: true
				});
			} catch {
				return fail("internal", t("common", "invalid_response"));
			}
			if (typeof got.token === "string" && isLoopbackBase(base)) return ok({
				device,
				token: got.token
			});
			return fail("invalid", t("common", "server_outdated"), { reason: "server_outdated" });
		}
		return this.attemptError(a2);
	}
	/**
	* Does `port` prove it knows this pairing's token? (`GET /health?device=&nonce=`; no token is sent.) Requests that
	* start while a proof of the same port and token is being asked wait for that one (a service worker that just
	* started gets several at once). Our service answering too late or without the proof is asked once more; a wrong
	* proof, or something that is not our service, is not.
	*/
	proves(conn, port, base = extBaseUrl(port)) {
		const until = this.verified.get(base);
		if (until !== void 0 && until > this.now() && this.channelOf(conn, base) !== void 0) return Promise.resolve("ok");
		const going = this.proving.get(base);
		if (going && going.token === conn.token) return going.result;
		const entry = {
			token: conn.token,
			result: (async () => {
				let answer = await this.proveOnce(conn, port, base);
				if (answer === "timeout" || answer === "missing") {
					await new Promise((r) => setTimeout(r, this.proofRetryMs));
					answer = await this.proveOnce(conn, port, base);
				}
				return answer === "missing" ? "unverified" : answer;
			})().finally(() => {
				if (this.proving.get(base) === entry) this.proving.delete(base);
			})
		};
		this.proving.set(base, entry);
		return entry.result;
	}
	/** The channel state of `base` for this pairing: a channel, `none` (proven without one) or unknown. */
	channelOf(conn, base) {
		const ch = this.channels.get(base);
		if (ch === void 0 || ch === "none") return ch;
		return ch.token === conn.token && ch.device === conn.device_id ? ch : void 0;
	}
	/** The session a `/health` answer announces, if it is a v2 one; `''` otherwise. */
	static sessionOf(health) {
		const ch = health?.channel;
		return ch && ch.v === 2 && typeof ch.nonce === "string" && SESSION_RE.test(ch.nonce) ? ch.nonce : "";
	}
	/** Arms the channel of `base` from a proven health answer (a new session: new keys, counters from zero). */
	async armChannel(conn, base, session) {
		if (!session) {
			this.channels.set(base, "none");
			return;
		}
		const current = this.channelOf(conn, base);
		if (current && current !== "none" && current.session === session) return;
		this.channels.set(base, {
			token: conn.token,
			device: conn.device_id ?? "",
			session,
			keys: await deriveKeys(conn.token, session),
			out: 0
		});
	}
	/** Forgets the proof and the channel of `base` (only `failed`'s, when given: a newer one stays). */
	forget(base, failed) {
		if (failed !== void 0 && this.channels.get(base) !== failed) return;
		this.verified.delete(base);
		this.channels.delete(base);
	}
	/** This pairing must never send Bearer to `base`: it has had a sealed exchange, or `base` is not this computer. */
	mustSeal(conn, base) {
		return conn.channel === 2 || !isLoopbackBase(base);
	}
	async proveOnce(conn, port, base) {
		const nonce = newNonce();
		const path = `/health?device=${encodeURIComponent(conn.device_id ?? "")}&nonce=${nonce}`;
		const a = await this.send(base, "GET", path, {}, this.healthTimeoutMs);
		if (a.kind === "refused" || a.kind === "timeout") {
			this.forget(base);
			return a.kind;
		}
		if (a.kind === "broken") {
			this.forget(base);
			return "unverified";
		}
		if (!a.envelope && a.status === 404 && pluginNotFound(a.raw)) {
			this.forget(base);
			return "absent";
		}
		const data = a.envelope?.ok ? a.envelope.data : null;
		const session = ExtClient.sessionOf(data);
		if (data?.service === "hermes-tube" && sameHex(data.proof, await serverProof(conn.token, nonce, port, session))) {
			if (!session && this.mustSeal(conn, base)) {
				this.forget(base);
				return "unverified";
			}
			try {
				await this.armChannel(conn, base, session);
			} catch {
				this.forget(base);
				return "unverified";
			}
			this.verified.set(base, this.now() + VERIFY_TTL_MS);
			return "ok";
		}
		this.forget(base);
		return data?.service === "hermes-tube" && data.proof === void 0 ? "missing" : "unverified";
	}
	/** `POST /ext/unpair` (best effort) and erases the local data. */
	async unpair() {
		if (await this.store.load()) try {
			await this.request("POST /ext/unpair");
		} catch {}
		await this.store.clear();
		const st = this.toStatus(null);
		this.emit(st);
		return st;
	}
	async request(key, ...args) {
		const params = args[0] ?? {};
		const [method, tpl] = key.split(" ");
		const path = buildPath(tpl, params.path, params.query);
		const conn = await this.store.load();
		if (!conn) {
			this.emit(this.toStatus(null));
			return fail("unauthorized", t("common", "unpaired"), { reason: "unpaired" });
		}
		const json = params.body !== void 0 ? { "Content-Type": "application/json" } : {};
		const home = extBaseUrl(conn.port, hostOf(conn));
		/** One try at `base`: sealed when its channel is armed; Bearer only where this pairing may still use it. */
		const go = (base) => {
			const ch = this.channelOf(conn, base);
			if (ch && ch !== "none") return this.send(base, method, path, json, this.requestTimeoutMs, params.body, ch);
			if (this.mustSeal(conn, base)) return Promise.resolve({ kind: "unverified" });
			const bearer = {
				...json,
				Authorization: `Bearer ${conn.token}`
			};
			return this.send(base, method, path, bearer, this.requestTimeoutMs, params.body);
		};
		/**
		* The proof, the try, and the same try once more when the gate refused the channel: a restart of Hermes kills
		* every session, and that refusal comes before any handler ran, so repeating the request once is safe. Only a
		* proof that fails ends in `unauthorized`.
		*/
		const at = async (base, port) => {
			const proven = await this.proves(conn, port, base);
			if (proven !== "ok") return { kind: proven };
			const used = this.channels.get(base);
			const a = await go(base);
			if (a.kind !== "response" || !a.channelRefused) return a;
			this.forget(base, used);
			const again = await this.proves(conn, port, base);
			if (again !== "ok") return { kind: again };
			return go(base);
		};
		const broken = () => fail("internal", t("common", "invalid_response"));
		const first = await at(home, conn.port);
		if (first.kind === "timeout") return this.finishError(conn, conn.port, fail("timeout", t("common", "timeout")));
		if (first.kind === "absent") return this.finishError(conn, conn.port, fail("not_found", t("common", "plugin_absent"), { reason: "plugin_absent" }));
		if (first.kind === "broken") return this.finishError(conn, conn.port, broken());
		if (first.kind === "response" && !is401(first)) return this.finish(conn, conn.port, first);
		if (first.kind !== "unverified") this.forget(home);
		const others = (await this.discover()).filter((s) => s.port !== conn.port);
		for (const s of others) {
			const again = await at(extBaseUrl(s.port), s.port);
			if (again.kind === "broken") return this.finishError(conn, conn.port, broken());
			if (again.kind === "response" && !is401(again)) return this.finish(conn, s.port, again);
		}
		if (first.kind === "refused") {
			const err = this.reconnectError();
			await this.saveStatus(conn, conn.port, "reconnect_needed", null, err.ok ? null : err.error);
			return err;
		}
		if (first.kind === "unverified") {
			const err = fail("unauthorized", t("common", "server_unverified"), { reason: "server_unverified" });
			await this.saveStatus(conn, conn.port, "unauthorized", null, err.ok ? null : err.error);
			return err;
		}
		const env = first.envelope && !first.envelope.ok ? first.envelope : fail("unauthorized", t("common", "unauthorized"));
		await this.saveStatus(conn, conn.port, "unauthorized", null, env.ok ? null : env.error);
		return env;
	}
	async status() {
		return this.toStatus(await this.store.load());
	}
	/** Notifies when the connection state changes (connected → reconnect_needed etc.). */
	onStatus(cb) {
		this.listeners.add(cb);
		return () => this.listeners.delete(cb);
	}
	toStatus(conn) {
		if (!conn) return {
			state: "unpaired",
			port: null,
			device_id: null,
			last_ok_at: null,
			error: null
		};
		const s = conn.status;
		const host = hostOf(conn);
		return {
			state: s?.state ?? "connected",
			port: conn.port,
			...isLoopback(host) ? {} : { host },
			device_id: conn.device_id,
			last_ok_at: s?.last_ok_at ?? null,
			error: s?.error ?? null
		};
	}
	emit(st) {
		if (st.state === this.lastEmitted) return;
		this.lastEmitted = st.state;
		for (const cb of this.listeners) try {
			cb(st);
		} catch {}
	}
	reconnectError() {
		return fail("ext_endpoint_down", t("common", MESSAGE_KEYS.reconnectOpenHermes), { reason: "reconnect_needed" });
	}
	attemptError(a) {
		if (a.kind === "refused") return this.reconnectError();
		if (a.kind === "timeout") return fail("timeout", t("common", "timeout"));
		if (a.kind === "broken") return fail("internal", t("common", "invalid_response"));
		if (a.envelope && !a.envelope.ok) return a.envelope;
		if (a.status === 404 && pluginNotFound(a.raw)) return fail("not_found", t("common", "plugin_absent"), {
			reason: "plugin_absent",
			details: { http_status: 404 }
		});
		return fail("internal", t("common", "invalid_response"), { details: { http_status: a.status } });
	}
	async finish(conn, port, a) {
		if (!a.envelope) return this.finishError(conn, port, this.attemptError(a));
		const env = a.envelope;
		if (!env.ok && TRANSPORT_ERRORS.has(env.error.code)) return this.finishError(conn, port, env);
		const mark = a.sealed && conn.channel !== 2 ? { channel: 2 } : void 0;
		await this.saveStatus(conn, port, "connected", this.now(), null, mark);
		return env;
	}
	async finishError(conn, port, env) {
		await this.saveStatus(conn, port, "error", null, env.ok ? null : env.error);
		return env;
	}
	async saveStatus(conn, port, state, okAt, error, mark) {
		const prev = conn.status;
		const status = {
			state,
			last_ok_at: okAt ?? prev?.last_ok_at ?? null,
			error
		};
		const next = {
			...conn,
			port,
			status
		};
		this.emit(this.toStatus(next));
		if (!(mark !== void 0 || port !== conn.port || prev?.state !== state || JSON.stringify(prev?.error ?? null) !== JSON.stringify(error) || okAt !== null && (prev?.last_ok_at == null || okAt - prev.last_ok_at >= PERSIST_OK_EVERY_MS))) return;
		const current = await this.store.load();
		if (!current || current.token !== conn.token) return;
		if (current.port !== conn.port) return;
		await this.store.save({
			...current,
			...mark,
			port,
			status
		});
	}
	/**
	* One HTTP exchange. With `channel` (an authenticated route over the sealed channel v2) the request leaves without
	* the token: signed over the raw target with its query, the body sealed with the c2s key, and the answer opened
	* with the s2c key under this request's own counter, so answers may come back in any order. Without `channel`
	* (`/health`, pairing, a pairing still on Bearer) it goes in clear.
	*/
	async send(base, method, path, headers, timeoutMs, body, channel) {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), timeoutMs);
		const outHeaders = { ...headers };
		let payload;
		let respAad = "";
		let counter = 0;
		try {
			if (channel) {
				if (channel.out > MAX_COUNTER) return { kind: "broken" };
				counter = channel.out;
				channel.out += 1;
				const url = new URL(`${base}${path}`);
				const target = url.pathname + url.search;
				const signed = signedText("v2", method, target, channel.device, channel.session, counter);
				respAad = signedText("v2-resp", method, target, channel.device, channel.session, counter);
				delete outHeaders.Authorization;
				delete outHeaders["Content-Type"];
				let sealedLength = 0;
				if (body !== void 0) {
					const sealed = await sealWith(channel.keys.c2s, counter, signed, new TextEncoder().encode(JSON.stringify(body)));
					sealedLength = sealed.length;
					payload = sealed.buffer.slice(sealed.byteOffset, sealed.byteOffset + sealed.byteLength);
					outHeaders["Content-Type"] = "application/octet-stream";
				}
				outHeaders[DEVICE_HEADER] = channel.device;
				outHeaders[SESSION_HEADER] = channel.session;
				outHeaders[COUNTER_HEADER] = String(counter);
				outHeaders[TAG_HEADER] = await authTag(channel.keys.auth, signed, sealedLength);
			} else payload = body === void 0 ? void 0 : JSON.stringify(body);
			const res = await this.fetchImpl(`${base}${path}`, {
				method,
				headers: outHeaders,
				body: payload,
				signal: ctrl.signal,
				cache: "no-store"
			});
			if (channel && res.headers.get("X-HTBox-Sealed") === "2") {
				let opened;
				try {
					const raw = new Uint8Array(await res.arrayBuffer());
					const text = new TextDecoder().decode(await openWith(channel.keys.s2c, counter, respAad, raw));
					try {
						opened = JSON.parse(text);
					} catch {
						opened = text;
					}
				} catch {
					if (ctrl.signal.aborted) return { kind: "timeout" };
					return { kind: "broken" };
				}
				const envelope = isEnvelope(opened) ? opened : null;
				return {
					kind: "response",
					status: res.status,
					envelope,
					raw: opened,
					sealed: true
				};
			}
			let parsed = null;
			try {
				parsed = await res.json();
			} catch {
				if (ctrl.signal.aborted) return { kind: "timeout" };
				parsed = null;
			}
			const envelope = isEnvelope(parsed) ? parsed : null;
			if (channel) {
				if (res.status === 401) return {
					kind: "response",
					status: 401,
					envelope,
					raw: parsed,
					channelRefused: true
				};
				if (res.status >= 200 && res.status < 300) return { kind: "broken" };
			}
			return {
				kind: "response",
				status: res.status,
				envelope,
				raw: parsed
			};
		} catch {
			if (ctrl.signal.aborted) return { kind: "timeout" };
			return { kind: "refused" };
		} finally {
			clearTimeout(timer);
		}
	}
};
/** The host a stored connection names: its `host`, or this computer. */
function hostOf(conn) {
	return typeof conn.host === "string" ? conn.host : EXT_HOST;
}
/** A stored `host` the extension may dial: none (this computer), loopback, or a private IPv4 address. */
function storableHost(host) {
	return host === void 0 || typeof host === "string" && (isLoopback(host) || isPrivateIPv4(host));
}
function buildPath(tpl, path, query) {
	let out = tpl.replace(/\{(\w+)\}/g, (_m, name) => {
		const v = path?.[name];
		if (v === void 0 || v === null || v === "") throw new Error(`missing path parameter "${name}" for ${tpl}`);
		return encodeURIComponent(String(v));
	});
	if (query) {
		const qs = new URLSearchParams();
		for (const [k, v] of Object.entries(query)) if (v !== void 0 && v !== null && v !== "") qs.set(k, String(v));
		const s = qs.toString();
		if (s) out += `?${s}`;
	}
	return out;
}
// extension/src/lib/language.ts
/** The language Hermes reported, from the state cache value (`{state, fetched_at}`); `null` = none (not paired). */
function cachedLanguage(cached) {
	const lang = cached?.state?.language;
	return typeof lang === "string" && lang.trim() ? lang : null;
}
/** Applies the rule to the state cache value (absent = not paired = the browser's language). */
function applyCachedLanguage(cached) {
	return setLanguage(cachedLanguage(cached));
}
/**
* Reads the state cache now and follows its changes. Returns the function that stops following.
* Never throws: an unreadable cache means the browser's language.
*/
async function followLanguage() {
	const onChanged = (changes, area) => {
		if (area === "local" && STORAGE_KEYS.stateCache in changes) applyCachedLanguage(changes[STORAGE_KEYS.stateCache].newValue);
	};
	try {
		chrome.storage.onChanged.addListener(onChanged);
		applyCachedLanguage((await chrome.storage.local.get(STORAGE_KEYS.stateCache))[STORAGE_KEYS.stateCache]);
	} catch {
		applyCachedLanguage(null);
	}
	return () => {
		try {
			chrome.storage.onChanged.removeListener(onChanged);
		} catch {}
	};
}
// extension/src/lib/messaging.ts
function normalize(res, what) {
	if (isEnvelope(res)) return res;
	return fail("internal", `no answer from ${what}`);
}
async function sendTabCommand(tabId, type, payload) {
	try {
		return normalize(await chrome.tabs.sendMessage(tabId, {
			type,
			payload
		}), `tab ${tabId}`);
	} catch (e) {
		return fail("internal", errorMessage(e));
	}
}
// extension/src/lib/router.ts
function createRouter(opts = {}) {
	const handlers = /* @__PURE__ */ new Map();
	function add(type, entry) {
		if (handlers.has(type)) throw new Error(`router: duplicate handler for "${type}"`);
		handlers.set(type, entry);
	}
	async function dispatch(message, sender = null) {
		if (!message || typeof message !== "object" || typeof message.type !== "string") return fail("invalid", "message without type");
		const { type, payload } = message;
		const entry = handlers.get(type);
		if (!entry) return fail("not_found", `unknown message type: ${type}`);
		if (sender && opts.senderPolicy && !opts.senderPolicy(type, sender)) return fail("origin_forbidden", `${type}: not allowed from this sender`, { reason: "sender" });
		try {
			const out = await entry.fn(payload ?? {}, sender);
			if (!entry.wrap) return isEnvelope(out) ? out : fail("internal", `handler for ${type} returned no envelope`);
			return ok(out);
		} catch (e) {
			return fail("internal", errorMessage(e));
		}
	}
	return {
		on(type, handler) {
			add(type, {
				wrap: true,
				fn: handler
			});
		},
		onEnvelope(type, handler) {
			add(type, {
				wrap: false,
				fn: handler
			});
		},
		dispatch,
		listen() {
			const listener = (message, sender, sendResponse) => {
				if (sender?.id && sender.id !== chrome.runtime.id) return false;
				const type = message?.type;
				if (typeof type !== "string" || !handlers.has(type)) return false;
				dispatch(message, sender).then(sendResponse, (e) => sendResponse(fail("internal", errorMessage(e))));
				return true;
			};
			chrome.runtime.onMessage.addListener(listener);
			return () => chrome.runtime.onMessage.removeListener(listener);
		},
		types() {
			return [...handlers.keys()];
		}
	};
}
// extension/src/lib/routes.ts
var exhaustive = () => (list) => list;
exhaustive()([
	"GET /health",
	"POST /pair/complete",
	"POST /pair/invite",
	"GET /ext/package",
	"POST /ext/unpair",
	"POST /ext/uninstall-key",
	"GET /ext/uninstalled",
	"GET /ext/state",
	"POST /ext/sync/subscriptions",
	"POST /ext/sync/watch",
	"GET /ext/feed",
	"POST /ext/videos/state",
	"POST /ext/read",
	"GET /ext/queue",
	"POST /ext/queue/{id}/result",
	"GET /ext/search-jobs",
	"POST /ext/search-jobs/{id}/result",
	"GET /ext/library",
	"GET /ext/channels/{id}",
	"PATCH /ext/channels/{id}",
	"POST /ext/channels/follow",
	"POST /ext/folders",
	"PATCH /ext/folders/{id}",
	"POST /ext/folders/reorder",
	"POST /ext/changes/{id}/undo",
	"GET /ext/prefs",
	"PATCH /ext/prefs",
	"GET /ext/playlists",
	"POST /ext/playlists/{id}/items"
]);
exhaustive()([
	"pair.submit",
	"pair.invite",
	"pair.unpair",
	"update.open",
	"update.fetch",
	"conn.status",
	"state.get",
	"feed.get",
	"videos.state",
	"read.mark",
	"sync.subscriptions",
	"sync.watch",
	"sync.now",
	"queue.stop",
	"queue.resume",
	"library.get",
	"channel.get",
	"channel.update",
	"channel.follow",
	"folder.create",
	"folder.update",
	"folders.reorder",
	"change.undo",
	"prefs.get",
	"prefs.set",
	"playlists.get",
	"playlist.add"
]);
var EXT_REQUEST_SENDERS = {
	"pair.submit": "pages",
	"pair.invite": "pages",
	"pair.unpair": "pages",
	"update.open": "pages_and_youtube",
	"update.fetch": "pages",
	"conn.status": "pages_and_youtube",
	"state.get": "pages_and_youtube",
	"feed.get": "pages_and_youtube",
	"videos.state": "pages_and_youtube",
	"read.mark": "pages_and_youtube",
	"sync.subscriptions": "pages",
	"sync.watch": "pages_and_youtube",
	"sync.now": "pages",
	"queue.stop": "pages",
	"queue.resume": "pages",
	"library.get": "pages_and_youtube",
	"channel.get": "pages_and_youtube",
	"channel.update": "pages_and_youtube",
	"channel.follow": "pages_and_youtube",
	"folder.create": "pages_and_youtube",
	"folder.update": "pages_and_youtube",
	"folders.reorder": "pages_and_youtube",
	"change.undo": "pages_and_youtube",
	"prefs.get": "pages_and_youtube",
	"prefs.set": "pages_and_youtube",
	"playlists.get": "pages_and_youtube",
	"playlist.add": "pages_and_youtube"
};
exhaustive()([
	"queue.execute",
	"search.extract",
	"scrape.subscriptions"
]);
// extension/src/lib/sender.ts
var YOUTUBE_PAGE = /^https:\/\/www\.youtube\.com\//;
/** The address belongs to one of this extension's own pages (`chrome-extension://<this id>/…`). */
function ownPage(url) {
	return typeof url === "string" && url.startsWith(chrome.runtime.getURL(""));
}
/**
* The sender is this extension's own page (the popup), its own page open as a top-level tab (the pairing screen the
* first load opens, `popup/index.html?welcome=1`), or its content script in the top frame of a https://www.youtube.com
* page. A sender from a tab must say it is the top frame (`frameId` 0): a missing frame id is refused, not trusted.
*/
function senderAllowed(sender) {
	if (!sender || sender.id !== chrome.runtime.id) return false;
	if (sender.tab) {
		if (sender.frameId !== 0) return false;
		const url = sender.url ?? sender.tab.url ?? "";
		return YOUTUBE_PAGE.test(url) || ownPage(url);
	}
	return ownPage(sender.url);
}
/** The sender is one of this extension's own pages (the popup, or its own page open as a tab), in any frame. */
function fromOwnPage(sender) {
	return Boolean(sender && sender.id === chrome.runtime.id && ownPage(sender.url));
}
/**
* The background router's rule (plan B24): `pages` types only from this extension's own pages; `pages_and_youtube`
* also from the content script in the top frame of a https://www.youtube.com page (`senderAllowed`). An unknown type,
* a subframe, another site or another extension: refused.
*/
function messageSenderAllowed(type, sender) {
	const rule = EXT_REQUEST_SENDERS[type];
	if (rule === "pages") return fromOwnPage(sender);
	if (rule === "pages_and_youtube") return fromOwnPage(sender) || senderAllowed(sender);
	return false;
}
// extension/src/lib/background.ts
var VIDEO_ID$2 = /^[A-Za-z0-9_-]{11}$/;
var VIDEO_STATES = [
	"new",
	"seen",
	"later",
	"archived",
	"watched"
];
var REACTIONS = ["up", "down"];
/**
* `videos.state` rebuilt from the known fields only: 1 to 200 video ids, a known `state` and/or a known `reaction`
* (`null` clears it), nothing else. `null` = invalid (no request is made).
*/
function videoStateChange(p) {
	if (!p || typeof p !== "object" || Array.isArray(p)) return null;
	const o = p;
	if (Object.keys(o).some((k) => k !== "video_ids" && k !== "state" && k !== "reaction")) return null;
	const ids = o.video_ids;
	if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) return null;
	if (!ids.every((v) => typeof v === "string" && VIDEO_ID$2.test(v))) return null;
	const out = { video_ids: [...ids] };
	if (o.state !== void 0) {
		if (typeof o.state !== "string" || !VIDEO_STATES.includes(o.state)) return null;
		out.state = o.state;
	}
	if (o.reaction !== void 0) {
		if (o.reaction !== null && (typeof o.reaction !== "string" || !REACTIONS.includes(o.reaction))) return null;
		out.reaction = o.reaction;
	}
	if (!("state" in out) && !("reaction" in out)) return null;
	return out;
}
var READ_KINDS = [
	"channel",
	"folder",
	"all",
	"tab"
];
/**
* `read.mark` payload rebuilt from its known fields (`{kind, id}`), or `null` (→ invalid, nothing goes out). `all`
* carries no id; the other kinds need a non-empty id of at most 200 characters.
*/
function readScope(p) {
	if (!p || typeof p !== "object" || Array.isArray(p)) return null;
	const o = p;
	if (Object.keys(o).some((k) => k !== "kind" && k !== "id")) return null;
	if (typeof o.kind !== "string" || !READ_KINDS.includes(o.kind)) return null;
	const kind = o.kind;
	if (kind === "all") return o.id === void 0 || o.id === null ? { kind } : null;
	if (typeof o.id !== "string" || o.id.length === 0 || o.id.length > 200) return null;
	return {
		kind,
		id: o.id
	};
}
/** `version` of this extension's manifest, or `undefined` when it cannot be read (the state is read without it). */
function manifestVersion() {
	try {
		const v = chrome.runtime.getManifest?.()?.version;
		return typeof v === "string" && v.trim() ? v.trim() : void 0;
	} catch {
		return;
	}
}
function createBackground(opts) {
	const client = opts.client ?? new ExtClient();
	const now = opts.now ?? (() => Date.now());
	const router = createRouter({ senderPolicy: messageSenderAllowed });
	const stateListeners = /* @__PURE__ */ new Set();
	const alarmListeners = /* @__PURE__ */ new Map();
	let inflight = null;
	let hello = null;
	const helloRetryMs = opts.helloRetryMs ?? 2e3;
	const helloTries = Math.max(1, opts.helloTries ?? 3);
	const build = opts.build;
	/**
	* The pairing screen opened (the first-load tab or the popup, not paired): tell Hermes, so its welcome dialog moves to
	* the code step. One round per opening (screens opening together share it); again a little later only while no server
	* of ours answered. Best effort: nothing waits for it and a failure changes nothing.
	*/
	function sayPairingHello() {
		if (hello) return;
		hello = (async () => {
			for (let i = 0; i < helloTries; i++) {
				if (i > 0) await new Promise((r) => setTimeout(r, helloRetryMs));
				if (credentialId(await pairedRecord())) return;
				if (await client.helloPairing() !== "none") return;
			}
		})().catch(() => void 0).finally(() => hello = null);
	}
	async function getState() {
		return (await chrome.storage.local.get(STORAGE_KEYS.stateCache))[STORAGE_KEYS.stateCache] ?? null;
	}
	/** the stored connection record (non-secret fields); compare two with `credentialId`, read after both are in hand */
	async function pairedRecord() {
		return (await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection];
	}
	async function doRefresh() {
		const before = await pairedRecord();
		const res = await client.request("GET /ext/state", { query: {
			v: manifestVersion(),
			b: build
		} });
		const after = await pairedRecord();
		if (res.ok && (credentialId(before) === null || credentialId(after) !== credentialId(before))) return res;
		if (res.ok) {
			const cached = {
				state: res.data,
				fetched_at: now()
			};
			applyCachedLanguage(cached);
			await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: cached });
			for (const cb of [...stateListeners]) try {
				await cb(res.data);
			} catch (e) {
				console.warn("[tube] state listener failed", e);
			}
		}
		return res;
	}
	/**
	* one `GET /ext/state` at a time (alarm + popup at the same time); a failure inside the extension (the stored pairing
	* could not be read) is an `internal` envelope, never a rejection nobody waits for
	*/
	function refreshState() {
		if (!inflight) inflight = doRefresh().catch((e) => fail("internal", errorMessage(e))).finally(() => inflight = null);
		return inflight;
	}
	async function readIfPaired() {
		if (credentialId((await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection])) await refreshState();
	}
	async function syncAlarm() {
		if (!(credentialId((await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection]) !== null)) {
			await chrome.alarms.clear(ALARMS.state);
			return;
		}
		const period = 30 / 60;
		const existing = await chrome.alarms.get(ALARMS.state);
		if (!existing || existing.periodInMinutes !== period) await chrome.alarms.create(ALARMS.state, {
			periodInMinutes: period,
			delayInMinutes: period
		});
	}
	const ctx = {
		client,
		router,
		onState(cb) {
			stateListeners.add(cb);
			return () => stateListeners.delete(cb);
		},
		onAlarm(name, cb) {
			const list = alarmListeners.get(name) ?? [];
			list.push(cb);
			alarmListeners.set(name, list);
		},
		getState,
		refreshState,
		sendTabCommand,
		now
	};
	router.on("conn.status", async (p) => {
		if (p?.probe) await refreshState();
		const st = await client.status();
		if (p?.probe && st.state === "unpaired") sayPairingHello();
		return st;
	});
	router.onEnvelope("state.get", async (p) => {
		if (p?.refresh) return refreshState();
		return ok((await getState())?.state ?? null);
	});
	router.onEnvelope("feed.get", async (p) => {
		if ([
			"tab",
			"folder",
			"channel"
		].filter((k) => p?.[k]).length !== 1) return fail("invalid", "exactly one of tab, folder, channel", { details: { field: "tab|folder|channel" } });
		return client.request("GET /ext/feed", { query: {
			tab: p.tab,
			folder: p.folder,
			channel: p.channel,
			limit: p.limit,
			cursor: p.cursor ?? void 0
		} });
	});
	router.onEnvelope("videos.state", async (p, sender) => {
		if (!senderAllowed(sender)) return fail("origin_forbidden", "videos.state: not from this extension's popup or a YouTube page", { reason: "sender" });
		const body = videoStateChange(p);
		if (!body) return fail("invalid", "videos.state: invalid payload", { details: { field: "video_ids|state|reaction" } });
		return client.request("POST /ext/videos/state", { body });
	});
	router.onEnvelope("read.mark", async (p) => {
		const body = readScope(p);
		if (!body) return fail("invalid", "read.mark: invalid payload", { details: { field: "kind|id" } });
		return client.request("POST /ext/read", { body });
	});
	for (const m of opts.modules) m.register(ctx);
	return {
		ctx,
		router,
		client,
		refreshState,
		start() {
			router.listen();
			chrome.alarms.onAlarm.addListener((alarm) => {
				if (alarm.name === ALARMS.state) return void refreshState();
				for (const cb of alarmListeners.get(alarm.name) ?? []) Promise.resolve().then(() => cb(alarm)).catch((e) => console.warn(`[tube] alarm ${alarm.name} failed`, e));
			});
			chrome.storage.onChanged.addListener((changes, area) => {
				if (area !== "local" || !(STORAGE_KEYS.connection in changes)) return;
				const { oldValue, newValue } = changes[STORAGE_KEYS.connection];
				if (credentialId(oldValue) === credentialId(newValue)) return;
				syncAlarm();
				if (credentialId(newValue)) refreshState();
			});
			chrome.runtime.onInstalled?.addListener((details) => {
				syncAlarm();
				if (details?.reason === "update") readIfPaired();
				onInstalledWelcome(details);
				onInstalledReinject(details);
			});
			chrome.runtime.onStartup?.addListener(() => void syncAlarm());
			syncAlarm();
			followLanguage();
		}
	};
}
// extension/src/lib/build-stamp.ts
var MARK = /^tube-ext-build:([0-9a-f]{64})$/;
var UNSTAMPED = /^0+$/;
/** The stamp of this bundle (64 lowercase hex), or `undefined`: not the service worker build, or never stamped. */
function compiledBuild() {
	const m = MARK.exec("tube-ext-build:990a8c8860282cc578481e2c4db6ca8a9614b6ec22c4759168a40c5d262e85f4");
	return m && !UNSTAMPED.test(m[1]) ? m[1] : void 0;
}
// extension/src/background/history.ts
var MODULE$7 = "background/history";
var ROUTES$7 = ["POST /ext/sync/watch"];
var REAL_ROUTES$7 = ["POST /ext/sync/watch"];
var MESSAGES$7 = ["sync.watch"];
/** batches rejected with `invalid` (bug): kept for diagnostics, never resent. Local key. */
var WATCH_REJECTED_KEY = STORAGE_KEYS.watchRejected;
/** outbox cap (storage protection): past it, drops the oldest */
var OUTBOX_CAP = 2e4;
var VIDEO_ID$1 = /^[\w-]{11}$/;
var keyOf = (e) => `${e.video_id}|${e.watched_at}`;
function validate(raw) {
	const e = raw;
	if (!e || typeof e !== "object") return "event must be an object";
	if (typeof e.video_id !== "string" || !VIDEO_ID$1.test(e.video_id)) return "video_id must be an 11-character YouTube id";
	if (typeof e.watched_at !== "number" || !Number.isInteger(e.watched_at) || e.watched_at < 0) return "watched_at must be integer seconds (UTC)";
	if (e.channel_id != null && typeof e.channel_id !== "string") return "channel_id must be text or null";
	return {
		video_id: e.video_id,
		watched_at: e.watched_at,
		channel_id: e.channel_id ?? null
	};
}
/** `paired_at` (epoch ms) of the current pairing; null = not paired. Non-secret field of `STORAGE_KEYS.connection`. */
async function pairedAt() {
	const c = (await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection];
	if (!c || typeof c !== "object" || typeof c.device_id !== "string") return null;
	return typeof c.paired_at === "number" && Number.isFinite(c.paired_at) ? c.paired_at : 0;
}
async function read$1() {
	const v = (await chrome.storage.local.get(STORAGE_KEYS.watchOutbox))[STORAGE_KEYS.watchOutbox];
	return Array.isArray(v) ? v : [];
}
var write = (list) => chrome.storage.local.set({ [STORAGE_KEYS.watchOutbox]: list });
/** read-modify-write of the outbox one at a time (messages and sending compete in the same SW) */
var chain = Promise.resolve();
function locked(fn) {
	const run = chain.then(fn, fn);
	chain = run.catch(() => void 0);
	return run;
}
function createOutbox(opts) {
	const now = opts.now ?? (() => Date.now());
	let flushing = null;
	async function removeSent(batch) {
		const done = new Set(batch.map(keyOf));
		await locked(async () => write((await read$1()).filter((e) => !done.has(keyOf(e)))));
	}
	async function reject(batch, error) {
		await removeSent(batch);
		const got = await chrome.storage.local.get(WATCH_REJECTED_KEY);
		const prev = Array.isArray(got[WATCH_REJECTED_KEY]) ? got[WATCH_REJECTED_KEY] : [];
		await chrome.storage.local.set({ [WATCH_REJECTED_KEY]: [...prev, {
			at: now(),
			events: batch,
			error
		}].slice(-20) });
	}
	/** Drops the events watched before the current pairing (D1: history starts at pairing). */
	async function dropBeforePairing() {
		const since = await pairedAt();
		if (since === null) return;
		await locked(async () => {
			const list = await read$1();
			const kept = list.filter((e) => e.watched_at * 1e3 >= since);
			if (kept.length !== list.length) await write(kept);
		});
	}
	async function runFlush() {
		const out = {
			sent: 0,
			batches: 0,
			stopped: null
		};
		await dropBeforePairing();
		for (;;) {
			const batch = (await read$1()).slice(0, 500);
			if (batch.length === 0) return out;
			const res = await opts.client.request("POST /ext/sync/watch", { body: { events: batch } });
			if (res.ok) {
				await removeSent(batch);
				out.sent += batch.length;
				out.batches++;
				continue;
			}
			out.stopped = res.error.code;
			if (res.error.code === "invalid") {
				console.error("[tube] POST /ext/sync/watch rejected the batch (invalid): bug, not resent", res.error);
				await reject(batch, {
					code: res.error.code,
					message: res.error.message
				});
			}
			return out;
		}
	}
	return {
		async enqueue(raw) {
			const ev = validate(raw);
			if (typeof ev === "string") return fail("invalid", ev, { details: { field: "event" } });
			if ((await opts.client.status()).state === "unpaired") return fail("unauthorized", "not paired: watch history is not recorded", { reason: "unpaired" });
			return locked(async () => {
				const list = await read$1();
				const k = keyOf(ev);
				if (!list.some((e) => keyOf(e) === k)) {
					list.push(ev);
					await write(list.length > OUTBOX_CAP ? list.slice(-2e4) : list);
				}
				return ok({ queued: Math.min(list.length, OUTBOX_CAP) });
			});
		},
		flush() {
			if (!flushing) flushing = runFlush().finally(() => flushing = null);
			return flushing;
		},
		pending: read$1
	};
}
var CHANNEL_ID$3 = /^UC[\w-]{22}$/;
/** the probe never holds up the outbox longer than this */
var OWNER_PROBE_MS = 3e3;
/**
* Runs **in the tab's MAIN world** (`chrome.scripting.executeScript({func, args, world: 'MAIN'})`): serialized, no outer
* scope. Owner of `videoId` from the player's own response (`#movie_player.getPlayerResponse()`, then the page's
* `ytInitialPlayerResponse`), only when that response describes `videoId`. Read-only; null when in doubt.
*/
function probeWatchOwner(videoId) {
	const UC = /^UC[\w-]{22}$/;
	const pick = (resp) => {
		const d = resp?.videoDetails;
		if (!d || d.videoId !== videoId) return null;
		return typeof d.channelId === "string" && UC.test(d.channelId) ? d.channelId : null;
	};
	const sources = [() => document.getElementById("movie_player")?.getPlayerResponse?.(), () => globalThis.ytInitialPlayerResponse];
	for (const source of sources) try {
		const id = pick(source());
		if (id) return id;
	} catch {}
	return null;
}
/** Fills a missing `channel_id` from the sender tab's player; never fails the event (null stays null). */
async function withOwner(raw, sender) {
	const e = raw;
	const tabId = sender?.tab?.id;
	if (!e || typeof e !== "object" || e.channel_id != null || typeof tabId !== "number") return raw;
	if (typeof e.video_id !== "string" || !VIDEO_ID$1.test(e.video_id)) return raw;
	let timer;
	try {
		const probe = chrome.scripting.executeScript({
			target: { tabId },
			world: "MAIN",
			func: probeWatchOwner,
			args: [e.video_id]
		});
		const timeout = new Promise((r) => timer = setTimeout(() => r(null), OWNER_PROBE_MS));
		const id = (await Promise.race([probe, timeout]))?.[0]?.result;
		return typeof id === "string" && CHANNEL_ID$3.test(id) ? {
			...e,
			channel_id: id
		} : raw;
	} catch {
		return raw;
	} finally {
		clearTimeout(timer);
	}
}
var history = {
	MODULE: MODULE$7,
	ROUTES: ROUTES$7,
	REAL_ROUTES: REAL_ROUTES$7,
	MESSAGES: MESSAGES$7,
	register(ctx) {
		const box = createOutbox({
			client: ctx.client,
			now: ctx.now
		});
		ctx.router.onEnvelope("sync.watch", async (p, sender) => {
			const unpaired = (await ctx.client.status()).state === "unpaired";
			const res = await box.enqueue(unpaired ? p : await withOwner(p, sender));
			if (res.ok && res.data.queued >= 50) box.flush();
			return res;
		});
		ctx.onState(() => {
			box.flush();
		});
	}
};
// extension/src/background/library.ts
var MODULE$6 = "background/library";
var ROUTES$6 = [
	"GET /ext/library",
	"GET /ext/channels/{id}",
	"PATCH /ext/channels/{id}",
	"POST /ext/channels/follow",
	"POST /ext/folders",
	"PATCH /ext/folders/{id}",
	"POST /ext/folders/reorder",
	"POST /ext/changes/{id}/undo",
	"GET /ext/playlists",
	"POST /ext/playlists/{id}/items"
];
var REAL_ROUTES$6 = ROUTES$6;
var MESSAGES$6 = [
	"library.get",
	"channel.get",
	"channel.update",
	"channel.follow",
	"folder.create",
	"folder.update",
	"folders.reorder",
	"change.undo",
	"playlists.get",
	"playlist.add"
];
/** Limits, the same as the server's (plugin/ext/library.py). */
var LIMITS = {
	name: 200,
	reorder: 500,
	videos: 200,
	id: 200
};
var CHANNEL_ID$2 = /^UC[A-Za-z0-9_-]{22}$/;
var HANDLE = /^@[\p{L}\p{N}_.\-·]{1,100}$/u;
var VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
var ID = /^[A-Za-z0-9_-]+$/;
var Invalid = class extends Error {
	field;
	constructor(field) {
		super(`invalid ${field}`);
		this.field = field;
	}
};
/** The payload as a plain object with only `allowed` keys (anything else is invalid). */
function shape(payload, allowed) {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Invalid("payload");
	const obj = payload;
	for (const key of Object.keys(obj)) if (!allowed.includes(key)) throw new Invalid(key);
	return obj;
}
function has(obj, key) {
	return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== void 0;
}
function id(obj, key) {
	const v = obj[key];
	if (typeof v !== "string" || v.length > LIMITS.id || !ID.test(v)) throw new Invalid(key);
	return v;
}
function channelId(obj, key) {
	const v = obj[key];
	if (typeof v !== "string" || !CHANNEL_ID$2.test(v)) throw new Invalid(key);
	return v;
}
function bool(obj, key) {
	if (typeof obj[key] !== "boolean") throw new Invalid(key);
	return obj[key];
}
/** A folder id, or `null` (= no folder) when `nullable`. */
function folderRef(obj, key) {
	return obj[key] === null ? null : id(obj, key);
}
/** One rebuilder per message: returns only the known fields, or throws `Invalid`. */
var CHECK = {
	"library.get": (p) => {
		shape(p, []);
		return {};
	},
	"channel.get": (p) => {
		const v = shape(p, ["id"]).id;
		if (typeof v !== "string" || !(CHANNEL_ID$2.test(v) || HANDLE.test(v))) throw new Invalid("id");
		return { id: v };
	},
	"channel.update": (p) => {
		const o = shape(p, [
			"channel_id",
			"folder_id",
			"favorite"
		]);
		const out = { channel_id: channelId(o, "channel_id") };
		if (has(o, "folder_id") || o.folder_id === null) out.folder_id = folderRef(o, "folder_id");
		if (has(o, "favorite")) out.favorite = bool(o, "favorite");
		if (!("folder_id" in out) && !("favorite" in out)) throw new Invalid("folder_id|favorite");
		return out;
	},
	"channel.follow": (p) => {
		const o = shape(p, ["url_or_handle", "folder_id"]);
		const v = o.url_or_handle;
		if (typeof v !== "string" || !(CHANNEL_ID$2.test(v) || HANDLE.test(v))) throw new Invalid("url_or_handle");
		const out = { url_or_handle: v };
		if (has(o, "folder_id") || o.folder_id === null) out.folder_id = folderRef(o, "folder_id");
		return out;
	},
	"folder.create": (p) => {
		const o = shape(p, [
			"name",
			"parent_id",
			"channel_id"
		]);
		const name = typeof o.name === "string" ? o.name.trim() : "";
		if (!name || name.length > LIMITS.name) throw new Invalid("name");
		const out = { name };
		if (has(o, "parent_id") || o.parent_id === null) out.parent_id = folderRef(o, "parent_id");
		if (has(o, "channel_id")) out.channel_id = channelId(o, "channel_id");
		return out;
	},
	"folder.update": (p) => {
		const o = shape(p, ["folder_id", "favorite"]);
		return {
			folder_id: id(o, "folder_id"),
			favorite: bool(o, "favorite")
		};
	},
	"folders.reorder": (p) => {
		const ids = shape(p, ["ids"]).ids;
		if (!Array.isArray(ids) || ids.length === 0 || ids.length > LIMITS.reorder) throw new Invalid("ids");
		const out = ids.map((v) => id({ ids: v }, "ids"));
		if (new Set(out).size !== out.length) throw new Invalid("ids");
		return { ids: out };
	},
	"change.undo": (p) => {
		const v = shape(p, ["change_id"]).change_id;
		if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0) throw new Invalid("change_id");
		return { change_id: v };
	},
	"playlists.get": (p) => {
		const o = shape(p, ["video_id"]);
		if (!has(o, "video_id")) return {};
		if (typeof o.video_id !== "string" || !VIDEO_ID.test(o.video_id)) throw new Invalid("video_id");
		return { video_id: o.video_id };
	},
	"playlist.add": (p) => {
		const o = shape(p, ["playlist_id", "video_ids"]);
		const ids = o.video_ids;
		if (!Array.isArray(ids) || ids.length === 0 || ids.length > LIMITS.videos) throw new Invalid("video_ids");
		for (const v of ids) if (typeof v !== "string" || !VIDEO_ID.test(v)) throw new Invalid("video_ids");
		return {
			playlist_id: id(o, "playlist_id"),
			video_ids: [...ids]
		};
	}
};
/** Messages that write (the state is read again after one succeeds). */
var WRITES = /* @__PURE__ */ new Set([
	"channel.update",
	"channel.follow",
	"folder.create",
	"folder.update",
	"folders.reorder",
	"change.undo",
	"playlist.add"
]);
var FORWARD = {
	"library.get": (ctx) => ctx.client.request("GET /ext/library"),
	"channel.get": (ctx, p) => ctx.client.request("GET /ext/channels/{id}", { path: { id: p.id } }),
	"channel.update": (ctx, p) => {
		const { channel_id, ...body } = p;
		return ctx.client.request("PATCH /ext/channels/{id}", {
			path: { id: channel_id },
			body
		});
	},
	"channel.follow": (ctx, p) => ctx.client.request("POST /ext/channels/follow", { body: p }),
	"folder.create": (ctx, p) => ctx.client.request("POST /ext/folders", { body: p }),
	"folder.update": (ctx, p) => ctx.client.request("PATCH /ext/folders/{id}", {
		path: { id: p.folder_id },
		body: { favorite: p.favorite }
	}),
	"folders.reorder": (ctx, p) => ctx.client.request("POST /ext/folders/reorder", { body: { ids: p.ids } }),
	"change.undo": (ctx, p) => ctx.client.request("POST /ext/changes/{id}/undo", { path: { id: p.change_id } }),
	"playlists.get": (ctx, p) => ctx.client.request("GET /ext/playlists", { query: { video_id: p.video_id } }),
	"playlist.add": (ctx, p) => ctx.client.request("POST /ext/playlists/{id}/items", {
		path: { id: p.playlist_id },
		body: { video_ids: p.video_ids }
	})
};
function createLibraryModule() {
	return {
		MODULE: MODULE$6,
		ROUTES: ROUTES$6,
		REAL_ROUTES: REAL_ROUTES$6,
		MESSAGES: MESSAGES$6,
		register(ctx) {
			for (const type of MESSAGES$6) ctx.router.onEnvelope(type, async (payload, sender) => {
				if (!senderAllowed(sender)) return fail("origin_forbidden", `${type}: not from this extension's popup or a YouTube page`, { reason: "sender" });
				let clean;
				try {
					clean = CHECK[type](payload);
				} catch (e) {
					const field = e instanceof Invalid ? e.field : "payload";
					return fail("invalid", `${type}: invalid ${field}`, { details: { field } });
				}
				const forward = FORWARD[type];
				const res = await forward(ctx, clean);
				if (res.ok && WRITES.has(type)) ctx.refreshState().catch(() => void 0);
				return res;
			});
		}
	};
}
var library = createLibraryModule();
// extension/src/lib/package-files.ts
/** The single-use invitation (plugin/core/ext_invite.py `INVITE_NAME`). */
var INVITE_FILE = `${PLUGIN_ID}-invite.json`;
// extension/src/lib/ports.ts
/** `true` only for an integer that is one of `EXT_PORTS`. */
function isExtPort(v) {
	return typeof v === "number" && Number.isInteger(v) && EXT_PORTS.includes(v);
}
// extension/src/lib/invite.ts
var TICKET = /^inv_[A-Za-z0-9_-]{43}$/;
var LOOPBACK = /^http:\/\/127\.0\.0\.1:(\d{2,5})$/;
/**
* The only Hermes address an invitation may carry: loopback with a port of `EXT_PORTS` (`null` = look on this
* computer). Never another computer's address: the invitation travels inside the folder, which only this computer uses.
*/
function inviteAddress(raw) {
	if (raw === null || raw === void 0) return null;
	if (typeof raw !== "string") return void 0;
	const local = LOOPBACK.exec(raw);
	if (!local) return void 0;
	return isExtPort(Number(local[1])) ? raw : void 0;
}
/** The invitation file's content when it has the expected shape; `null` otherwise. */
function parseInvite(raw) {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const o = raw;
	if (o.kind !== "extension-invite" || o.v !== 1) return null;
	if (typeof o.invite !== "string" || !TICKET.test(o.invite)) return null;
	if (typeof o.expires_at !== "number" || !Number.isFinite(o.expires_at)) return null;
	const address = inviteAddress(o.address);
	if (address === void 0) return null;
	return {
		invite: o.invite,
		address,
		expires_at: o.expires_at
	};
}
/** Reads the invitation from this extension's own package; `null` when there is none (a build without one). */
async function readPackagedInvite(fetchImpl = (i, init) => globalThis.fetch(i, init)) {
	try {
		const res = await fetchImpl(chrome.runtime.getURL(INVITE_FILE), { cache: "no-store" });
		if (!res.ok) return null;
		return parseInvite(await res.json());
	} catch {
		return null;
	}
}
/** First 16 hex digits of sha256(ticket): enough to recognize it again, useless to use it. */
async function inviteId(ticket) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ticket));
	return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
// extension/src/background/pairing.ts
var MODULE$5 = "background/pairing";
var ROUTES$5 = [
	"POST /pair/complete",
	"POST /pair/invite",
	"POST /ext/unpair"
];
var REAL_ROUTES$5 = ROUTES$5;
var MESSAGES$5 = [
	"pair.submit",
	"pair.invite",
	"pair.unpair"
];
/** Outcomes after which the same invitation is never sent again. */
var FINAL_OUTCOMES = [
	"paired",
	"refused",
	"expired"
];
/**
* The longest one invitation attempt may take before it ends as `unreachable` (`timeout`). Each network step has its
* own limit (`lib/client`) and so does the token store (`lib/token-store`); this one ends an attempt held by anything
* else, well before Chrome gives up on the event that asked for it (5 minutes).
*/
var INVITE_DEADLINE_MS = 6e4;
/** `{device_name, paired_at}` of the current pairing (the popup shows the name). */
var PAIR_INFO_KEY = STORAGE_KEYS.pairInfo;
/** Port chosen in the popup's "advanced" section (absent = automatic discovery). */
var PAIR_PORT_KEY = STORAGE_KEYS.pairPort;
/** The server truncates the name to 80. */
var NAME_MAX = 80;
/** Only the digits 0–9 of the text (pasting "481-516", "481 516", "Code: 481516"), at most 6. */
function normalizeCode(raw) {
	return (raw ?? "").replace(/[^0-9]/g, "").slice(0, 6);
}
/** "Chrome — macOS": the name Hermes shows in the device list. Nothing that identifies the person. */
function deviceName(nav = globalThis.navigator ?? {}) {
	const ua = nav.userAgent ?? "";
	const browser = nav.brave ? "Brave" : / Edg\//.test(ua) ? "Edge" : / OPR\//.test(ua) ? "Opera" : / Vivaldi\//.test(ua) ? "Vivaldi" : "Chrome";
	const os = /CrOS/.test(ua) ? "ChromeOS" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : null;
	return os ? `${browser} — ${os}` : browser;
}
/**
* The reason code of an error inside the extension: `internal` and the error's name (`internal:TimeoutError`), never
* its message.
*/
function internalReason(e) {
	const name = e !== null && typeof e === "object" ? e.name : void 0;
	return typeof name === "string" && /^[A-Za-z]{1,40}$/.test(name) ? `internal:${name}` : "internal";
}
/** The stored pairing, token included (the token is joined from the extension's own store, never from storage.local). */
async function storedConnection() {
	return chromeConnectionStore().load();
}
/** Acceptable port in "advanced" (the same predicate as `parseAddress`: a port of `EXT_PORTS`). */
function isValidPort(v) {
	return isExtPort(v);
}
async function ensureStateAlarm() {
	const period = 30 / 60;
	const existing = await chrome.alarms.get(ALARMS.state);
	if (!existing || existing.periodInMinutes !== period) await chrome.alarms.create(ALARMS.state, {
		periodInMinutes: period,
		delayInMinutes: period
	});
}
function createPairing(opts = {}) {
	const delay = opts.firstSyncDelayMs ?? 1500;
	const nameOf = opts.deviceName ?? (() => deviceName());
	const clientFor = opts.clientFor ?? ((ports, host) => new ExtClient({
		ports,
		host
	}));
	const previousClient = opts.previousClient ?? ((conn) => new ExtClient({ store: memoryConnectionStore(conn) }));
	const readInvite = opts.readInvite ?? (() => readPackagedInvite());
	async function afterPair(ctx, before, res, name) {
		if (!res.ok) return res;
		const info = {
			device_name: name,
			paired_at: ctx.now()
		};
		await chrome.storage.local.set({ [PAIR_INFO_KEY]: info });
		await ensureStateAlarm();
		firstSync(ctx);
		const after = await storedConnection();
		if (before && before.token !== after?.token) revokePrevious(before);
		return res;
	}
	/** The pairing this browser had before the new one: revoked in Hermes (best effort, never awaited by the pairing). */
	function revokePrevious(old) {
		(async () => {
			const res = await previousClient(old).request("POST /ext/unpair");
			if (!res.ok) console.warn("[tube] the previous pairing was not revoked:", res.error.code);
		})().catch(() => void 0);
	}
	/**
	* The invitation in this extension's package, exchanged once for a pairing (no code). Not sent again once it paired,
	* was refused or expired (`STORAGE_KEYS.invite`); one that found nobody is tried again later (the popup opening,
	* the service worker starting) until it expires. Runs one at a time.
	* A pairing this browser kept (Chrome keeps an unpacked extension's storage for the same folder until the extension
	* is removed, so an earlier install's pairing may still be there) does not block it: kept while Hermes accepts it,
	* replaced by the invitation when Hermes refuses it.
	* Every attempt ends with an outcome, recorded when the invitation is known: an error inside the extension, or a step
	* that never answers (`INVITE_DEADLINE_MS`), ends as `unreachable` with a reason code, and the next try runs a new
	* attempt instead of waiting on that one.
	*/
	let inviting = null;
	function runInvite(ctx) {
		if (inviting) return inviting;
		const attempt = {
			id: null,
			over: false
		};
		let timer;
		const deadline = new Promise((resolve) => {
			timer = setTimeout(() => resolve(giveUp(ctx, attempt, "timeout", false)), INVITE_DEADLINE_MS);
		});
		const run = exchangeInvite(ctx, attempt).catch((e) => giveUp(ctx, attempt, internalReason(e), true));
		const current = Promise.race([run, deadline]).finally(() => {
			clearTimeout(timer);
			attempt.over = true;
			if (inviting === current) inviting = null;
		});
		inviting = current;
		return current;
	}
	/** The outcome of this attempt, recorded under the invitation's id (never once the attempt is over). */
	async function recordOutcome(ctx, attempt, outcome, reason) {
		if (attempt.id !== null && !attempt.over) {
			const rec = {
				id: attempt.id,
				outcome,
				...reason ? { reason } : {},
				at: ctx.now()
			};
			await chrome.storage.local.set({ [STORAGE_KEYS.invite]: rec });
		}
		return {
			outcome,
			reason
		};
	}
	/** The attempt failed inside the extension or ran out of time: `unreachable`, logged with its code and recorded. */
	async function giveUp(ctx, attempt, reason, wait) {
		console.warn("[tube] the invitation did not reach Hermes:", reason);
		const write = recordOutcome(ctx, attempt, "unreachable", reason).catch(() => void 0);
		if (wait) await write;
		return {
			outcome: "unreachable",
			reason
		};
	}
	async function exchangeInvite(ctx, attempt) {
		const file = await readInvite();
		if (!file) return { outcome: "none" };
		const id = await inviteId(file.invite);
		attempt.id = id;
		const before = (await chrome.storage.local.get(STORAGE_KEYS.invite))[STORAGE_KEYS.invite];
		if (before?.id === id && FINAL_OUTCOMES.includes(before.outcome)) return {
			outcome: before.outcome,
			reason: before.reason
		};
		const record = (outcome, reason) => recordOutcome(ctx, attempt, outcome, reason);
		if (file.expires_at * 1e3 <= ctx.now()) return record("expired", "expired");
		let kept = await storedConnection();
		if (kept) {
			const verdict = await keptPairing(ctx);
			if (verdict === "keep") return { outcome: "none" };
			if (verdict === "gone") kept = null;
			else await dropLeftovers();
		}
		const name = nameOf().slice(0, NAME_MAX);
		const res = await ctx.client.pairInvite(file.address, file.invite, name);
		if (res.ok) {
			await afterPair(ctx, null, res, name);
			return record("paired");
		}
		if (res.error.code === "invite_refused") return record("refused", res.error.reason ?? "unknown");
		console.warn("[tube] the invitation did not reach Hermes:", res.error.code);
		return record("unreachable", res.error.reason ?? res.error.code);
	}
	/**
	* Does Hermes still accept the pairing this browser kept? One state read (the token goes only to a port that proves
	* it knows it). `refused`: unknown or revoked token, or no port proves it; `gone`: erased meanwhile; anything else
	* (Hermes closed, slow) keeps it.
	*/
	async function keptPairing(ctx) {
		const res = await ctx.refreshState();
		if (res.ok || res.error.code !== "unauthorized") return "keep";
		return res.error.reason === "unpaired" ? "gone" : "refused";
	}
	/** Everything in chrome.storage.local but the connection and the invitation's record (the rest is per pairing). */
	async function dropLeftovers() {
		const all = await chrome.storage.local.get(null);
		const stale = Object.keys(all).filter((k) => k !== STORAGE_KEYS.connection && k !== STORAGE_KEYS.invite);
		if (stale.length) await chrome.storage.local.remove(stale);
	}
	function firstSync(ctx) {
		setTimeout(() => {
			ctx.router.dispatch({
				type: "sync.now",
				payload: { trigger: "pair" }
			}).then((res) => {
				if (!res.ok) console.warn("[tube] first sync did not start:", res.error.code);
			});
		}, delay);
	}
	return {
		MODULE: MODULE$5,
		ROUTES: ROUTES$5,
		REAL_ROUTES: REAL_ROUTES$5,
		MESSAGES: MESSAGES$5,
		register(ctx) {
			ctx.router.onEnvelope("pair.submit", async (p) => {
				const code = normalizeCode(String(p?.code ?? ""));
				if (code.length !== 6) return fail("invalid", "pairing code must have 6 digits", { details: { field: "code" } });
				const port = p?.port ?? null;
				if (port !== null && !isValidPort(port)) return fail("invalid", "port must be one of EXT_PORTS", { details: { field: "port" } });
				const host = p?.host ?? null;
				if (host !== null && (port === null || typeof host !== "string" || !isPrivateIPv4(host))) return fail("invalid", "host must be a private IPv4 address, with a port", { details: { field: "host" } });
				const name = (String(p?.name ?? "").trim() || nameOf()).slice(0, NAME_MAX);
				if (port === null || host !== null) await chrome.storage.local.remove(PAIR_PORT_KEY);
				else await chrome.storage.local.set({ [PAIR_PORT_KEY]: port });
				const client = port === null ? ctx.client : host !== null ? clientFor([port], host) : clientFor([port]);
				return afterPair(ctx, await storedConnection(), await client.pair(code, name), name);
			});
			ctx.router.onEnvelope("pair.invite", async () => ok(await runInvite(ctx)));
			if (opts.autoInvite !== false) {
				const auto = () => void runInvite(ctx).catch(() => void 0);
				chrome.runtime.onInstalled?.addListener((details) => {
					if (details?.reason === "install" || details?.reason === "update") auto();
				});
				chrome.runtime.onStartup?.addListener(auto);
			}
			ctx.router.on("pair.unpair", async () => {
				const st = await ctx.client.unpair();
				await Promise.all([chrome.alarms.clear(ALARMS.state), chrome.alarms.clear(ALARMS.sync)]);
				await chrome.storage.local.clear();
				return st;
			});
		}
	};
}
var pairing = /* @__PURE__ */ createPairing();
// extension/src/lib/bar.ts
/** Defaults of `BrowserPrefs`: what an `ExtState` without `prefs` (an older plugin) means. */
var BROWSER_PREFS_DEFAULTS = {
	bar_position: "left",
	only_favorites: false,
	home_enabled: false,
	home_replaces_youtube: false,
	updated_at: null
};
/** Message type the service worker sends to the tab for the shortcut (outside `ExtTabCommands`: it has no reply). */
var BAR_TOGGLE_MESSAGE = "bar.toggle";
/** The three positions, in the order the settings show them. */
var BAR_POSITIONS = [
	"left",
	"right",
	"off"
];
var isBarPosition = (v) => typeof v === "string" && BAR_POSITIONS.includes(v);
var BOOL_KEYS = [
	"only_favorites",
	"home_enabled",
	"home_replaces_youtube"
];
/** Untrusted preferences (cache, server, older plugin) → always a full `BrowserPrefs`; anything odd = the default. */
function normalizePrefs(raw) {
	const r = raw && typeof raw === "object" ? raw : {};
	const out = { ...BROWSER_PREFS_DEFAULTS };
	if (isBarPosition(r.bar_position)) out.bar_position = r.bar_position;
	for (const k of BOOL_KEYS) if (typeof r[k] === "boolean") out[k] = r[k];
	out.updated_at = typeof r.updated_at === "number" && Number.isFinite(r.updated_at) ? r.updated_at : null;
	return out;
}
function samePrefs(a, b) {
	return a.bar_position === b.bar_position && BOOL_KEYS.every((k) => a[k] === b[k]) && a.updated_at === b.updated_at;
}
/** Only the known keys with the right type; `null` when nothing valid is left. */
function cleanPrefsPatch(raw) {
	const r = raw && typeof raw === "object" ? raw : {};
	const out = {};
	if (isBarPosition(r.bar_position)) out.bar_position = r.bar_position;
	for (const k of BOOL_KEYS) if (typeof r[k] === "boolean") out[k] = r[k];
	return Object.keys(out).length ? out : null;
}
// extension/src/background/prefs.ts
var MODULE$4 = "background/prefs";
var ROUTES$4 = ["GET /ext/prefs", "PATCH /ext/prefs"];
var REAL_ROUTES$4 = ROUTES$4;
var MESSAGES$4 = ["prefs.get", "prefs.set"];
var YOUTUBE = /^https:\/\/www\.youtube\.com\//;
/**
* Puts `prefs` into the cached `ExtState` (only when paired and different). Writing the cache is what reaches every
* tab: the content scripts listen to it.
*/
async function cachePrefs(ctx, prefs) {
	const cached = await ctx.getState();
	if (!cached?.state) return;
	if (cached.state.prefs && samePrefs(normalizePrefs(cached.state.prefs), prefs)) return;
	const next = {
		...cached,
		state: {
			...cached.state,
			prefs
		}
	};
	await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: next });
}
async function fetchPrefs(ctx) {
	const res = await ctx.client.request("GET /ext/prefs");
	if (!res.ok) return res;
	const prefs = normalizePrefs(res.data);
	await cachePrefs(ctx, prefs);
	return ok(prefs);
}
function createPrefsModule() {
	return {
		MODULE: MODULE$4,
		ROUTES: ROUTES$4,
		REAL_ROUTES: REAL_ROUTES$4,
		MESSAGES: MESSAGES$4,
		register(ctx) {
			/** prefs written by this browser and not yet in a state from the server (a plugin whose state has no prefs) */
			let written = null;
			const forbidden = (type) => fail("origin_forbidden", `${type}: not from this extension's popup or a YouTube page`, { reason: "sender" });
			ctx.router.onEnvelope("prefs.get", async (p, sender) => {
				if (!senderAllowed(sender)) return forbidden("prefs.get");
				if (p?.refresh) return fetchPrefs(ctx);
				return ok(normalizePrefs((await ctx.getState())?.state.prefs));
			});
			ctx.router.onEnvelope("prefs.set", async (p, sender) => {
				if (!senderAllowed(sender)) return forbidden("prefs.set");
				const body = cleanPrefsPatch(p);
				if (!body) return fail("invalid", "no known preference in the request", { details: { field: "bar_position|only_favorites|home_enabled|home_replaces_youtube" } });
				const res = await ctx.client.request("PATCH /ext/prefs", { body });
				if (!res.ok) return res;
				const prefs = normalizePrefs(res.data);
				written = prefs;
				await cachePrefs(ctx, prefs);
				ctx.refreshState().catch(() => void 0);
				return ok(prefs);
			});
			ctx.onState(async (state) => {
				if (!written) return;
				if (state.prefs) {
					written = null;
					return;
				}
				await cachePrefs(ctx, written);
			});
			let lastCheck = -Infinity;
			const checkTab = async (tab) => {
				if (!tab?.url || !YOUTUBE.test(tab.url)) return;
				const t = Date.now();
				if (t - lastCheck < 5e3) return;
				lastCheck = t;
				if (!(await ctx.getState())?.state) {
					lastCheck = -Infinity;
					return;
				}
				await fetchPrefs(ctx);
			};
			const quietly = (p) => void p.catch(() => void 0);
			chrome.tabs?.onActivated?.addListener((info) => quietly(chrome.tabs.get(info.tabId).then(checkTab)));
			chrome.windows?.onFocusChanged?.addListener((windowId) => {
				if (windowId === chrome.windows.WINDOW_ID_NONE) return;
				quietly(chrome.tabs.query({
					active: true,
					windowId
				}).then((tabs) => checkTab(tabs[0])));
			});
			chrome.commands?.onCommand?.addListener((command, tab) => {
				if (command !== "toggle-bar") return;
				quietly((async () => {
					const target = tab?.id !== void 0 ? tab : (await chrome.tabs.query({
						active: true,
						currentWindow: true
					}))[0];
					if (target?.id === void 0 || target.url !== void 0 && !YOUTUBE.test(target.url)) return;
					await chrome.tabs.sendMessage(target.id, { type: BAR_TOGGLE_MESSAGE });
				})());
			});
		}
	};
}
var prefs = createPrefsModule();
// extension/src/lib/queue-release.ts
var QUEUE_WAITING_KEY = "queue_waiting";
var QUEUE_RELEASE_KEY = "queue_release";
var QUEUE_SNOOZE_KEY = "queue_snooze";
function area() {
	return (globalThis.chrome?.storage)?.session ?? null;
}
var idList = (v) => Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x.length > 0 && x.length <= 200))].slice(0, 400) : [];
var ACTIONS$1 = ["unsubscribe", "resubscribe"];
var text = (v) => typeof v === "string" && v.length > 0 && v.length <= 200;
/** Same id, same channel, same action: what the executor got is what the person released. */
var sameItem = (a, b) => a.id === b.id && a.channel_id === b.channel_id && a.action === b.action;
/** Released entries still valid at `now` (known fields only; expired, future or malformed ones dropped). */
function liveItems(v, now) {
	const out = /* @__PURE__ */ new Map();
	for (const raw of Array.isArray(v) ? v : []) {
		const r = raw;
		if (!r || typeof r !== "object" || !text(r.id) || !text(r.channel_id)) continue;
		if (!ACTIONS$1.includes(r.action)) continue;
		const at = Number(r.at);
		if (!Number.isFinite(at) || now - at > 72e5 || at - now > 6e4 || out.has(r.id)) continue;
		out.set(r.id, {
			id: r.id,
			channel_id: r.channel_id,
			action: r.action,
			at
		});
	}
	return [...out.values()].slice(-400);
}
async function read(key) {
	const s = area();
	if (!s) return null;
	const v = (await s.get(key))[key];
	return v && typeof v === "object" ? v : null;
}
async function writeWaiting(w) {
	const s = area();
	if (!s) return;
	if (w && w.items.length) await s.set({ [QUEUE_WAITING_KEY]: w });
	else await s.remove(QUEUE_WAITING_KEY);
}
/** Current release; `null` when absent, empty or expired. */
async function readRelease(now = Date.now()) {
	const items = liveItems((await read(QUEUE_RELEASE_KEY))?.items, now);
	return items.length ? { items } : null;
}
/** The executor took (or skipped) this id: the same click never releases it again. */
async function consumeRelease(id) {
	const s = area();
	if (!s) return;
	const r = await read(QUEUE_RELEASE_KEY);
	if (!r) return;
	const items = liveItems(r.items, Date.now()).filter((x) => x.id !== id);
	if (items.length) await s.set({ [QUEUE_RELEASE_KEY]: { items } });
	else await s.remove(QUEUE_RELEASE_KEY);
}
async function readSnooze() {
	return idList((await read(QUEUE_SNOOZE_KEY))?.ids);
}
/** Items that still need a click (not released as they are now, not snoozed). */
function unreleased(w, release, snoozed = []) {
	const released = new Map((release?.items ?? []).map((i) => [i.id, i]));
	const skip = new Set(snoozed);
	return (w?.items ?? []).filter((i) => {
		const r = released.get(i.id);
		return !skip.has(i.id) && !(r && sameItem(r, i));
	});
}
// extension/src/background/queue.ts
var MODULE$3 = "background/queue";
var ROUTES$3 = ["GET /ext/queue", "POST /ext/queue/{id}/result"];
var REAL_ROUTES$3 = ["GET /ext/queue", "POST /ext/queue/{id}/result"];
/**
* No message orders an execution: only the server queue. The two from the popup only **stop** (`queue.stop`) or
* **release** the queue and ask for a new `ExtState` (`queue.resume`) — what runs afterwards still comes from `GET /ext/queue`.
*/
var MESSAGES$3 = ["queue.stop", "queue.resume"];
/**
* Keys in chrome.storage.local (`STORAGE_KEYS.queueRun/queueCtl/queueLedger`).
* - `queue_run`: `QueueProgress` (progress for the popup + item in progress for the SW's rebirth).
* - `queue_ctl`: `{stopped, by, at}` — "Stop" (popup/notice). It only **stops**; never orders anything to run.
* - `queue_ledger`: items already started (`LedgerEntry`), never executed again.
*/
var QUEUE_RUN_KEY = STORAGE_KEYS.queueRun;
var QUEUE_CTL_KEY = STORAGE_KEYS.queueCtl;
var QUEUE_LEDGER_KEY = STORAGE_KEYS.queueLedger;
var PAUSE_MIN_MS = 3e3;
var HOLD_MS = {
	logged_out: 36e5,
	challenge: 216e5,
	failures: 18e5,
	cap: 3e5
};
/** how many items the ledger keeps (the oldest drop out; the server will already have them as done/failed) */
var LEDGER_MAX = 300;
var TAB_LOAD_TIMEOUT_MS$1 = 45e3;
/** the content script is not listening yet ("Receiving end does not exist"): retry up to this */
var READY_TIMEOUT_MS$1 = 2e4;
var READY_RETRY_MS$1 = 300;
/** cap for the whole command on the page (the content script has per-step deadlines, much shorter) */
var EXECUTE_TIMEOUT_MS = 12e4;
var KEEPALIVE_MS$1 = 2e4;
var YT = "https://www.youtube.com";
var CHANNEL_ID$1 = /^UC[\w-]{22}$/;
var ACTIONS = ["unsubscribe", "resubscribe"];
/** Short, stable reasons (they go in the `error` of `POST …/result`). `done` notes: `not_subscribed`, `already_subscribed`. */
var QUEUE_REASONS = [
	"not_subscribed",
	"already_subscribed",
	"button_not_found",
	"confirm_not_found",
	"state_unchanged",
	"wrong_channel",
	"logged_out",
	"challenge",
	"timeout",
	"stopped",
	"interrupted",
	"tab_closed",
	"invalid_item",
	"page_error"
];
var DONE_NOTES = ["not_subscribed", "already_subscribed"];
var channelPageUrl = (channelId) => `${YT}/channel/${channelId}`;
/** "Stop" (popup or in-page notice): the queue stops after the click in progress and does not restart on its own. */
async function requestQueueStop(by) {
	const ctl = {
		stopped: true,
		by,
		at: Date.now()
	};
	await chrome.storage.local.set({ [QUEUE_CTL_KEY]: ctl });
}
/** Resume after "Stop" (popup). Also releases a held queue (logged out, failures, cap). */
async function resumeQueue() {
	await chrome.storage.local.remove(QUEUE_CTL_KEY);
	const run = await readProgress();
	if (run && run.state !== "running") await writeProgress({
		...run,
		state: "idle",
		hold_reason: null,
		hold_until: null,
		consecutive_failures: 0
	});
}
async function readCtl() {
	const ctl = (await chrome.storage.local.get(QUEUE_CTL_KEY))[QUEUE_CTL_KEY];
	return ctl?.stopped ? ctl : null;
}
async function readProgress() {
	const v = (await chrome.storage.local.get(QUEUE_RUN_KEY))[QUEUE_RUN_KEY];
	return v && typeof v === "object" ? v : null;
}
function messageFor$1(p) {
	const channel = p.channel_title || p.channel_id || "";
	if (p.state === "running") {
		if (!p.action || p.index === 0) return t("queue", "status_starting");
		return t("queue", `progress_${p.action}`, {
			index: p.index,
			total: Math.max(p.total, p.index),
			channel
		});
	}
	if (p.state === "stopped") return t("queue", "status_stopped");
	if (p.state === "paused" && p.hold_reason) return t("queue", `status_paused_${p.hold_reason}`, { count: 20 });
	return t("queue", "status_idle", {
		done: p.done,
		failed: p.failed
	});
}
async function writeProgress(p) {
	const full = {
		...p,
		message: messageFor$1(p)
	};
	await chrome.storage.local.set({ [QUEUE_RUN_KEY]: full });
	return full;
}
function emptyProgress(now) {
	return {
		state: "idle",
		action: null,
		index: 0,
		total: 0,
		channel_id: null,
		channel_title: null,
		done: 0,
		failed: 0,
		last: null,
		consecutive_failures: 0,
		hold_reason: null,
		hold_until: null,
		started_at: null,
		updated_at: now,
		tab_id: null,
		origin_tab_id: null,
		current: null
	};
}
async function readLedger() {
	const v = (await chrome.storage.local.get(QUEUE_LEDGER_KEY))[QUEUE_LEDGER_KEY];
	return v && typeof v === "object" ? v : {};
}
async function writeLedgerEntry(id, entry) {
	const led = await readLedger();
	led[id] = entry;
	const ids = Object.keys(led);
	if (ids.length > LEDGER_MAX) {
		ids.sort((a, b) => led[a].at - led[b].at);
		for (const old of ids.slice(0, ids.length - LEDGER_MAX)) delete led[old];
	}
	await chrome.storage.local.set({ [QUEUE_LEDGER_KEY]: led });
}
/** Executable item: only `approved`, with human approval, a valid channel and action. */
function validItem(raw) {
	const it = raw;
	if (!it || typeof it !== "object") return null;
	if (typeof it.id !== "string" || !it.id || it.id.length > 200) return null;
	if (it.status !== "approved") return null;
	if (typeof it.approved_via !== "string" || !it.approved_via) return null;
	if (typeof it.approved_at !== "number" || !(it.approved_at > 0)) return null;
	if (typeof it.channel_id !== "string" || !CHANNEL_ID$1.test(it.channel_id)) return null;
	if (!ACTIONS.includes(it.action)) return null;
	return it;
}
function channelOf(view, channelId) {
	const ch = (view?.channels)?.[channelId];
	return ch && typeof ch === "object" ? ch : null;
}
/** The item the server delivered, if executable. */
function pickItem(view) {
	const v = view;
	const it = validItem(Array.isArray(v?.items) ? v.items[0] : void 0);
	return it ? {
		item: it,
		channel: channelOf(v, it.channel_id)
	} : null;
}
/** The listing for the "Run now" prompt (`GET /ext/queue?peek=1`): executable items only, at most `WAITING_MAX`. */
function waitingItems(view) {
	const v = view;
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const raw of Array.isArray(v?.items) ? v.items : []) {
		const it = validItem(raw);
		if (!it || seen.has(it.id)) continue;
		seen.add(it.id);
		out.push({
			id: it.id,
			channel_id: it.channel_id,
			channel_title: titleOf(channelOf(v, it.channel_id)),
			action: it.action
		});
		if (out.length >= 100) break;
	}
	return out;
}
/** Toolbar badge: how many approved items wait for "Run now" (empty = none). Never throws. */
async function setBadge(count) {
	const action = globalThis.chrome?.action;
	if (!action?.setBadgeText) return;
	try {
		await action.setBadgeText({ text: count > 0 ? String(Math.min(count, 999)) : "" });
		if (count > 0) await action.setBadgeBackgroundColor?.({ color: "#b45309" });
	} catch {}
}
/** Content script response → stable result. When in doubt, `failed/page_error` (never `done` without certainty). */
function normalizeResult(res) {
	const r = res;
	const err = typeof r?.error === "string" ? r.error : r?.error === null || r?.error === void 0 ? null : void 0;
	if (r?.status === "done" && (err === null || DONE_NOTES.includes(err))) return {
		status: "done",
		error: err ?? null
	};
	if (r?.status === "failed" && typeof err === "string" && QUEUE_REASONS.includes(err)) return {
		status: "failed",
		error: err
	};
	return {
		status: "failed",
		error: "page_error"
	};
}
var titleOf = (c) => typeof c?.title === "string" ? c.title.slice(0, 200) : null;
async function originTab$1() {
	try {
		const [tab] = await chrome.tabs.query({
			active: true,
			lastFocusedWindow: true
		});
		return tab?.id != null ? {
			tabId: tab.id,
			windowId: tab.windowId ?? -1
		} : null;
	} catch {
		return null;
	}
}
/** **Visible** tab (Chrome does not render a background tab), in the origin's window, next to it. */
async function createVisibleTab(origin) {
	if (origin && origin.windowId >= 0) try {
		return await chrome.tabs.create({
			url: "about:blank",
			active: true,
			windowId: origin.windowId,
			openerTabId: origin.tabId
		});
	} catch {}
	return chrome.tabs.create({
		url: "about:blank",
		active: true
	});
}
/** Closes the queue tab; if it was in view (or the user closed it), returns focus to the origin. Never throws. */
async function closeAndRestore$1(tabId, originId, closedByUser) {
	let wasActive = closedByUser;
	if (tabId !== null && !closedByUser) wasActive = (await chrome.tabs.get(tabId).catch(() => null))?.active === true;
	if (originId !== null && wasActive) await chrome.tabs.update(originId, { active: true }).catch(() => void 0);
	if (tabId !== null && !closedByUser) await chrome.tabs.remove(tabId).catch(() => void 0);
}
var isSignin = (url) => /^https:\/\/accounts\.google\.com\//.test(url) || /\/(ServiceLogin|signin)\b/.test(url);
var isChallenge = (url) => /^https:\/\/(www\.)?google\.[a-z.]+\/sorry\//.test(url) || /^https:\/\/www\.youtube\.com\/sorry\b/.test(url) || /^https:\/\/consent\./.test(url);
/** true = loaded a page (≠ the previous one); false = deadline. */
function waitTabLoaded(tabId, prevUrl, timeoutMs) {
	return new Promise((resolve) => {
		let done = false;
		const finish = (v) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			clearInterval(poll);
			chrome.tabs.onUpdated.removeListener(onUpdated);
			resolve(v);
		};
		const good = (tab) => tab?.status === "complete" && typeof tab.url === "string" && /^https?:\/\//.test(tab.url) && tab.url !== prevUrl;
		const onUpdated = (id, info, tab) => {
			if (id === tabId && info.status === "complete" && typeof tab?.url === "string" && /^https?:\/\//.test(tab.url)) finish(true);
		};
		const check = () => void chrome.tabs.get(tabId).then((tab) => good(tab) && finish(true)).catch(() => void 0);
		const timer = setTimeout(() => finish(false), timeoutMs);
		const poll = setInterval(check, 500);
		chrome.tabs.onUpdated.addListener(onUpdated);
		check();
	});
}
function createQueueModule(opts = {}) {
	const random = opts.random ?? Math.random;
	const busy = /* @__PURE__ */ new Set();
	const track = (p) => {
		busy.add(p);
		p.finally(() => busy.delete(p)).catch(() => void 0);
		return p;
	};
	let round = null;
	let flushing = null;
	let recovered = Promise.resolve();
	/** "Stop" arrived in this SW lifetime (wakes the pause) */
	const stopWaiters = /* @__PURE__ */ new Set();
	const sleep = opts.sleep ?? ((ms) => new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			stopWaiters.delete(done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		stopWaiters.add(done);
	}));
	function register(ctx) {
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area === "session" && "queue_release" in changes && changes["queue_release"].newValue) {
				ctx.refreshState();
				return;
			}
			if (area !== "local" || !(QUEUE_CTL_KEY in changes)) return;
			if (changes[QUEUE_CTL_KEY].newValue?.stopped) for (const wake of [...stopWaiters]) wake();
		});
		ctx.onState((state) => {
			track(onState(ctx, state));
		});
		ctx.router.on("queue.stop", async () => {
			await requestQueueStop("popup");
			return readProgress();
		});
		ctx.router.on("queue.resume", async () => {
			await resumeQueue();
			ctx.refreshState();
			return readProgress();
		});
		recovered = track(recover(ctx));
	}
	async function report(ctx, id, result) {
		const res = await ctx.client.request("POST /ext/queue/{id}/result", {
			path: { id },
			body: {
				status: result.status,
				error: result.error
			}
		});
		if (res.ok) return "ok";
		if (res.error.code === "conflict" || res.error.code === "not_found") return "gone";
		return "error";
	}
	/** reports whatever is left unanswered by the server (once each); false = server still down */
	function flushReports(ctx) {
		if (flushing) return flushing;
		flushing = (async () => {
			const led = await readLedger();
			for (const [id, e] of Object.entries(led)) {
				if (e.reported || e.status === "skipped") continue;
				if (await report(ctx, id, {
					status: e.status,
					error: e.error
				}) === "error") return false;
				await writeLedgerEntry(id, {
					...e,
					reported: true
				});
			}
			return true;
		})().finally(() => flushing = null);
		return flushing;
	}
	async function recover(ctx) {
		try {
			const run = await readProgress();
			if (!run) return;
			const cur = run.current;
			if (cur && typeof cur.queue_id === "string" && cur.queue_id) {
				if (!(await readLedger())[cur.queue_id]) {
					const result = cur.phase === "finished" && cur.result ? normalizeResult(cur.result) : {
						status: "failed",
						error: "interrupted"
					};
					await writeLedgerEntry(cur.queue_id, {
						status: result.status,
						error: result.error,
						reported: false,
						at: ctx.now()
					});
				}
			}
			const tabId = typeof run.tab_id === "number" ? run.tab_id : null;
			const originId = typeof run.origin_tab_id === "number" ? run.origin_tab_id : null;
			if (tabId !== null) await closeAndRestore$1(tabId, originId, false);
			const state = await readCtl() ? "stopped" : run.hold_until && run.hold_until > ctx.now() ? "paused" : "idle";
			const interrupted = run.state === "running" || Boolean(cur) || tabId !== null;
			const next = {
				...emptyProgress(ctx.now()),
				...run,
				state,
				current: null,
				tab_id: null
			};
			const same = Object.keys(next).every((k) => k in run) && run.state === state && !run.current && run.tab_id == null;
			if (interrupted) await writeProgress({
				...next,
				updated_at: ctx.now()
			});
			else if (!same) await writeProgress(next);
			if (cur) await flushReports(ctx);
		} catch (e) {
			console.warn("[tube] queue: recovery failed", errorMessage(e));
		}
	}
	async function onState(ctx, state) {
		await recovered;
		if (round) return;
		if (!await flushReports(ctx)) return;
		if (!(typeof state?.queue_pending === "number" && state.queue_pending > 0)) {
			if (!round) await announce(ctx, []);
			return;
		}
		if (round) return;
		round = (async () => {
			const release = await readRelease(ctx.now());
			if (release) await runRound(ctx, state, release);
			await announce(ctx);
		})().finally(() => round = null);
		await round;
	}
	/**
	* Lists what waits for "Run now" (`GET /ext/queue?peek=1`: nothing is lent) for the popup and the badge.
	* `known` = already known list (`[]` = nothing pending). Never runs anything.
	*/
	async function announce(ctx, known) {
		try {
			let items = known;
			if (!items) {
				const conn = await ctx.client.status();
				if (conn.state === "unpaired" || conn.state === "unauthorized") return;
				const res = await ctx.client.request.call(ctx.client, "GET /ext/queue", { query: { peek: "1" } });
				if (!res.ok) return;
				items = waitingItems(res.data);
			}
			await writeWaiting(items.length ? {
				items,
				at: ctx.now()
			} : null);
			const release = await readRelease(ctx.now());
			await setBadge(unreleased({
				items,
				at: 0
			}, release, await readSnooze()).length);
		} catch (e) {
			console.warn("[tube] queue: listing failed", errorMessage(e));
		}
	}
	async function runRound(ctx, state, release) {
		const released = new Map(release.items.map((i) => [i.id, i]));
		const conn = await ctx.client.status();
		if (conn.state === "unpaired" || conn.state === "unauthorized") return;
		const prev = await readProgress();
		if (await readCtl()) {
			if (prev?.state !== "stopped") await writeProgress({
				...emptyProgress(ctx.now()),
				...prev,
				state: "stopped",
				updated_at: ctx.now()
			});
			return;
		}
		if (prev?.hold_until && prev.hold_until > ctx.now()) return;
		const origin = await originTab$1();
		let p = {
			...emptyProgress(ctx.now()),
			state: "running",
			total: Math.min(20, state.queue_pending, released.size),
			consecutive_failures: prev?.consecutive_failures ?? 0,
			started_at: ctx.now(),
			origin_tab_id: origin?.tabId ?? null
		};
		const save = async (patch = {}) => {
			p = {
				...p,
				...patch,
				updated_at: ctx.now()
			};
			await writeProgress(p);
		};
		await save();
		let tabId = null;
		let userClosed = false;
		const closers = /* @__PURE__ */ new Set();
		const onRemoved = (id) => {
			if (id !== tabId) return;
			userClosed = true;
			for (const fn of [...closers]) fn();
		};
		chrome.tabs.onRemoved.addListener(onRemoved);
		const getInfo = chrome.runtime.getPlatformInfo;
		const keepalive = setInterval(() => void getInfo?.call(chrome.runtime)?.catch?.(() => void 0), KEEPALIVE_MS$1);
		let end = "idle";
		let hold = null;
		const stopRequested = async () => userClosed || await readCtl() !== null;
		try {
			let executedThisRound = 0;
			for (let n = 0; n < 20; n++) {
				if (await stopRequested()) {
					end = "stopped";
					break;
				}
				if (released.size === 0) break;
				const res = await ctx.client.request("GET /ext/queue");
				if (!res.ok) break;
				const picked = pickItem(res.data);
				if (!picked) break;
				const { item, channel } = picked;
				const known = (await readLedger())[item.id];
				if (known) {
					if (!known.reported && known.status !== "skipped") await flushReports(ctx);
					break;
				}
				const seen = released.get(item.id);
				if (!seen) break;
				if (!sameItem(seen, item)) {
					console.warn("[tube] queue: released item changed on the server, skipped", item.id);
					released.delete(item.id);
					await consumeRelease(item.id);
					break;
				}
				if (executedThisRound > 0) {
					await sleep(PAUSE_MIN_MS + Math.floor(Math.min(Math.max(random(), 0), .999999) * 3001));
					if (await stopRequested()) {
						end = "stopped";
						break;
					}
				}
				await save({ current: {
					queue_id: item.id,
					channel_id: item.channel_id,
					action: item.action,
					phase: "claimed",
					started_at: ctx.now()
				} });
				const running = await ctx.client.request("POST /ext/queue/{id}/result", {
					path: { id: item.id },
					body: { status: "running" }
				});
				if (!running.ok) {
					await save({ current: null });
					if (running.error.code === "conflict" || running.error.code === "not_found") {
						await writeLedgerEntry(item.id, {
							status: "skipped",
							error: running.error.code,
							reported: true,
							at: ctx.now()
						});
						released.delete(item.id);
						await consumeRelease(item.id);
						continue;
					}
					break;
				}
				released.delete(item.id);
				await consumeRelease(item.id);
				executedThisRound++;
				await save({
					current: {
						...p.current,
						phase: "running"
					},
					index: p.index + 1,
					total: Math.max(p.total, p.index + 1),
					action: item.action,
					channel_id: item.channel_id,
					channel_title: titleOf(channel)
				});
				let result;
				try {
					if (tabId === null) {
						const tab = await createVisibleTab(origin);
						if (tab?.id == null) throw new Error("tab not created");
						tabId = tab.id;
						await save({ tab_id: tabId });
					}
					await save({ current: {
						...p.current,
						phase: "executing"
					} });
					result = await executeInTab(ctx, tabId, item, titleOf(channel), p.index, p.total);
				} catch (e) {
					console.warn("[tube] queue: tab failed", errorMessage(e));
					result = {
						status: "failed",
						error: userClosed ? "tab_closed" : "page_error"
					};
				}
				if (userClosed && result.status !== "done") result = {
					status: "failed",
					error: "tab_closed"
				};
				await save({ current: {
					...p.current,
					phase: "finished",
					result
				} });
				await writeLedgerEntry(item.id, {
					status: result.status,
					error: result.error,
					reported: false,
					at: ctx.now()
				});
				const sent = await report(ctx, item.id, result);
				if (sent !== "error") await writeLedgerEntry(item.id, {
					status: result.status,
					error: result.error,
					reported: true,
					at: ctx.now()
				});
				const failed = result.status === "failed";
				await save({
					current: null,
					done: p.done + (failed ? 0 : 1),
					failed: p.failed + (failed ? 1 : 0),
					consecutive_failures: failed ? p.consecutive_failures + 1 : 0,
					last: {
						queue_id: item.id,
						status: result.status,
						error: result.error
					}
				});
				if (result.error === "stopped" || result.error === "tab_closed" || userClosed) {
					if (!await readCtl()) await requestQueueStop(userClosed || result.error === "tab_closed" ? "tab" : "page");
					end = "stopped";
					break;
				}
				if (result.error === "logged_out" || result.error === "challenge") {
					hold = result.error;
					break;
				}
				if (p.consecutive_failures >= 2) {
					hold = "failures";
					break;
				}
				if (sent === "error") break;
				if (n === 19) hold = "cap";
			}
		} catch (e) {
			console.warn("[tube] queue: round failed", errorMessage(e));
		} finally {
			clearInterval(keepalive);
			chrome.tabs.onRemoved.removeListener(onRemoved);
			await closeAndRestore$1(tabId, origin?.tabId ?? null, userClosed);
			if (p.current) {
				if (!(await readLedger())[p.current.queue_id]) {
					const r = p.current.phase === "finished" && p.current.result ? p.current.result : {
						status: "failed",
						error: "interrupted"
					};
					await writeLedgerEntry(p.current.queue_id, {
						status: r.status,
						error: r.error,
						reported: false,
						at: ctx.now()
					});
				}
			}
			if (end !== "stopped" && hold) end = "paused";
			if (end !== "stopped" && await readCtl()) end = "stopped";
			await save({
				state: end,
				current: null,
				tab_id: null,
				hold_reason: end === "paused" ? hold : null,
				hold_until: end === "paused" && hold ? ctx.now() + HOLD_MS[hold] : null
			});
		}
	}
	async function executeInTab(ctx, tabId, item, title, index, total) {
		let closed = false;
		let wake = () => void 0;
		const untilClosed = new Promise((r) => wake = () => r(null));
		const onRemoved = (id) => {
			if (id !== tabId) return;
			closed = true;
			wake();
		};
		chrome.tabs.onRemoved.addListener(onRemoved);
		try {
			const target = channelPageUrl(item.channel_id);
			const prevUrl = (await chrome.tabs.get(tabId)).url;
			await chrome.tabs.update(tabId, { url: target });
			const loaded = await Promise.race([waitTabLoaded(tabId, prevUrl, opts.tabLoadTimeoutMs ?? TAB_LOAD_TIMEOUT_MS$1), untilClosed]);
			if (closed || loaded === null) return {
				status: "failed",
				error: "tab_closed"
			};
			if (!loaded) return {
				status: "failed",
				error: "timeout"
			};
			const landed = (await chrome.tabs.get(tabId).catch(() => null))?.url ?? "";
			if (isSignin(landed)) return {
				status: "failed",
				error: "logged_out"
			};
			if (isChallenge(landed)) return {
				status: "failed",
				error: "challenge"
			};
			if (!landed.startsWith(`${YT}/`)) return {
				status: "failed",
				error: "wrong_channel"
			};
			const payload = {
				queue_id: item.id,
				action: item.action,
				channel_url: target,
				channel_id: item.channel_id,
				channel_title: title,
				index,
				total: Math.max(total, index)
			};
			let timer;
			const timeout = new Promise((r) => timer = setTimeout(() => r("timeout"), opts.executeTimeoutMs ?? EXECUTE_TIMEOUT_MS));
			const deadline = Date.now() + (opts.readyTimeoutMs ?? READY_TIMEOUT_MS$1);
			try {
				for (;;) {
					const res = await Promise.race([
						ctx.sendTabCommand(tabId, "queue.execute", payload),
						untilClosed,
						timeout
					]);
					if (closed || res === null) return {
						status: "failed",
						error: "tab_closed"
					};
					if (res === "timeout") return {
						status: "failed",
						error: "timeout"
					};
					if (res.ok) return normalizeResult(res.data);
					if (!/Receiving end does not exist|Could not establish connection/i.test(res.error.message)) return {
						status: "failed",
						error: "page_error"
					};
					if (Date.now() > deadline) return {
						status: "failed",
						error: "timeout"
					};
					await new Promise((r) => setTimeout(r, READY_RETRY_MS$1));
				}
			} finally {
				clearTimeout(timer);
			}
		} finally {
			chrome.tabs.onRemoved.removeListener(onRemoved);
		}
	}
	return {
		MODULE: MODULE$3,
		ROUTES: ROUTES$3,
		REAL_ROUTES: REAL_ROUTES$3,
		MESSAGES: MESSAGES$3,
		register,
		async idle() {
			while (busy.size) await Promise.allSettled([...busy]);
		}
	};
}
var queue = createQueueModule();
// extension/src/background/sync.ts
var MODULE$2 = "background/sync";
var ROUTES$2 = ["POST /ext/sync/subscriptions"];
var REAL_ROUTES$2 = ["POST /ext/sync/subscriptions"];
var MESSAGES$2 = ["sync.subscriptions", "sync.now"];
var FEED_CHANNELS_URL = "https://www.youtube.com/feed/channels";
/** contract: `SubscriptionBatchBody.channels` ≤ 5000 */
var MAX_CHANNELS = 5e3;
var SYNC_STATUS_KEY = STORAGE_KEYS.syncStatus;
var SYNC_PENDING_KEY = STORAGE_KEYS.syncPending;
var SYNC_RUN_KEY = STORAGE_KEYS.syncRun;
/** scraper reasons that, in a background tab, mean "the list did not load without the tab in view" */
var NEEDS_VISIBLE_REASONS = ["scroll_stalled", "timeout"];
/** a stored batch (network failure) older than this goes back as `partial` */
var PENDING_FRESH_MS = 9e5;
/** and older than this is discarded (the next alarm scrapes again) */
var PENDING_MAX_AGE_MS = 216e5;
var TAB_LOAD_TIMEOUT_MS = 6e4;
/** the scraper has a 5 min scroll cap */
var SCRAPE_TIMEOUT_MS = 33e4;
/** the content script has not answered yet ("Receiving end does not exist"): retry up to this */
var READY_TIMEOUT_MS = 2e4;
var READY_RETRY_MS = 500;
/** an API call every 20 s keeps the SW awake during the scroll (MV3 sleeps after 30 s idle) */
var KEEPALIVE_MS = 2e4;
var CHANNEL_ID = /^UC[\w-]{22}$/;
/**
* Runs **in the tab's MAIN world** (`chrome.scripting.executeScript({func, world: 'MAIN'})`): Chrome serializes only
* the function body — no references to outer scope. Reads the `.data` YouTube keeps on each list item
* (invisible to the isolated-world content script) and the `ytcfg`. Read-only.
*/
function probeSubscriptionIds() {
	const UC = /^UC[\w-]{22}$/;
	const g = globalThis;
	let logged_in = null;
	try {
		const cfg = g.ytcfg;
		const v = typeof cfg?.get === "function" ? cfg.get("LOGGED_IN") : cfg?.data_?.LOGGED_IN;
		if (typeof v === "boolean") logged_in = v;
	} catch {
		logged_in = null;
	}
	const find = (node, depth, test) => {
		if (depth > 10 || !node || typeof node !== "object") return void 0;
		for (const [k, v] of Object.entries(node)) if (test(k, v)) return v;
		for (const v of Object.values(node)) {
			const hit = find(v, depth + 1, test);
			if (hit !== void 0) return hit;
		}
	};
	const abs = (href) => {
		if (typeof href !== "string" || !href) return null;
		try {
			return new URL(href, "https://www.youtube.com").href;
		} catch {
			return null;
		}
	};
	const handleOf = (url) => {
		const m = url ? /\/@([^/?#]+)/.exec(url) : null;
		if (!m) return null;
		try {
			return `@${decodeURIComponent(m[1]).toLowerCase()}`;
		} catch {
			return `@${m[1].toLowerCase()}`;
		}
	};
	const items = [];
	const root = document.querySelector("ytd-browse:not([hidden])") ?? document;
	for (const el of Array.from(root.querySelectorAll("ytd-channel-renderer, ytd-grid-channel-renderer, yt-lockup-view-model"))) {
		const e = el;
		const inner = e.__data;
		const ctrl = e.polymerController;
		const data = e.data ?? inner?.data ?? ctrl?.data;
		if (!data || typeof data !== "object") continue;
		const id = find(data, 0, (k, v) => (k === "channelId" || k === "browseId" || k === "contentId") && typeof v === "string" && UC.test(v));
		if (typeof id !== "string") continue;
		const canonical = find(data, 0, (k, v) => k === "canonicalBaseUrl" && typeof v === "string");
		const link = el.querySelector("a[href*=\"/@\"], a[href*=\"/channel/\"]");
		const url = abs(canonical) ?? abs(link?.getAttribute("href"));
		items.push({
			channel_id: id,
			url,
			handle: handleOf(url)
		});
	}
	return {
		logged_in,
		items
	};
}
/**
* Runs **in the tab's MAIN world** before the scrape (serialized function: no outer scope; the names below are
* those of `NUDGE_EVENT`/`NUDGE_ATTR` in content/scraper, checked in a test). Installs a listener for the DOM event the
* scraper fires when the list stalls: finds the page's `ytd-continuation-item-renderer` and calls **once** the
* loading method the element itself exposes (on the element or on the `polymerController`), if any.
* It builds no request and reads no cookie or token: it only asks YouTube for what it would do on seeing the item on screen.
* Response in `<html data-tube-nudge>`: `called:<method>`, `already`, `none` (no method), `no_element`,
* `error:<method>`. Returns `false` if it was already installed.
*/
function installContinuationNudger() {
	const g = globalThis;
	const key = Symbol.for("tube.continuationNudger");
	if (g[key]) return false;
	g[key] = true;
	const METHODS = ["triggerIfNotPreviouslyTriggered", "trigger"];
	const done = /* @__PURE__ */ new WeakSet();
	document.addEventListener("tube:nudge-continuation", () => {
		const answer = (v) => document.documentElement.setAttribute("data-tube-nudge", v);
		const el = (document.querySelector("ytd-browse:not([hidden])") ?? document).querySelector("ytd-continuation-item-renderer");
		if (!el) return answer("no_element");
		if (done.has(el)) return answer("already");
		const e = el;
		const targets = [
			e,
			e.polymerController,
			e.inst
		].filter((x) => !!x && typeof x === "object");
		for (const target of targets) for (const name of METHODS) {
			const fn = target[name];
			if (typeof fn !== "function") continue;
			done.add(el);
			try {
				fn.call(target);
				return answer(`called:${name}`);
			} catch {
				return answer(`error:${name}`);
			}
		}
		return answer("none");
	});
	return true;
}
/** Completes ids through the MAIN world, drops items without a valid id, dedupes, caps at 5000. When in doubt, `partial`. */
function finalizeBatch(channels, signal, probe) {
	const byHandle = /* @__PURE__ */ new Map();
	const byUrl = /* @__PURE__ */ new Map();
	for (const it of probe?.items ?? []) {
		if (!CHANNEL_ID.test(it.channel_id)) continue;
		if (it.handle) byHandle.set(it.handle.toLowerCase(), it.channel_id);
		if (it.url) byUrl.set(it.url.toLowerCase(), it.channel_id);
	}
	let reason = null;
	let out = signal === "complete" ? "complete" : "partial";
	if (probe?.logged_in === false) {
		out = "partial";
		reason = "logged_out";
	}
	const seen = /* @__PURE__ */ new Set();
	const kept = [];
	let dropped = 0;
	for (const c of Array.isArray(channels) ? channels : []) {
		if (!c || typeof c.title !== "string") {
			dropped++;
			continue;
		}
		let id = typeof c.channel_id === "string" && CHANNEL_ID.test(c.channel_id) ? c.channel_id : null;
		if (!id) id = c.handle && byHandle.get(c.handle.toLowerCase()) || c.url && byUrl.get(c.url.toLowerCase()) || null;
		if (!id) {
			dropped++;
			continue;
		}
		if (seen.has(id)) continue;
		seen.add(id);
		kept.push(id === c.channel_id ? c : {
			...c,
			channel_id: id
		});
	}
	if (dropped > 0 && out === "complete") {
		out = "partial";
		reason = "missing_ids";
	}
	if (kept.length > 5e3) {
		kept.length = MAX_CHANNELS;
		if (out === "complete") reason = "too_many";
		out = "partial";
	}
	return {
		batch: {
			channels: kept,
			signal: out
		},
		dropped,
		reason
	};
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** active tab of the focused window (where the user asked for "sync now") */
async function originTab() {
	try {
		const [tab] = await chrome.tabs.query({
			active: true,
			lastFocusedWindow: true
		});
		return tab?.id != null && tab.windowId != null ? {
			tabId: tab.id,
			windowId: tab.windowId
		} : null;
	} catch {
		return null;
	}
}
/** Visible: active, in the origin's window, next to it; if the window does not accept a tab (popup, app), in the focused window. */
async function createSyncTab(visible, origin) {
	if (!visible) return chrome.tabs.create({
		url: "about:blank",
		active: false
	});
	if (origin) try {
		return await chrome.tabs.create({
			url: "about:blank",
			active: true,
			windowId: origin.windowId,
			openerTabId: origin.tabId
		});
	} catch {}
	return chrome.tabs.create({
		url: "about:blank",
		active: true
	});
}
/**
* Closes the sync tab and, if it was in view (or the user closed it), returns focus to the origin tab.
* Never throws (the origin window/tab may be gone).
*/
async function closeAndRestore(tabId, origin, closedByUser) {
	let wasActive = closedByUser;
	if (tabId !== null && !closedByUser) wasActive = (await chrome.tabs.get(tabId).catch(() => null))?.active === true;
	if (origin && wasActive) await chrome.tabs.update(origin.tabId, { active: true }).catch(() => void 0);
	if (tabId !== null && !closedByUser) await chrome.tabs.remove(tabId).catch(() => void 0);
}
async function scrapeInTab(ctx, visible) {
	let tabId = null;
	let closed = false;
	const origin = visible ? await originTab() : null;
	const closers = /* @__PURE__ */ new Set();
	const onRemoved = (id) => {
		if (id !== tabId) return;
		closed = true;
		for (const fn of closers) fn();
	};
	/** resolves null when the tab closes */
	const untilClosed = new Promise((r) => closers.add(() => r(null)));
	chrome.tabs.onRemoved.addListener(onRemoved);
	try {
		const tab = await createSyncTab(visible, origin);
		if (tab?.id == null) return {
			ok: false,
			code: "scrape_failed",
			message: "tab not created"
		};
		tabId = tab.id;
		await chrome.storage.local.set({ [SYNC_RUN_KEY]: {
			tab_id: tabId,
			origin_tab_id: origin?.tabId ?? null,
			visible,
			started_at: ctx.now()
		} });
		await chrome.tabs.update(tabId, { url: FEED_CHANNELS_URL });
		const loaded = await Promise.race([waitTabComplete(tabId), untilClosed]);
		if (closed || loaded === null) return {
			ok: false,
			code: "tab_closed",
			message: "tab closed"
		};
		if (loaded === false) return {
			ok: false,
			code: "tab_timeout",
			message: "feed/channels did not load"
		};
		const landed = (await chrome.tabs.get(tabId).catch(() => null))?.url ?? "";
		if (!landed.startsWith("https://www.youtube.com/feed/channels")) return {
			ok: false,
			code: /^https:\/\/accounts\.google\.com\//.test(landed) || /\/signin|ServiceLogin/.test(landed) ? "logged_out" : "scrape_failed",
			message: `landed on ${landed.split("?")[0] || "(unknown)"}`
		};
		await runInMain(tabId, installContinuationNudger);
		if (closed) return {
			ok: false,
			code: "tab_closed",
			message: "tab closed"
		};
		const deadline = Date.now() + READY_TIMEOUT_MS;
		let timer;
		const timeout = new Promise((r) => timer = setTimeout(() => r("timeout"), SCRAPE_TIMEOUT_MS));
		try {
			for (;;) {
				const res = await Promise.race([
					ctx.sendTabCommand(tabId, "scrape.subscriptions", { visible }),
					untilClosed,
					timeout
				]);
				if (closed || res === null) return {
					ok: false,
					code: "tab_closed",
					message: "tab closed"
				};
				if (res === "timeout") return {
					ok: false,
					code: "tab_timeout",
					message: "scrape did not finish"
				};
				if (res.ok) {
					const probe = await runProbe(tabId);
					if (closed) return {
						ok: false,
						code: "tab_closed",
						message: "tab closed"
					};
					return {
						ok: true,
						scrape: res.data,
						probe
					};
				}
				if (!/Receiving end does not exist|Could not establish connection/i.test(res.error.message) || Date.now() > deadline) return {
					ok: false,
					code: "scrape_failed",
					message: res.error.message
				};
				await sleep(READY_RETRY_MS);
			}
		} finally {
			clearTimeout(timer);
		}
	} catch (e) {
		return {
			ok: false,
			code: closed ? "tab_closed" : "scrape_failed",
			message: errorMessage(e)
		};
	} finally {
		chrome.tabs.onRemoved.removeListener(onRemoved);
		await closeAndRestore(tabId, origin, closed);
		await chrome.storage.local.remove(SYNC_RUN_KEY);
	}
}
/** loaded a real page (not the initial about:blank)? */
var loadedPage = (tab) => tab?.status === "complete" && typeof tab.url === "string" && /^https?:\/\//.test(tab.url);
/** true = loaded; false = timed out */
function waitTabComplete(tabId) {
	return new Promise((resolve) => {
		let done = false;
		const finish = (v) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			chrome.tabs.onUpdated.removeListener(onUpdated);
			resolve(v);
		};
		const onUpdated = (id, info, tab) => {
			if (id === tabId && info.status === "complete" && loadedPage({
				status: "complete",
				url: tab?.url
			})) finish(true);
		};
		const timer = setTimeout(() => finish(false), TAB_LOAD_TIMEOUT_MS);
		chrome.tabs.onUpdated.addListener(onUpdated);
		chrome.tabs.get(tabId).then((tab) => {
			if (loadedPage(tab)) finish(true);
		}).catch(() => void 0);
	});
}
async function runInMain(tabId, func) {
	try {
		return (await chrome.scripting.executeScript({
			target: { tabId },
			world: "MAIN",
			func
		}))?.[0]?.result;
	} catch (e) {
		console.warn(`[tube] sync: MAIN world (${func.name}) failed`, errorMessage(e));
		return;
	}
}
async function runProbe(tabId) {
	const r = await runInMain(tabId, probeSubscriptionIds);
	return r && Array.isArray(r.items) ? r : null;
}
async function readStatus() {
	return (await chrome.storage.local.get(SYNC_STATUS_KEY))[SYNC_STATUS_KEY] ?? null;
}
async function readPending() {
	return (await chrome.storage.local.get(SYNC_PENDING_KEY))[SYNC_PENDING_KEY] ?? null;
}
function messageFor(s) {
	if (s.state === "running") return t("sync", "running");
	if (s.state === "ok") {
		if (s.signal === "complete") return t("sync", "done_complete", { count: s.sent });
		return t("sync", s.needs_visible ? "done_partial_needs_visible" : "done_partial", { count: s.sent });
	}
	const code = s.error?.code ?? "internal";
	return t("sync", [
		"invalid",
		"unauthorized",
		"ext_endpoint_down",
		"timeout",
		"tab_closed",
		"tab_timeout",
		"scrape_failed",
		"nothing_to_send",
		"logged_out",
		"cancelled"
	].includes(code) ? `error_${code}` : "error_other");
}
function createSyncer(ctx) {
	let current = null;
	let retrying = null;
	/** `needs_visible` omitted = keeps the previous one (nothing proved the list loads in full) */
	async function saveStatus(s) {
		const prev = await readStatus();
		const full = {
			...s,
			last_ok_at: s.last_ok_at ?? prev?.last_ok_at ?? null,
			needs_visible: s.needs_visible ?? prev?.needs_visible ?? false
		};
		await chrome.storage.local.set({ [SYNC_STATUS_KEY]: {
			...full,
			message: messageFor(full)
		} });
	}
	async function post(batch, trigger, meta) {
		const res = await ctx.client.request("POST /ext/sync/subscriptions", { body: batch });
		const base = {
			trigger,
			started_at: meta.started_at,
			finished_at: ctx.now(),
			signal: batch.signal,
			reason: meta.reason,
			sent: batch.channels.length,
			dropped: meta.dropped,
			needs_visible: meta.needs_visible
		};
		if (res.ok) {
			await chrome.storage.local.remove(SYNC_PENDING_KEY);
			const r = res.data;
			const downgraded = batch.signal === "complete" && r.signal === "partial";
			await saveStatus({
				...base,
				...downgraded ? {
					signal: "partial",
					reason: "server_partial"
				} : {},
				state: "ok",
				report: {
					added: r.added?.length ?? 0,
					updated: r.updated?.length ?? 0,
					marked_ex: r.marked_ex?.length ?? 0
				},
				error: null,
				last_ok_at: ctx.now()
			});
			return res;
		}
		const code = res.error.code;
		if (code === "invalid") {
			console.error("[tube] POST /ext/sync/subscriptions rejected the batch (invalid): bug, not resent", res.error);
			await chrome.storage.local.remove(SYNC_PENDING_KEY);
		} else if (code === "unauthorized") await chrome.storage.local.remove(SYNC_PENDING_KEY);
		else {
			const pending = {
				batch,
				scraped_at: meta.scraped_at,
				reason: meta.reason,
				dropped: meta.dropped,
				needs_visible: meta.needs_visible
			};
			await chrome.storage.local.set({ [SYNC_PENDING_KEY]: pending });
		}
		await saveStatus({
			...base,
			state: "error",
			report: null,
			error: {
				code,
				message: res.error.message
			}
		});
		return res;
	}
	async function send(channels, signal, trigger, meta = {}) {
		const started_at = ctx.now();
		const fin = finalizeBatch(channels, signal, meta.probe ?? null);
		const reason = fin.reason ?? meta.reason ?? null;
		return post(fin.batch, trigger, {
			started_at,
			scraped_at: started_at,
			reason,
			dropped: fin.dropped
		});
	}
	async function run(trigger) {
		const started_at = ctx.now();
		const idle = {
			trigger,
			started_at,
			finished_at: null,
			signal: null,
			reason: null,
			sent: 0,
			dropped: 0,
			report: null,
			error: null
		};
		await saveStatus({
			...idle,
			state: "running"
		});
		const getInfo = chrome.runtime.getPlatformInfo;
		const keepalive = setInterval(() => void getInfo?.call(chrome.runtime)?.catch?.(() => void 0), KEEPALIVE_MS);
		const visible = trigger === "manual" || trigger === "pair";
		try {
			const out = await scrapeInTab(ctx, visible);
			if (!out.ok) {
				await saveStatus({
					...idle,
					state: "error",
					finished_at: ctx.now(),
					error: {
						code: out.code,
						message: out.message
					}
				});
				return;
			}
			if (out.scrape.reason === "cancelled") {
				await saveStatus({
					...idle,
					state: "error",
					finished_at: ctx.now(),
					reason: "cancelled",
					error: {
						code: "cancelled",
						message: "cancelled by user"
					}
				});
				return;
			}
			const fin = finalizeBatch(out.scrape.channels, out.scrape.signal, out.probe);
			const reason = fin.reason ?? out.scrape.reason ?? null;
			const stalledInBackground = !visible && NEEDS_VISIBLE_REASONS.includes(out.scrape.reason ?? "");
			const needs_visible = fin.batch.signal === "complete" ? false : stalledInBackground ? true : visible ? false : void 0;
			if (fin.batch.channels.length === 0) {
				await saveStatus({
					...idle,
					state: "error",
					finished_at: ctx.now(),
					signal: fin.batch.signal,
					reason,
					dropped: fin.dropped,
					error: {
						code: "nothing_to_send",
						message: reason ?? "empty"
					}
				});
				return;
			}
			await post(fin.batch, trigger, {
				started_at,
				scraped_at: ctx.now(),
				reason,
				dropped: fin.dropped,
				needs_visible
			});
		} catch (e) {
			await saveStatus({
				...idle,
				state: "error",
				finished_at: ctx.now(),
				error: {
					code: "scrape_failed",
					message: errorMessage(e)
				}
			});
		} finally {
			clearInterval(keepalive);
		}
	}
	async function retryPending() {
		if (current || retrying) return;
		retrying = (async () => {
			const p = await readPending();
			if (!p) return;
			const age = ctx.now() - p.scraped_at;
			if (!(age >= 0) || age > PENDING_MAX_AGE_MS) {
				await chrome.storage.local.remove(SYNC_PENDING_KEY);
				return;
			}
			let batch = p.batch;
			let reason = p.reason;
			if (age > PENDING_FRESH_MS && batch.signal === "complete") {
				batch = {
					...batch,
					signal: "partial"
				};
				reason = "stale";
			}
			await post(batch, "retry", {
				started_at: ctx.now(),
				scraped_at: p.scraped_at,
				reason,
				dropped: p.dropped,
				needs_visible: p.needs_visible
			});
		})().finally(() => retrying = null);
		return retrying;
	}
	async function ensureAlarm() {
		if (!(credentialId((await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection]) !== null)) {
			await chrome.alarms.clear(ALARMS.sync);
			return;
		}
		const existing = await chrome.alarms.get(ALARMS.sync);
		if (existing && existing.periodInMinutes === 360) return;
		const last = (await readStatus())?.last_ok_at ?? null;
		const since = last ? (ctx.now() - last) / 6e4 : Infinity;
		const delay = since < 360 ? Math.max(1, 360 - since) : 1;
		await chrome.alarms.create(ALARMS.sync, {
			periodInMinutes: 360,
			delayInMinutes: delay
		});
	}
	return {
		async start(trigger) {
			if (current) return ok({ started: true });
			const conn = await ctx.client.status();
			if (current) return ok({ started: true });
			if (conn.state === "unpaired") return fail("unauthorized", t("common", "unpaired"), { reason: "unpaired" });
			if (conn.state === "unauthorized") return fail("unauthorized", t("common", "unauthorized"), { reason: "unauthorized" });
			current = run(trigger).finally(() => current = null);
			return ok({ started: true });
		},
		send,
		retryPending,
		ensureAlarm,
		running: () => current
	};
}
var sync = {
	MODULE: MODULE$2,
	ROUTES: ROUTES$2,
	REAL_ROUTES: REAL_ROUTES$2,
	MESSAGES: MESSAGES$2,
	register(ctx) {
		const syncer = createSyncer(ctx);
		ctx.router.onEnvelope("sync.now", (p) => syncer.start(p?.trigger === "pair" ? "pair" : "manual"));
		ctx.router.onEnvelope("sync.subscriptions", (p) => syncer.send(p.channels, "partial", "page"));
		ctx.onAlarm(ALARMS.sync, async () => {
			await syncer.start("alarm");
		});
		ctx.onState(() => {
			syncer.retryPending();
		});
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area !== "local" || !(STORAGE_KEYS.connection in changes)) return;
			const { oldValue, newValue } = changes[STORAGE_KEYS.connection];
			if (credentialId(oldValue) === credentialId(newValue)) return;
			syncer.ensureAlarm();
		});
		chrome.runtime.onStartup?.addListener(() => void syncer.ensureAlarm());
		chrome.runtime.onInstalled?.addListener(() => void syncer.ensureAlarm());
		syncer.ensureAlarm();
		(async () => {
			const run = (await chrome.storage.local.get(SYNC_RUN_KEY))[SYNC_RUN_KEY];
			if (!run || syncer.running()) return;
			if (typeof run.tab_id === "number") {
				const origin = typeof run.origin_tab_id === "number" ? {
					tabId: run.origin_tab_id,
					windowId: -1
				} : null;
				await closeAndRestore(run.tab_id, origin, false);
			}
			await chrome.storage.local.remove(SYNC_RUN_KEY);
		})().catch(() => void 0);
	}
};
// extension/src/background/uninstall.ts
var MODULE$1 = "background/uninstall";
/** `GET /ext/uninstalled` is opened by the browser itself (never requested from here). */
var ROUTES$1 = ["POST /ext/uninstall-key", "GET /ext/uninstalled"];
var REAL_ROUTES$1 = ROUTES$1;
var MESSAGES$1 = [];
/** The address the browser opens after removing the extension (the pairing's host; this computer by default). */
function uninstallUrl(port, deviceId, key, host) {
	return `${extBaseUrl(port, host)}/ext/uninstalled?d=${encodeURIComponent(deviceId)}&k=${encodeURIComponent(key)}`;
}
function setUninstallUrl(url) {
	try {
		const set = chrome.runtime.setUninstallURL;
		return Promise.resolve(set?.call(chrome.runtime, url)).catch(() => void 0);
	} catch {
		return Promise.resolve();
	}
}
async function loadConnection() {
	const c = (await chrome.storage.local.get(STORAGE_KEYS.connection))[STORAGE_KEYS.connection];
	return c && credentialId(c) && typeof c.port === "number" ? {
		port: c.port,
		host: c.host,
		device_id: c.device_id,
		record: c
	} : null;
}
function createUninstall() {
	return {
		MODULE: MODULE$1,
		ROUTES: ROUTES$1,
		REAL_ROUTES: REAL_ROUTES$1,
		MESSAGES: MESSAGES$1,
		register(ctx) {
			let running = null;
			let again = false;
			/** One request at a time; a change meanwhile asks once more when it ends. */
			function refresh() {
				if (running) {
					again = true;
					return;
				}
				running = (async () => {
					do {
						again = false;
						await refreshOnce(ctx);
					} while (again);
				})().catch(() => void 0).finally(() => running = null);
			}
			chrome.storage.onChanged.addListener((changes, area) => {
				if (area !== "local" || !(STORAGE_KEYS.connection in changes)) return;
				const { oldValue, newValue } = changes[STORAGE_KEYS.connection];
				if (!newValue || !credentialId(newValue)) {
					if (credentialId(oldValue)) setUninstallUrl("");
					return;
				}
				if (oldValue && credentialId(oldValue) === credentialId(newValue) && oldValue.port === newValue.port && oldValue.host === newValue.host && oldValue.device_id === newValue.device_id) return;
				refresh();
			});
			refresh();
		}
	};
}
async function refreshOnce(ctx) {
	const before = await loadConnection();
	if (!before) return;
	const res = await ctx.client.request("POST /ext/uninstall-key");
	const now = await loadConnection();
	if (!now || credentialId(now.record) !== credentialId(before.record) || now.port !== before.port || now.host !== before.host) return;
	if (!res.ok) {
		if (res.error.code === "unauthorized" && !res.error.reason) await setUninstallUrl("");
		return;
	}
	const key = res.data?.key;
	if (typeof key !== "string" || !/^[A-Za-z0-9_-]{22,64}$/.test(key)) return;
	await setUninstallUrl(uninstallUrl(now.port, now.device_id, key, now.host));
}
var uninstall = /* @__PURE__ */ createUninstall();
// extension/src/background/update.ts
var MODULE = "background/update";
var ROUTES = ["GET /ext/package"];
var REAL_ROUTES = ROUTES;
var MESSAGES = ["update.open", "update.fetch"];
/** The update page (the popup's page in a tab). */
var UPDATE_PAGE = "popup/index.html?update=1";
function createUpdate() {
	return {
		MODULE,
		ROUTES,
		REAL_ROUTES,
		MESSAGES,
		register(ctx) {
			ctx.router.onEnvelope("update.open", async (_p, sender) => {
				if (!fromOwnPage(sender) && !senderAllowed(sender)) return fail("origin_forbidden", "update.open: not from this extension", { reason: "sender" });
				try {
					await chrome.tabs.create({
						url: chrome.runtime.getURL(UPDATE_PAGE),
						active: true
					});
					return ok({ opened: true });
				} catch {
					return ok({ opened: false });
				}
			});
			ctx.router.onEnvelope("update.fetch", async (_p, sender) => {
				if (!fromOwnPage(sender)) return fail("origin_forbidden", "update.fetch: only the update page", { reason: "sender" });
				return ctx.client.request("GET /ext/package");
			});
		}
	};
}
// extension/src/background/index.ts
createBackground({
	modules: [
		pairing,
		uninstall,
		sync,
		history,
		queue,
		prefs,
		library,
		/* @__PURE__ */ createUpdate()
	],
	build: compiledBuild()
}).start();
