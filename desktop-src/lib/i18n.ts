// Plugin i18n: one namespace per area (`locales/<locale>/<ns>.json`), registered through `ctx.i18n.register` and read
// with `useT('<ns>')` → key `<ns>.<path>`. JSON strings with `{name}` are interpolated here (JSON cannot carry
// functions). `common` belongs to the shell.
//
// plugin.js does NOT carry the texts: lib/texts.ts asks the plugin (`GET /texts`) for the language the app shows and
// registers the answer. Only a few short strings are embedded (EMBEDDED, picked from the same JSON files with named
// imports, so the bundler keeps nothing else of them): what `register()` labels with before any network (⌘K commands,
// the page and pane titles) and what the loading/error state needs to show in either language.
import { usePluginI18n, type PluginContext, type PluginMessages } from '@hermes/plugin-sdk'
import { useCallback } from 'react'
import type { ApiError } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { staleScreenNow } from './build'
import { maybePluginContext } from './ctx'

import { palette as enChromePalette } from '../locales/en/chrome.json'
import {
  error_title as enErrorTitle,
  loading as enLoading,
  pane as enPane,
  plugin_name as enPluginName,
  retry as enRetry,
  stale_screen as enStaleScreen,
  plugin_absent as enPluginAbsent,
  plugin_absent_unnamed as enPluginAbsentUnnamed,
  texts_unavailable as enTextsUnavailable,
  update_restart as enUpdateRestart
} from '../locales/en/common.json'
import { palette as enPanesPalette } from '../locales/en/panes.json'
import { palette as ptChromePalette } from '../locales/pt-BR/chrome.json'
import {
  error_title as ptErrorTitle,
  loading as ptLoading,
  pane as ptPane,
  plugin_name as ptPluginName,
  retry as ptRetry,
  stale_screen as ptStaleScreen,
  plugin_absent as ptPluginAbsent,
  plugin_absent_unnamed as ptPluginAbsentUnnamed,
  texts_unavailable as ptTextsUnavailable,
  update_restart as ptUpdateRestart
} from '../locales/pt-BR/common.json'
import { palette as ptPanesPalette } from '../locales/pt-BR/panes.json'

/** Locale folders (the files live in `locales/<LOCALE>/`; the plugin serves the same names). */
export const LOCALES = ['en', 'pt-BR'] as const

export type LocaleFolder = (typeof LOCALES)[number]

/** Ids the Portuguese bundle is registered under (the app uses lowercase ids, e.g. `pt-br`). */
export const PT_LOCALE_IDS = ['pt-br', 'pt-BR', 'pt'] as const

export const NAMESPACES = [
  'common',
  'home',
  'manage',
  'history',
  'cleanup',
  'panes',
  'chrome',
  'tab-editor',
  'onboarding',
  'organize',
  'theme',
  'chat',
  'watch'
] as const

export type Namespace = (typeof NAMESPACES)[number]

/** Source area that owns each namespace. */
export const NAMESPACE_OWNERS: Record<Namespace, string> = {
  common: 'components',
  home: 'pages/home',
  manage: 'pages/manage',
  history: 'dialogs/history',
  cleanup: 'pages/cleanup',
  panes: 'panes',
  chrome: 'chrome', // chip and ⌘K
  'tab-editor': 'dialogs/tab-editor',
  onboarding: 'dialogs/onboarding',
  organize: 'dialogs/organize',
  theme: 'dialogs/theme',
  chat: 'chat',
  watch: 'pages/watch' // "Watching" screen and the "Open videos" setting
}

/** Messages of some namespaces of one locale. */
export type NamespaceMessages = Partial<Record<Namespace, PluginMessages>>

const asMessages = (v: unknown) => v as PluginMessages

/**
 * The only texts inside plugin.js (both languages): plugin name, loading, error state ("Try again", the update,
 * "not installed on the connected Hermes" and "could not load the texts" lines), the reload notice of a screen older than the code on disk (lib/build.ts; it
 * must read right whatever texts the newer code serves) and the labels `register()` needs before any network (⌘K,
 * pane title).
 */
