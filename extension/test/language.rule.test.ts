// One language rule for every surface of the extension: before pairing, the browser's language; once paired, the
// language Hermes reports (`ExtState.language`, kept in the state cache). The popup, the welcome tab, the
// "reading your subscriptions" notice, the YouTube sidebar and the service worker resolve it the same way and switch
// together when the reported language changes, without reloading anything.
import { h, render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtState } from '../../shared/api-types'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { createSidebarModule } from '../src/content/sidebar/index'
import { showSyncOverlay } from '../src/content/sync-overlay'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { startContent, type ContentRuntime } from '../src/lib/content'
import { catalog, getLanguage, setLanguage } from '../src/lib/i18n'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { App } from '../src/popup/App'
import { chromeFake } from './setup-chrome'
import { FakeNet } from './setup-net'
import { closedRootOf } from '../src/lib/closed-shadow'

type Fs = { readdirSync(p: string, o: { withFileTypes: true }): Array<{ name: string; isDirectory(): boolean }>; readFileSync(p: string, enc: 'utf8'): string }
const fs = (): Promise<Fs> => import('node:fs' as string) as Promise<Fs>
const SRC = `${(import.meta as unknown as { dirname: string }).dirname.replace(/\/test$/, '')}/src`

const state = (language: string, over: Partial<ExtState> = {}): ExtState => ({ ...EXT_STATE_EXAMPLE, language, ...over })

/** Writes the state cache the way the service worker does (pairing, 30 s alarm). */
async function cacheState(s: ExtState | null): Promise<void> {
  if (s) await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: { state: s, fetched_at: Date.now() } })
  else await chrome.storage.local.clear() // unpairing erases everything
  await chromeFake().flush()
}

let browser = 'pt-BR'
beforeEach(() => {
  browser = 'pt-BR'
  vi.spyOn(navigator, 'language', 'get').mockImplementation(() => browser)
  setLanguage(null)
})

afterEach(() => {
  document.body.innerHTML = ''
  setLanguage('en')
})

// ------------------------------------------------------------------ popup and welcome tab

describe('popup and welcome tab', () => {
  let root: HTMLElement

  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        await chromeFake().flush()
        await new Promise((r) => setTimeout(r, 2))
      })
    }
  }

  beforeEach(() => {
    root = document.createElement('div')
    document.body.appendChild(root)
  })

  afterEach(() => {
    render(null, root)
  })

  it('not paired: the browser language; paired: switches to the Hermes language without reopening; unpaired: back to the browser', async () => {
    await act(async () => {
      render(h(App, { now: () => Date.now() }), root)
    })
    await settle()
    expect(root.textContent).toContain(catalog('pt-BR', 'popup').where_code)
    expect(document.documentElement.lang).toBe('pt-BR')

    await act(async () => cacheState(state('en')))
    await settle()
    expect(root.textContent).toContain(catalog('en', 'popup').where_code)
    expect(root.textContent).not.toContain(catalog('pt-BR', 'popup').where_code)
    expect(document.documentElement.lang).toBe('en')

    await act(async () => cacheState(null))
    await settle()
    expect(root.textContent).toContain(catalog('pt-BR', 'popup').where_code)
    expect(document.documentElement.lang).toBe('pt-BR')
  })
})

// ------------------------------------------------------------------ YouTube page: sidebar and the reading notice

const entry = (href: string, title: string, avatar = false) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"${avatar ? ' hidden=""' : ''}></yt-icon><yt-img-shadow${avatar ? '' : ' hidden=""'}></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`
const section = (id: string, items: string) => `<ytd-guide-section-renderer data-test="${id}"><h3 hidden=""></h3><div id="items">${items}</div></ytd-guide-section-renderer>`
const GUIDE = `<ytd-app guide-persistent-and-visible=""><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">${
  section('home', entry('/', 'Home') + entry('/shorts/', 'Shorts')) +
  section('subs', entry('/feed/subscriptions', 'Subscriptions') + entry('/@veritasium', 'Veritasium', true))
}</div></ytd-guide-renderer></div></tp-yt-app-drawer></ytd-app>`

// the database keeps the built-in tabs under a fixed (Portuguese) name; whoever shows them translates by id
const TABS = [
  { tab_id: 'all-new', name: 'Tudo novo', count: 3, icon: null },
  { tab_id: 'favorites', name: 'Favoritos', count: 1, icon: null },
  { tab_id: 'tab_x', name: 'Rust talks', count: 0, icon: null }
]

describe('YouTube page', () => {
  let rt: ContentRuntime | null = null
  afterEach(() => {
    rt?.dispose()
    rt = null
  })

  const settle = async () => {
    for (let i = 0; i < 4; i++) await chromeFake().flush()
  }

  it('sidebar: built-in tabs in the Hermes language, and the whole section switches live when it changes', async () => {
    document.body.innerHTML = GUIDE
    await cacheState(state('en', { tabs: TABS, folders: [] }))
    const roots: ShadowRoot[] = []
    const sidebar = createSidebarModule({ inspect: (kind, root) => kind === 'section' && roots.push(root) })
    rt = await startContent({ modules: [sidebar], url: () => new URL('https://www.youtube.com/') })
    await settle()
    const labels = () => [...roots[0].querySelectorAll('[data-key^="t:"] .label')].map((el) => el.textContent)
    expect(labels()).toEqual([catalog('en', 'sidebar').tab_all_new, catalog('en', 'sidebar').tab_favorites, 'Rust talks'])
    expect(labels()).toEqual(['All new', 'Favorites', 'Rust talks'])

    await cacheState(state('pt-BR', { tabs: TABS, folders: [] }))
    await settle()
    expect(labels()).toEqual(['Tudo novo', 'Favoritos', 'Rust talks'])
    expect(roots).toHaveLength(1) // same section, not remounted
  })

  it('the "reading your subscriptions" notice switches live with the rest', async () => {
    await cacheState(state('pt-BR'))
    rt = await startContent({ modules: [], url: () => new URL('https://www.youtube.com/feed/channels') })
    const overlay = showSyncOverlay({ onCancel() {} })
    const text = () => closedRootOf(document.querySelector('tube-sync-overlay'))!.textContent ?? ''
    expect(text()).toContain(catalog('pt-BR', 'sync').overlay_title)
    overlay.update(2)

    await cacheState(state('en'))
    await settle()
    expect(text()).toContain(catalog('en', 'sync').overlay_title)
    expect(text()).toContain(catalog('en', 'sync').overlay_cancel)
    expect(text()).not.toContain(catalog('pt-BR', 'sync').overlay_title)
    expect(text()).toContain('2')
    overlay.remove()
  })
})

