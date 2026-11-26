// background/library — the browser's library and actions (contract/ext-protocol.md §6, "Browser library and
// actions"; messages in shared/ext-messages.ts).
//
// - Each message forwards to its route through `ctx.client.request(...)` and answers the route's envelope, so a server
//   error (`invalid`, `not_found`, `undo_refused`…) reaches the bar as is.
// - Before anything goes out, two checks:
//   1. who sends: this extension's own pages (the popup, also open as a top-level tab), or its content script in a
//      top-level https://www.youtube.com page (lib/sender.ts). Anything else gets `origin_forbidden` (another
//      extension never even gets an answer: lib/router.ts).
//   2. the shape: every payload is rebuilt from the known fields only, with their types and limits (the server's own
//      limits: folder name 1 to 200 characters, 1 to 500 sibling ids, 1 to 200 videos). An unknown field, a wrong type
//      or a value out of range is `invalid`, and no request is made.
// - Writes come from the bar only after a real click (`event.isTrusted`, checked in the content script); after a
//   write that succeeded, `ctx.refreshState()` so every tab sees the new counters.
// - Nothing here talks to the unsubscribe queue: no queue route, no tab command, no queue storage.
import type { Envelope, ExtRouteKey } from '../../../shared/api-types'
import type { ExtRequestType, ExtRequests } from '../../../shared/ext-messages'
import type { BackgroundContext, BackgroundModule } from '../lib/background'
import { fail } from '../lib/envelope'
import { senderAllowed } from '../lib/sender'

export const MODULE = 'background/library'
export const ROUTES = [
  'GET /ext/library',
  'GET /ext/channels/{id}',
  'PATCH /ext/channels/{id}',
  'POST /ext/channels/follow',
  'POST /ext/folders',
  'PATCH /ext/folders/{id}',
  'POST /ext/folders/reorder',
  'POST /ext/changes/{id}/undo',
  'GET /ext/playlists',
  'POST /ext/playlists/{id}/items'
] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = ROUTES
export const MESSAGES = [
  'library.get',
  'channel.get',
  'channel.update',
  'channel.follow',
  'folder.create',
  'folder.update',
  'folders.reorder',
  'change.undo',
  'playlists.get',
  'playlist.add'
] as const satisfies readonly ExtRequestType[]

type LibraryMessage = (typeof MESSAGES)[number]

/** Limits, the same as the server's (plugin/ext/library.py). */
export const LIMITS = { name: 200, reorder: 500, videos: 200, id: 200 } as const

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/
// a handle as the server accepts it: `@` + letters, digits, `_`, `.`, `-`, `·` (any script)
const HANDLE = /^@[\p{L}\p{N}_.\-·]{1,100}$/u
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
// a folder or playlist id: what the server makes (`f_…`, `pl_…`), never anything a URL would read as a path
const ID = /^[A-Za-z0-9_-]+$/

// ------------------------------------------------------------------ shape of the payload

class Invalid extends Error {
  constructor(readonly field: string) {
    super(`invalid ${field}`)
  }
}

type Obj = Record<string, unknown>

/** The payload as a plain object with only `allowed` keys (anything else is invalid). */
function shape(payload: unknown, allowed: readonly string[]): Obj {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Invalid('payload')
  const obj = payload as Obj
  for (const key of Object.keys(obj)) if (!allowed.includes(key)) throw new Invalid(key)
  return obj
}

function has(obj: Obj, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined
}

function id(obj: Obj, key: string): string {
  const v = obj[key]
  if (typeof v !== 'string' || v.length > LIMITS.id || !ID.test(v)) throw new Invalid(key)
  return v
}

function channelId(obj: Obj, key: string): string {
  const v = obj[key]
  if (typeof v !== 'string' || !CHANNEL_ID.test(v)) throw new Invalid(key)
  return v
}

function bool(obj: Obj, key: string): boolean {
  if (typeof obj[key] !== 'boolean') throw new Invalid(key)
  return obj[key] as boolean
}

/** A folder id, or `null` (= no folder) when `nullable`. */
function folderRef(obj: Obj, key: string): string | null {
  return obj[key] === null ? null : id(obj, key)
}

type Checked = { [K in LibraryMessage]: (p: unknown) => ExtRequests[K]['req'] }

