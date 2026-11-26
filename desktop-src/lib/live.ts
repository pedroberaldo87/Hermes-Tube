// Keeps the library on screen (panel, Manage, history) in step with writes made elsewhere — mostly the browser
// extension, whose server may run in another process (messaging gateway, routine script, plugin host). Events from that
// process may never reach this window, so they cannot be the guarantee (the same lesson as pages/cleanup/live.ts).
//
// What it does instead, only while a screen that shows the library is mounted:
//  - while the window is visible, reads the newest history entries every LIVE_POLL_MS (LIVE_POLL_IDLE_MS while the
//    window is visible but not focused); one small read, shared by every screen through the same cache key;
//  - when they changed (a new entry, or an entry undone), reads the library again (folders, channels, counters,
//    history) — so a move made in the browser shows up here within 10 s. Not when the only change is this window's own
//    (its writes already read again what they touched): a new entry by "you" right after a write made here, or an
//    entry this window undid;
//  - a hidden window does not poll; coming back to it (or focusing it) reads at once.
// Every write to channels and folders goes through the history (any actor), which is why its head is the pulse.
import { useValue } from '@hermes/plugin-sdk'
import { useEffect, useState } from 'react'
import type { ChangeRecord, RestRouteKey } from '../../shared/api-types'
import { maybePluginContext } from './ctx'
import { onShellReset } from './lifecycle'
import { invalidateRest, onRestWrite, restScope, useRest } from './rest'
import { $windowVisible } from './status'

/** Pace of the history read while the window is visible and focused (the bar for "shows up here" is 10 s). */
export const LIVE_POLL_MS = 8_000

/** Pace while the window is visible but another window has the focus. */
export const LIVE_POLL_IDLE_MS = 15_000

/** How many of the newest entries make the pulse (enough to see an undo of a recent change). */
const PULSE_ENTRIES = 10
const PULSE_ARGS = { query: { limit: PULSE_ENTRIES } }

/** How long a write made here can explain a new entry of "you" in the pulse. */
const OWN_WRITE_WINDOW_MS = 30_000

/** What is read again when the history head changes. */
export const LIVE_ROUTES: readonly RestRouteKey[] = ['GET /folders', 'GET /channels', 'GET /state', 'GET /status', 'GET /changes', 'GET /feed']

/** Signature of the newest entries: changes with a new entry or with an entry undone (or redone). */
export function changesSignature(items: readonly ChangeRecord[] | null | undefined): string | null {
  if (!Array.isArray(items)) return null
  return items.map((c) => `${c.id}:${c.undone_at ?? ''}`).join(',')
}

/** Last entries seen per connection/profile (shared by every mounted screen: one refresh per change). */
const seen = new Map<string, { signature: string; undone: ReadonlyMap<number, number | null> }>()

/** Per connection/profile: when this window's writes were accepted (not used up yet), and the entries it undid. */
const ownWrites = new Map<string, number[]>()
const ownUndone = new Map<string, Set<number>>()

onShellReset(() => {
  seen.clear()
  ownWrites.clear()
  ownUndone.clear()
})

onRestWrite((write) => {
  const times = ownWrites.get(write.scope) ?? []
  times.push(Date.now())
  ownWrites.set(write.scope, times)
  if (write.key === 'POST /changes/{id}/undo') {
    const ids = ownUndone.get(write.scope) ?? new Set<number>()
    const id = Number(write.path.id)
    if (Number.isFinite(id)) ids.add(id)
    const undone = (write.data as { undone?: Array<{ id?: unknown }> } | null)?.undone
    if (Array.isArray(undone)) for (const c of undone) if (typeof c?.id === 'number') ids.add(c.id)
    ownUndone.set(write.scope, ids)
  }
})

/**
 * Whether every change between two pulses was made by this window: each new entry is by "you" and matches a write made
 * here a moment ago (each write explains one entry), and each entry that changed its undone state was undone here.
 * Uses up the writes it matched.
 */
function onlyOwnChanges(scope: string, previous: ReadonlyMap<number, number | null>, items: readonly ChangeRecord[]): boolean {
  const fresh = items.filter((c) => !previous.has(c.id))
  const flipped = items.filter((c) => previous.has(c.id) && previous.get(c.id) !== (c.undone_at ?? null))
  const now = Date.now()
  const writes = (ownWrites.get(scope) ?? []).filter((at) => now - at <= OWN_WRITE_WINDOW_MS)
  const undone = ownUndone.get(scope) ?? new Set<number>()
  const own =
    fresh.length <= writes.length &&
    fresh.every((c) => c.actor === 'user' && (c.undone_at == null || undone.has(c.id))) &&
    flipped.every((c) => undone.has(c.id))
  ownWrites.set(scope, own ? writes.slice(fresh.length) : writes)
  return own
}

function documentFocused(): boolean {
  if (typeof document === 'undefined' || typeof document.hasFocus !== 'function') return true
  try {
    return document.hasFocus()
  } catch {
    return true
  }
}

/** The window has the focus, followed while mounted (ctx listeners: removed on unmount and on unload, plan A12). */
function useWindowFocused(): boolean {
  const [focused, setFocused] = useState(documentFocused)
  useEffect(() => {
    const ctx = maybePluginContext()
    if (!ctx || typeof window === 'undefined') return undefined
    const update = () => setFocused(documentFocused())
    const off = [ctx.addEventListener(window, 'focus', update), ctx.addEventListener(window, 'blur', update)]
    return () => off.forEach((f) => f())
  }, [])
  return focused
}

/**
 * Mount on a screen that shows the library. A hidden window turns the read off (and turning it back on reads at once,
 * the data being stale); a window without focus reads less often; focusing a visible window reads at once.
 */
export function useLibraryLive(enabled = true): void {
  // the window's visibility, bound once by the shell through the ctx (lib/status)
  const visible = useValue($windowVisible)
  const focused = useWindowFocused()
  const on = enabled && visible
  const pulse = useRest('GET /changes', PULSE_ARGS, { enabled: on, refetchInterval: on ? (focused ? LIVE_POLL_MS : LIVE_POLL_IDLE_MS) : false })
  const items = pulse.data?.items
  const signature = changesSignature(items)

  useEffect(() => {
    if (signature === null || !Array.isArray(items)) return
    const scope = restScope()
    const last = seen.get(scope)
    if (last?.signature === signature) return
    seen.set(scope, { signature, undone: new Map(items.map((c) => [c.id, c.undone_at ?? null])) })
    if (last === undefined) return
    if (onlyOwnChanges(scope, last.undone, items)) return
    void invalidateRest(...LIVE_ROUTES).catch(() => undefined)
    // `items` belongs to `signature`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  useEffect(() => {
    if (!on || typeof window === 'undefined') return undefined
    return maybePluginContext()?.addEventListener(window, 'focus', () => void invalidateRest('GET /changes').catch(() => undefined))
  }, [on])
}
