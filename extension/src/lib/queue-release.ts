// "Run now": the human click that releases the current unsubscribe queue (the items listed, up to 100) for 2 hours.
//
// The server only hands out items a person approved in Hermes, but the extension cannot tell who wrote them into
// the plugin's database. So it asks again, inside the extension, once per queue it shows:
// - the service worker lists the approved items (`GET /ext/queue?peek=1`, nothing is lent) in `QUEUE_WAITING_KEY`
//   and shows the count on the toolbar badge;
// - the popup shows "N approved unsubscribes are waiting" with **Run now** / **Not now**. Run now writes what the
//   user saw in `QUEUE_RELEASE_KEY`: for each id (up to 100 per click) its channel, its action and the time of the
//   click. The executor only runs an item whose id, channel and action all match, each once, in as many rounds (up
//   to 20 items each) as it takes while that id's release lasts (`RELEASE_TTL_MS` from the click that released it;
//   a later click never extends it). Items approved later, or changed since the click, need a new click.
//
// Everything lives in `chrome.storage.session`: only extension pages (the popup) and the service worker can read or
// write it (content scripts cannot, and the extension never changes that access level), and Chrome clears it when the
// browser closes or the extension reloads — which drops any release. No message, page or server can write a release.

import type { QueueAction } from '../../../shared/api-types'

export const QUEUE_WAITING_KEY = 'queue_waiting'
export const QUEUE_RELEASE_KEY = 'queue_release'
export const QUEUE_SNOOZE_KEY = 'queue_snooze'
/** a release older than this is ignored (the user clicked long ago) */
export const RELEASE_TTL_MS = 2 * 3600_000
/** how many ids one prompt lists (the server lists at most this many too) */
export const WAITING_MAX = 100

export interface WaitingItem {
  id: string
  channel_id: string
  channel_title: string | null
  action: QueueAction
}

/** What the service worker last saw approved on the server (`at` = epoch ms). */
export interface QueueWaiting {
  items: WaitingItem[]
  at: number
}

/** What "Run now" releases for one id: the channel and the action the person saw. */
export type ReleaseItem = Pick<WaitingItem, 'id' | 'channel_id' | 'action'>

/** One released id (`at` = epoch ms of the click that released it; its own deadline). */
export interface ReleasedItem extends ReleaseItem {
  at: number
}

/** Items released by "Run now" and still within their deadline. */
export interface QueueRelease {
  items: ReleasedItem[]
}

/** "Not now": ids the user chose not to run yet (no badge for them). */
export interface QueueSnooze {
  ids: string[]
  at: number
}

function area(): chrome.storage.StorageArea | null {
  return (globalThis.chrome?.storage as { session?: chrome.storage.StorageArea } | undefined)?.session ?? null
}

const idList = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200))].slice(0, WAITING_MAX * 4) : []

const ACTIONS: readonly QueueAction[] = ['unsubscribe', 'resubscribe']
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200

/** Same id, same channel, same action: what the executor got is what the person released. */
export const sameItem = (a: ReleaseItem, b: ReleaseItem): boolean =>
  a.id === b.id && a.channel_id === b.channel_id && a.action === b.action

/** Released entries still valid at `now` (known fields only; expired, future or malformed ones dropped). */
function liveItems(v: unknown, now: number): ReleasedItem[] {
  const out = new Map<string, ReleasedItem>()
  for (const raw of Array.isArray(v) ? v : []) {
    const r = raw as Partial<ReleasedItem> | null
    if (!r || typeof r !== 'object' || !text(r.id) || !text(r.channel_id)) continue
    if (!ACTIONS.includes(r.action as QueueAction)) continue
    const at = Number(r.at)
    if (!Number.isFinite(at) || now - at > RELEASE_TTL_MS || at - now > 60_000 || out.has(r.id)) continue
    out.set(r.id, { id: r.id, channel_id: r.channel_id, action: r.action as QueueAction, at })
  }
  return [...out.values()].slice(-WAITING_MAX * 4)
}