// ------------------------------------------------------------------ service worker

describe('service worker', () => {
  it('wakes up with the Hermes language from the cache (before any new request), and the browser one after unpairing', async () => {
    browser = 'en-US'
    setLanguage(null)
    await cacheState(state('pt-BR'))
    const client = new ExtClient({ fetch: new FakeNet().fetch, store: chromeConnectionStore(), now: () => 1 })
    createBackground({ client, modules: [], now: () => 1 }).start()
    await chromeFake().flush()
    expect(getLanguage()).toBe('pt-BR')

    await cacheState(null)
    expect(getLanguage()).toBe('en')
  })

  it('unpairing while a state read is in flight: the late answer writes no cache back and every surface stays on the browser language', async () => {
    browser = 'en-US'
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { token: 'tok_1', port: 47615 } })
    await cacheState(state('pt-BR'))
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const client = {
      status: async () => ({ state: 'connected' }),
      request: async () => {
        await gate
        return { ok: true, data: state('pt-BR') }
      }
    } as unknown as ExtClient
    const bg = createBackground({ client, modules: [], now: () => 1 })
    const seen: ExtState[] = []
    bg.ctx.onState((s) => void seen.push(s))
    bg.start()
    await chromeFake().flush()
    expect(getLanguage()).toBe('pt-BR')
    // a content script on a YouTube tab follows the cache too
    rtAfterUnpair = await startContent({ modules: [], url: () => new URL('https://www.youtube.com/') })

    const read = bg.refreshState() // the 30 s alarm, say
    await cacheState(null) // the person unpairs meanwhile: everything erased
    expect(getLanguage()).toBe('en')
    release()
    await read
    await chromeFake().flush()

    expect(chromeFake().storage.has(STORAGE_KEYS.stateCache)).toBe(false)
    expect(getLanguage()).toBe('en')
    expect(seen).toEqual([])
  })

  it('a new pairing during the read: the answer for the old pairing is dropped too', async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { token: 'tok_old', port: 47615 } })
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const client = {
      status: async () => ({ state: 'connected' }),
      request: async () => {
        await gate
        return { ok: true, data: state('pt-BR') }
      }
    } as unknown as ExtClient
    const bg = createBackground({ client, modules: [], now: () => 1 })
    const read = bg.refreshState()
    await chrome.storage.local.clear()
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { token: 'tok_new', port: 47615 } })
    release()
    await read
    await chromeFake().flush()
    expect(chromeFake().storage.has(STORAGE_KEYS.stateCache)).toBe(false)
  })

  it('control: with the pairing unchanged, the answer is cached and applied', async () => {
    browser = 'en-US'
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { token: 'tok_1', port: 47615 } })
    const client = { status: async () => ({ state: 'connected' }), request: async () => ({ ok: true, data: state('pt-BR') }) } as unknown as ExtClient
    const bg = createBackground({ client, modules: [], now: () => 1 })
    await bg.refreshState()
    await chromeFake().flush()
    expect(chromeFake().storage.has(STORAGE_KEYS.stateCache)).toBe(true)
    expect(getLanguage()).toBe('pt-BR')
  })
})

let rtAfterUnpair: ContentRuntime | null = null
afterEach(() => {
  rtAfterUnpair?.dispose()
  rtAfterUnpair = null
})

// ------------------------------------------------------------------ one path

describe('one path', () => {
  it('no surface picks the language on its own: setLanguage is only called by the shared rule', async () => {
    const f = await fs()
    const files: string[] = []
    const walk = (dir: string) => {
      for (const e of f.readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`
        if (e.isDirectory()) walk(p)
        else if (/\.tsx?$/.test(e.name)) files.push(p)
      }
    }
    walk(SRC)
    const callers = files
      .filter((p) => !p.endsWith('/lib/i18n.ts') && !p.endsWith('/lib/language.ts'))
      .filter((p) => /\bsetLanguage\s*\(/.test(f.readFileSync(p, 'utf8')))
      .map((p) => p.slice(SRC.length + 1))
    expect(callers).toEqual([])
  })

  it('nor around the rule: no other file names setLanguage (an aliased import too) or reads the browser language itself', async () => {
    const f = await fs()
    const files: string[] = []
    const walk = (dir: string) => {
      for (const e of f.readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`
        if (e.isDirectory()) walk(p)
        else if (/\.tsx?$/.test(e.name)) files.push(p)
      }
    }
    walk(SRC)
    expect(files.length).toBeGreaterThan(20)
    const offenders = files
      .filter((p) => !p.endsWith('/lib/i18n.ts') && !p.endsWith('/lib/language.ts'))
      .filter((p) => /\bsetLanguage\b|\bnavigator\s*\.\s*languages?\b|\bgetUILanguage\b/.test(f.readFileSync(p, 'utf8')))
      .map((p) => p.slice(SRC.length + 1))
    expect(offenders).toEqual([])
  })
})
