// The interface texts for tests and the preview, read from the source files (desktop-src/locales) — never part of
// plugin.js. `registerLocales(ctx)` puts both languages on a mock ctx the way lib/texts.ts does after `GET /texts`
// (same `acceptTexts`), so a screen test renders real text at once; `textsAnswer`/`serveTexts` answer the route the
// way the plugin does, for tests and previews that go through the real loading.
import type { PluginContext } from '@hermes/plugin-sdk'
import type { DesktopTexts } from '../../shared/api-types'
import { type LocaleFolder, NAMESPACES, type NamespaceMessages, registerEmbeddedTexts } from '../lib/i18n'
import { acceptTexts } from '../lib/texts'

import enChat from '../locales/en/chat.json'
import enChrome from '../locales/en/chrome.json'
import enCleanup from '../locales/en/cleanup.json'
import enCommon from '../locales/en/common.json'
import enHistory from '../locales/en/history.json'
import enHome from '../locales/en/home.json'
import enManage from '../locales/en/manage.json'
import enOnboarding from '../locales/en/onboarding.json'
import enOrganize from '../locales/en/organize.json'
import enPanes from '../locales/en/panes.json'
import enTabEditor from '../locales/en/tab-editor.json'
import enTheme from '../locales/en/theme.json'
import enWatch from '../locales/en/watch.json'
import ptChat from '../locales/pt-BR/chat.json'
import ptChrome from '../locales/pt-BR/chrome.json'
import ptCleanup from '../locales/pt-BR/cleanup.json'
import ptCommon from '../locales/pt-BR/common.json'
import ptHistory from '../locales/pt-BR/history.json'
import ptHome from '../locales/pt-BR/home.json'
import ptManage from '../locales/pt-BR/manage.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import ptOrganize from '../locales/pt-BR/organize.json'
import ptPanes from '../locales/pt-BR/panes.json'
import ptTabEditor from '../locales/pt-BR/tab-editor.json'
import ptTheme from '../locales/pt-BR/theme.json'
import ptWatch from '../locales/pt-BR/watch.json'

/** Every namespace of each language, as in the files. */
export const TEXTS = {
  en: {
    common: enCommon,
    home: enHome,
    manage: enManage,
    history: enHistory,
    cleanup: enCleanup,
    panes: enPanes,
    chrome: enChrome,
    'tab-editor': enTabEditor,
    onboarding: enOnboarding,
    organize: enOrganize,
    theme: enTheme,
    chat: enChat,
    watch: enWatch
  },
  'pt-BR': {
    common: ptCommon,
    home: ptHome,
    manage: ptManage,
    history: ptHistory,
    cleanup: ptCleanup,
    panes: ptPanes,
    chrome: ptChrome,
    'tab-editor': ptTabEditor,
    onboarding: ptOnboarding,
    organize: ptOrganize,
    theme: ptTheme,
    chat: ptChat,
    watch: ptWatch
  }
} as unknown as Record<LocaleFolder, NamespaceMessages>

/** Plugin version the fake answers carry. */
export const TEXTS_VERSION = '0.0.0-test'

/** What `GET /texts?locale=<folder>` answers (fresh objects: a test may change them). */
export function textsAnswer(folder: LocaleFolder, version = TEXTS_VERSION): DesktopTexts {
  return { locale: folder, version, namespaces: JSON.parse(JSON.stringify(TEXTS[folder])) } as DesktopTexts
}

/** The `/texts?locale=…` envelope for a `ctx.rest` path, or `undefined` when the path is another route. */
export function textsEnvelope(path: string): unknown {
  const [route, query] = path.split('?')
  if (route !== '/texts') return undefined
  const asked = (new URLSearchParams(query ?? '').get('locale') ?? '').toLowerCase()
  const folder = (['en', 'pt-BR'] as const).find((l) => l.toLowerCase() === asked)
  if (!folder) return { ok: false, error: { code: 'invalid', message: 'locale must be one of en, pt-BR', details: { field: 'locale' } } }
  return { ok: true, data: textsAnswer(folder) }
}

/** Wraps a `ctx.rest` handler so it also answers `GET /texts` like the plugin. */
export function serveTexts<A extends unknown[]>(handler: (path: string, ...rest: A) => unknown): (path: string, ...rest: A) => unknown {
  return (path: string, ...rest: A) => textsEnvelope(path) ?? handler(path, ...rest)
}

/** Both languages on `ctx`, ready (as if `GET /texts` had answered for each). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function registerLocales(ctx: PluginContext | any): () => void {
  registerEmbeddedTexts(ctx)
  acceptTexts('en', textsAnswer('en'), ctx)
  acceptTexts('pt-BR', textsAnswer('pt-BR'), ctx)
  return () => undefined
}

/** Every `<ns>.<path>` leaf key of the texts. */
function allKeys(): Set<string> {
  const out = new Set<string>()
  const walk = (node: unknown, prefix: string) => {
    if (typeof node === 'string') out.add(prefix)
    else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, `${prefix}.${k}`)
  }
  for (const loc of ['en', 'pt-BR'] as const) for (const [ns, tree] of Object.entries(TEXTS[loc])) walk(tree, ns)
  return out
}

const KEY_LIKE = new RegExp(`^(${NAMESPACES.join('|')})\\.[A-Za-z0-9_.-]+$`)

/** Technical keys visible in `root` (text and the attributes a person reads). */
export function technicalKeys(root: Element, keys = allKeys()): string[] {
  const seen: string[] = []
  const check = (value: string | null | undefined) => {
    const v = (value ?? '').trim()
    if (!v) return
    if (KEY_LIKE.test(v)) seen.push(v)
    // a known key inside a sentence: keys are made of [A-Za-z0-9_.-], so it is one of the "words"
    for (const word of v.match(/[A-Za-z0-9_.-]+/g) ?? []) {
      const w = word.replace(/\.+$/, '')
      if (w.includes('.') && keys.has(w)) seen.push(w)
    }
  }
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) check(n.textContent)
  for (const el of root.querySelectorAll('*')) for (const a of ['title', 'aria-label', 'placeholder', 'alt']) check(el.getAttribute(a))
  return [...new Set(seen)]
}
