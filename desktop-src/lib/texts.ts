// The interface texts, loaded from the plugin instead of shipped in plugin.js.
//
// `GET /texts?locale=<folder>` answers every namespace of one language (read by the plugin from its copy of
// desktop-src/locales) and the plugin version. It goes through `restCall` → `ctx.rest`, the same way as every other
// call of the Desktop: with Hermes on another computer, plugin.js and the texts come from that same Hermes.
//
//  - Nothing here runs in `register()` (no network there): the first surface that mounts (components/TextsGate) asks
//    for the language the app shows; the other surfaces share that one request.
//  - Each language is asked once and kept: switching the app language asks for the other one, once.
//  - A failure is tried again once after TEXTS_RETRY_MS, then the surface shows the error with "Try again".
//  - A Hermes left open while the plugin was updated from its first version still holds that version's REST router:
//    it mounted one route per entry of the first version's table when Hermes started and is never loaded again, so
//    `GET /texts` is a bare 404 there (or, on a later router, the plugin's `unknown route` envelope) until Hermes
//    restarts. The texts then come through `GET /status?texts=<locale>`, a route the first version mounts that reaches
//    the current code. An answer without texts may come from the code generation being swapped out right then (the
//    update is picked up by the first requests after it lands, and one of them may still be served by the old code), so
//    `GET /status?texts=` is asked again a few times, with short waits, for up to TEXTS_CONFIRM_MS. Only when it still
//    brings no texts (the code running is older than this plugin.js) the surface asks for a restart
//    (`TextsNeedRestart`), with no second try.
//  - The connected Hermes has no HermesTube at all (its server answers `404 {"detail":"Plugin not found"}` for every
//    route of the plugin, `isPluginAbsent` in lib/rest.ts): that is not an update waiting for a restart. No second
//    try and no `GET /status?texts=`; the surface says the plugin is not installed on that Hermes.
//  - The answer is registered with `ctx.i18n.register` (the SDK re-renders its `usePluginI18n` users on a late
//    registration and merges it over the embedded strings of lib/i18n.ts).
import { atom, useValue } from '@hermes/plugin-sdk'
import { useEffect } from 'react'
import type { DesktopTexts } from '../../shared/api-types'
import { noteStatus } from './build'
import { maybePluginContext } from './ctx'
import { LOCALES, type LocaleFolder, type NamespaceMessages, bundlesFor, setLoadedEnglish } from './i18n'
import { onShellReset } from './lifecycle'
import { TubeApiError, isMissingRoute, isPluginAbsent, restCall } from './rest'

/** Wait before the one automatic new try of a failed request. */
export const TEXTS_RETRY_MS = 600

/**
 * How long `GET /status?texts=` keeps being asked while its answers bring no texts, before the surface asks for a
 * restart. Longer than the plugin's own code check (one every 2 s), so the new code has its chance to answer.
 */
export const TEXTS_CONFIRM_MS = 5000

/** Waits between those asks (the last one repeats). */
export const TEXTS_CONFIRM_STEPS_MS: readonly number[] = [150, 300, 600, 1000]

export type TextsStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface TextsState {
  status: TextsStatus
  /** What the last request threw (status `error`). */
  error: unknown
  /** Plugin version that answered (`GET /texts` `version`). */
  version: string | null
}

const IDLE: TextsState = { status: 'idle', error: null, version: null }

function initial(): Record<LocaleFolder, TextsState> {
  return Object.fromEntries(LOCALES.map((l) => [l, IDLE])) as Record<LocaleFolder, TextsState>
}

/** State of each language's texts. */
export const $texts = atom<Record<LocaleFolder, TextsState>>(initial())

const loaded: Partial<Record<LocaleFolder, NamespaceMessages>> = {}
const inflight: Partial<Record<LocaleFolder, Promise<void>>> = {}
/** Bumped by a reset: a request started before it lands nowhere. */
let generation = 0

setLoadedEnglish(() => loaded.en)

onShellReset(() => {
  generation++
  for (const l of LOCALES) {
    delete loaded[l]
    delete inflight[l]
  }
  $texts.set(initial())
})

function setState(folder: LocaleFolder, next: TextsState): void {
  $texts.set({ ...$texts.get(), [folder]: next })
}