export const EMBEDDED: Record<LocaleFolder, NamespaceMessages> = {
  en: {
    common: asMessages({
      plugin_name: enPluginName,
      loading: enLoading,
      retry: enRetry,
      error_title: enErrorTitle,
      texts_unavailable: enTextsUnavailable,
      update_restart: enUpdateRestart,
      plugin_absent: enPluginAbsent,
      plugin_absent_unnamed: enPluginAbsentUnnamed,
      stale_screen: enStaleScreen,
      pane: enPane
    }),
    chrome: asMessages({ palette: enChromePalette }),
    panes: asMessages({ palette: enPanesPalette })
  },
  'pt-BR': {
    common: asMessages({
      plugin_name: ptPluginName,
      loading: ptLoading,
      retry: ptRetry,
      error_title: ptErrorTitle,
      texts_unavailable: ptTextsUnavailable,
      update_restart: ptUpdateRestart,
      plugin_absent: ptPluginAbsent,
      plugin_absent_unnamed: ptPluginAbsentUnnamed,
      stale_screen: ptStaleScreen,
      pane: ptPane
    }),
    chrome: asMessages({ palette: ptChromePalette }),
    panes: asMessages({ palette: ptPanesPalette })
  }
}

/** Folder whose texts the app shows for an app locale id (the Portuguese ids → `pt-BR`; any other → `en`). */
export function localeFolder(appLocale: string | null | undefined): LocaleFolder {
  return (PT_LOCALE_IDS as readonly string[]).includes(appLocale ?? '') ? 'pt-BR' : 'en'
}

/** The SDK bundles for one folder: `en` → `en`; `pt-BR` → every Portuguese id. */
export function bundlesFor(folder: LocaleFolder, messages: NamespaceMessages): Record<string, PluginMessages> {
  const tree = messages as unknown as PluginMessages
  if (folder === 'en') return { en: tree }
  const out: Record<string, PluginMessages> = {}
  for (const id of PT_LOCALE_IDS) out[id] = tree
  return out
}

/** Registers the embedded texts on ctx (no network; `register()` calls this). The full texts come from lib/texts.ts. */
export function registerEmbeddedTexts(ctx: PluginContext): void {
  if (typeof ctx.i18n?.register !== 'function') return // old host: tNow falls back to EMBEDDED/loaded EN
  ctx.i18n.register({ ...bundlesFor('en', EMBEDDED.en), ...bundlesFor('pt-BR', EMBEDDED['pt-BR']) })
}

export type Vars = Record<string, string | number>

/** Replaces `{name}` with the values; placeholders without a value are left as they are. */
export function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m))
}

export type Translate = (key: string, vars?: Vars) => string

function lookup(tree: unknown, path: string): string | undefined {
  let node = tree
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object') return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' ? node : undefined
}

/** English texts lib/texts.ts loaded (for a host without `ctx.i18n`); set by lib/texts.ts. */
let loadedEnglish: () => NamespaceMessages | undefined = () => undefined

export function setLoadedEnglish(source: () => NamespaceMessages | undefined): void {
  loadedEnglish = source
}

/**
 * What a key the registry does not have shows: the loaded English (a host without `ctx.i18n`), the embedded English,
 * else nothing — never the technical key. A key goes missing when the texts and plugin.js come from different plugin
 * versions (the Desktop left open across an update) or before the texts arrive.
 */
function fallback(ns: Namespace, key: string): string {
  return lookup(loadedEnglish()?.[ns], key) ?? lookup(EMBEDDED.en[ns], key) ?? ''
}

/** Reactive translator for a namespace: `t('chip.new', {count: 3})` → `common.chip.new`. */
export function useT(ns: Namespace = 'common'): Translate {
  const pt = usePluginI18n(PLUGIN_ID)
  return useCallback(
    (key: string, vars?: Vars) => {
      const full = `${ns}.${key}`
      const hit = pt(full)
      return interpolate(typeof hit === 'string' && hit !== full ? hit : fallback(ns, key), vars)
    },
    [pt, ns]
  )
}

/** Translation outside React (registration, commands). Same fallbacks as `useT`. */
export function tNow(ns: Namespace, key: string, vars?: Vars): string {
  const full = `${ns}.${key}`
  const t = maybePluginContext()?.i18n?.t
  const hit = typeof t === 'function' ? t(full) : full
  return interpolate(typeof hit === 'string' && hit !== full ? hit : fallback(ns, key), vars)
}

/**
 * Readable message for a contract error: `common.errors.<code>`, otherwise the backend message. A route the running
 * server does not have yet (the plugin's `unknown route` envelope, after an update) asks for a restart, unless the
 * screen is the older side (lib/build.ts): then the reload notice says what to do and a restart would not help.
 */
export function errorText(t: Translate, error: Pick<ApiError, 'code' | 'message'>): string {
  const missing = (text: string, key: string) => !text || text === key || text === `common.${key}`
  if (error.code === 'not_found' && error.message === 'unknown route' && !staleScreenNow()) {
    const restart = t('update_restart')
    if (!missing(restart, 'update_restart')) return restart
  }
  const key = `errors.${error.code}`
  const text = t(key)
  return missing(text, key) ? error.message : text
}