/** One rebuilder per message: returns only the known fields, or throws `Invalid`. */
export const CHECK: Checked = {
  'library.get': (p) => {
    shape(p, [])
    return {}
  },
  'channel.get': (p) => {
    const o = shape(p, ['id'])
    const v = o.id
    if (typeof v !== 'string' || !(CHANNEL_ID.test(v) || HANDLE.test(v))) throw new Invalid('id')
    return { id: v }
  },
  'channel.update': (p) => {
    const o = shape(p, ['channel_id', 'folder_id', 'favorite'])
    const out: ExtRequests['channel.update']['req'] = { channel_id: channelId(o, 'channel_id') }
    if (has(o, 'folder_id') || o.folder_id === null) out.folder_id = folderRef(o, 'folder_id')
    if (has(o, 'favorite')) out.favorite = bool(o, 'favorite')
    if (!('folder_id' in out) && !('favorite' in out)) throw new Invalid('folder_id|favorite')
    return out
  },
  'channel.follow': (p) => {
    const o = shape(p, ['url_or_handle', 'folder_id'])
    const v = o.url_or_handle
    if (typeof v !== 'string' || !(CHANNEL_ID.test(v) || HANDLE.test(v))) throw new Invalid('url_or_handle')
    const out: ExtRequests['channel.follow']['req'] = { url_or_handle: v }
    if (has(o, 'folder_id') || o.folder_id === null) out.folder_id = folderRef(o, 'folder_id')
    return out
  },
  'folder.create': (p) => {
    const o = shape(p, ['name', 'parent_id', 'channel_id'])
    const name = typeof o.name === 'string' ? o.name.trim() : ''
    if (!name || name.length > LIMITS.name) throw new Invalid('name')
    const out: ExtRequests['folder.create']['req'] = { name }
    if (has(o, 'parent_id') || o.parent_id === null) out.parent_id = folderRef(o, 'parent_id')
    if (has(o, 'channel_id')) out.channel_id = channelId(o, 'channel_id')
    return out
  },
  'folder.update': (p) => {
    const o = shape(p, ['folder_id', 'favorite'])
    return { folder_id: id(o, 'folder_id'), favorite: bool(o, 'favorite') }
  },
  'folders.reorder': (p) => {
    const o = shape(p, ['ids'])
    const ids = o.ids
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > LIMITS.reorder) throw new Invalid('ids')
    const out = ids.map((v) => id({ ids: v }, 'ids'))
    if (new Set(out).size !== out.length) throw new Invalid('ids')
    return { ids: out }
  },
  'change.undo': (p) => {
    const o = shape(p, ['change_id'])
    const v = o.change_id
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v <= 0) throw new Invalid('change_id')
    return { change_id: v }
  },
  'playlists.get': (p) => {
    const o = shape(p, ['video_id'])
    if (!has(o, 'video_id')) return {}
    if (typeof o.video_id !== 'string' || !VIDEO_ID.test(o.video_id)) throw new Invalid('video_id')
    return { video_id: o.video_id }
  },
  'playlist.add': (p) => {
    const o = shape(p, ['playlist_id', 'video_ids'])
    const ids = o.video_ids
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > LIMITS.videos) throw new Invalid('video_ids')
    for (const v of ids) if (typeof v !== 'string' || !VIDEO_ID.test(v)) throw new Invalid('video_ids')
    return { playlist_id: id(o, 'playlist_id'), video_ids: [...(ids as string[])] }
  }
}

/** Messages that write (the state is read again after one succeeds). */
export const WRITES: ReadonlySet<LibraryMessage> = new Set(['channel.update', 'channel.follow', 'folder.create', 'folder.update', 'folders.reorder', 'change.undo', 'playlist.add'])

// ------------------------------------------------------------------ routes

type Forward = { [K in LibraryMessage]: (ctx: BackgroundContext, p: ExtRequests[K]['req']) => Promise<Envelope<ExtRequests[K]['res']>> }

const FORWARD: Forward = {
  'library.get': (ctx) => ctx.client.request('GET /ext/library'),
  'channel.get': (ctx, p) => ctx.client.request('GET /ext/channels/{id}', { path: { id: p.id } }),
  'channel.update': (ctx, p) => {
    const { channel_id, ...body } = p
    return ctx.client.request('PATCH /ext/channels/{id}', { path: { id: channel_id }, body })
  },
  'channel.follow': (ctx, p) => ctx.client.request('POST /ext/channels/follow', { body: p }),
  'folder.create': (ctx, p) => ctx.client.request('POST /ext/folders', { body: p }),
  'folder.update': (ctx, p) => ctx.client.request('PATCH /ext/folders/{id}', { path: { id: p.folder_id }, body: { favorite: p.favorite } }),
  'folders.reorder': (ctx, p) => ctx.client.request('POST /ext/folders/reorder', { body: { ids: p.ids } }),
  'change.undo': (ctx, p) => ctx.client.request('POST /ext/changes/{id}/undo', { path: { id: p.change_id } }),
  'playlists.get': (ctx, p) => ctx.client.request('GET /ext/playlists', { query: { video_id: p.video_id } }),
  'playlist.add': (ctx, p) => ctx.client.request('POST /ext/playlists/{id}/items', { path: { id: p.playlist_id }, body: { video_ids: p.video_ids } })
}

export function createLibraryModule(): BackgroundModule {
  return {
    MODULE,
    ROUTES,
    REAL_ROUTES,
    MESSAGES,
    register(ctx) {
      for (const type of MESSAGES) {
        ctx.router.onEnvelope(type, async (payload, sender) => {
          if (!senderAllowed(sender)) return fail('origin_forbidden', `${type}: not from this extension's popup or a YouTube page`, { reason: 'sender' })
          let clean: ExtRequests[typeof type]['req']
          try {
            clean = (CHECK[type] as (p: unknown) => ExtRequests[typeof type]['req'])(payload)
          } catch (e) {
            const field = e instanceof Invalid ? e.field : 'payload'
            return fail('invalid', `${type}: invalid ${field}`, { details: { field } })
          }
          const forward = FORWARD[type] as (c: BackgroundContext, p: unknown) => Promise<Envelope<unknown>>
          const res = await forward(ctx, clean)
          // fresh counters for every tab; not awaited (the bar already shows the change)
          if (res.ok && WRITES.has(type)) void ctx.refreshState().catch(() => undefined)
          return res as never
        })
      }
    }
  }
}

export const library: BackgroundModule = createLibraryModule()