async function read<T>(key: string): Promise<T | null> {
  const s = area()
  if (!s) return null
  const got = await s.get(key)
  const v = got[key]
  return v && typeof v === 'object' ? (v as T) : null
}

export async function readWaiting(): Promise<QueueWaiting | null> {
  const w = await read<QueueWaiting>(QUEUE_WAITING_KEY)
  if (!w || !Array.isArray(w.items)) return null
  return { items: w.items.filter((i) => i && typeof i.id === 'string'), at: Number(w.at) || 0 }
}

export async function writeWaiting(w: QueueWaiting | null): Promise<void> {
  const s = area()
  if (!s) return
  if (w && w.items.length) await s.set({ [QUEUE_WAITING_KEY]: w })
  else await s.remove(QUEUE_WAITING_KEY)
}

/** Current release; `null` when absent, empty or expired. */
export async function readRelease(now: number = Date.now()): Promise<QueueRelease | null> {
  const r = await read<{ items?: unknown }>(QUEUE_RELEASE_KEY)
  const items = liveItems(r?.items, now)
  return items.length ? { items } : null
}

/**
 * "Run now" (popup only): releases what the card listed (at most `WAITING_MAX` per click), on top of what is still
 * released. An id already released with the same channel and action keeps its deadline (a new click never extends
 * it); one whose channel or action changed is released again as it is now.
 */
export async function releaseQueue(items: readonly ReleaseItem[], now: number = Date.now()): Promise<void> {
  const s = area()
  if (!s) return
  const byId = new Map((await readRelease(now))?.items.map((i) => [i.id, i]) ?? [])
  const clicked = liveItems(
    items.map((i) => ({ id: i?.id, channel_id: i?.channel_id, action: i?.action, at: now })),
    now
  ).slice(0, WAITING_MAX)
  for (const i of clicked) {
    const old = byId.get(i.id)
    if (old && sameItem(old, i)) continue
    byId.delete(i.id)
    byId.set(i.id, i)
  }
  const next = liveItems([...byId.values()], now)
  if (next.length) await s.set({ [QUEUE_RELEASE_KEY]: { items: next } satisfies QueueRelease })
  else await s.remove(QUEUE_RELEASE_KEY)
}

/** The executor took (or skipped) this id: the same click never releases it again. */
export async function consumeRelease(id: string): Promise<void> {
  const s = area()
  if (!s) return
  const r = await read<{ items?: unknown }>(QUEUE_RELEASE_KEY)
  if (!r) return
  const items = liveItems(r.items, Date.now()).filter((x) => x.id !== id)
  if (items.length) await s.set({ [QUEUE_RELEASE_KEY]: { items } satisfies QueueRelease })
  else await s.remove(QUEUE_RELEASE_KEY)
}

/** "Not now" (popup only). */
export async function snoozeQueue(ids: readonly string[], now: number = Date.now()): Promise<void> {
  const s = area()
  if (!s) return
  const prev = await read<QueueSnooze>(QUEUE_SNOOZE_KEY)
  await s.set({ [QUEUE_SNOOZE_KEY]: { ids: idList([...idList(prev?.ids), ...ids]), at: now } })
}

export async function readSnooze(): Promise<string[]> {
  return idList((await read<QueueSnooze>(QUEUE_SNOOZE_KEY))?.ids)
}

/** Items that still need a click (not released as they are now, not snoozed). */
export function unreleased(w: QueueWaiting | null, release: QueueRelease | null, snoozed: readonly string[] = []): WaitingItem[] {
  const released = new Map((release?.items ?? []).map((i) => [i.id, i]))
  const skip = new Set(snoozed)
  return (w?.items ?? []).filter((i) => {
    const r = released.get(i.id)
    return !skip.has(i.id) && !(r && sameItem(r, i))
  })
}