export function textsState(folder: LocaleFolder): TextsState {
  return $texts.get()[folder]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Takes a `GET /texts` answer for `folder`: registers its namespaces on ctx and marks the language ready. An answer
 * for another language, or without namespaces, is refused (throws `internal`).
 */
export function acceptTexts(folder: LocaleFolder, data: DesktopTexts, ctx = maybePluginContext()): void {
  if (!isPlainObject(data) || data.locale !== folder || !isPlainObject(data.namespaces)) {
    throw new TubeApiError({ code: 'internal', message: `invalid texts answer for ${folder}` })
  }
  const namespaces: NamespaceMessages = {}
  for (const [ns, tree] of Object.entries(data.namespaces)) {
    if (isPlainObject(tree)) (namespaces as Record<string, unknown>)[ns] = tree
  }
  loaded[folder] = namespaces
  if (typeof ctx?.i18n?.register === 'function') ctx.i18n.register(bundlesFor(folder, namespaces))
  setState(folder, { status: 'ready', error: null, version: typeof data.version === 'string' ? data.version : null })
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Neither `GET /texts` nor `GET /status?texts=` brought the texts (the latter asked again for TEXTS_CONFIRM_MS): the
 * code running in Hermes is older than this plugin.js, or its routes are not there at all. Only a restart of Hermes
 * changes that.
 */
export class TextsNeedRestart extends Error {
  constructor(readonly reason: unknown = null) {
    super('the running Hermes has no route for the interface texts yet')
    this.name = 'TextsNeedRestart'
  }
}

/**
 * `folder`'s texts through `GET /status?texts=` (for a Hermes whose router has no `GET /texts`). An answer without
 * texts is asked again (TEXTS_CONFIRM_STEPS_MS) until TEXTS_CONFIRM_MS runs out: right after an update the old code
 * may still answer once or twice. `null`: a reset happened meanwhile (the answer lands nowhere).
 */
async function textsFromStatus(folder: LocaleFolder, gen: number): Promise<DesktopTexts | null> {
  const end = Date.now() + TEXTS_CONFIRM_MS
  for (let ask = 0; ; ask++) {
    let data: unknown
    try {
      data = await restCall('GET /status', { query: { texts: folder } })
    } catch (e) {
      if (isMissingRoute(e) && !isPluginAbsent(e)) throw new TextsNeedRestart(e)
      throw e
    }
    if (gen !== generation) return null
    noteStatus(data)
    const texts = isPlainObject(data) ? data.texts : undefined
    if (texts !== undefined && texts !== null) return texts as DesktopTexts
    const step = TEXTS_CONFIRM_STEPS_MS[Math.min(ask, TEXTS_CONFIRM_STEPS_MS.length - 1)]
    if (Date.now() + step > end) throw new TextsNeedRestart()
    await wait(step)
    if (gen !== generation) return null
  }
}

/** Asks the plugin for `folder` once (a ready or loading language is left alone). Never rejects. */
export function ensureTexts(folder: LocaleFolder): Promise<void> {
  const state = textsState(folder)
  if (state.status === 'ready') return Promise.resolve()
  const running = inflight[folder]
  if (running) return running
  const gen = generation
  setState(folder, { ...state, status: 'loading', error: null })
  const run = (async () => {
    let error: unknown = null
    // `GET /texts` is missing on this Hermes (it stays missing until a restart): the new try goes to /status directly
    let viaStatus = false
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await wait(TEXTS_RETRY_MS)
      if (gen !== generation) return
      try {
        if (!viaStatus) {
          try {
            const data = await restCall('GET /texts', { query: { locale: folder } })
            if (gen !== generation) return
            acceptTexts(folder, data)
            return
          } catch (e) {
            if (!isMissingRoute(e) || isPluginAbsent(e)) throw e
            viaStatus = true
          }
        }
        const data = await textsFromStatus(folder, gen)
        if (data === null || gen !== generation) return
        acceptTexts(folder, data)
        return
      } catch (e) {
        error = e
        // no route brings the texts until Hermes restarts, or that Hermes has no HermesTube: no second try
        if (e instanceof TextsNeedRestart || isPluginAbsent(e)) break
      }
    }
    if (gen === generation) setState(folder, { ...textsState(folder), status: 'error', error })
  })().finally(() => {
    if (inflight[folder] === run) delete inflight[folder]
  })
  inflight[folder] = run
  return run
}

/** "Try again" of the error state: a new request for `folder`. */
export function retryTexts(folder: LocaleFolder): Promise<void> {
  if (textsState(folder).status === 'error') setState(folder, { ...textsState(folder), status: 'idle' })
  return ensureTexts(folder)
}

/** State of `folder`'s texts for a component; asks for them when needed (on mount, never in `register()`). */
export function useTexts(folder: LocaleFolder): TextsState {
  const all = useValue($texts)
  const state = all[folder]
  const status = state.status
  useEffect(() => {
    if (status === 'idle') void ensureTexts(folder)
  }, [folder, status])
  return state
}

/**
 * The texts cannot arrive until Hermes restarts (`TextsNeedRestart`: neither `GET /texts` nor `GET /status?texts=`
 * brought them). The surface asks for a restart instead of saying the texts could not be loaded.
 */
export function isOlderPlugin(error: unknown): boolean {
  return error instanceof TextsNeedRestart
}
