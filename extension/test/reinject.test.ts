// Open YouTube tabs after the extension is installed, reloaded or updated (chrome://extensions → Reload).
// Chrome does not run the manifest content script again in tabs that are already open, and the script left in them
// is orphaned (its extension context is gone). So:
//  - on install and update the service worker injects content.js into every open YouTube tab, with the permissions the
//    manifest already has (`scripting`, `tabs`, the YouTube host);
//  - a new copy of the content script takes over: the previous copy in the same page detaches everything (modules,
//    listeners) and goes inert, even when its chrome APIs already throw;
//  - the sidebar never shows twice: hosts left by an older copy are removed, and an older copy that keeps putting its
//    host back (versions without the takeover) gives up on its own.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import type { ExtState } from '../../shared/api-types'
import { REINJECT_TAB_TIMEOUT_MS, reinjectContentScripts } from '../src/background/reinject'
import { createSidebarModule } from '../src/content/sidebar/index'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { startContent, type ContentContext, type ContentModule } from '../src/lib/content'
import { t } from '../src/lib/i18n'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake, installChromeFake, type FakeTab } from './setup-chrome'
import { FakeNet } from './setup-net'

type Fs = { readFileSync(p: string, enc: 'utf8'): string }
const fs = (): Promise<Fs> => import('node:fs' as string) as Promise<Fs>
const EXT = (import.meta as unknown as { dirname: string }).dirname.replace(/\/test$/, '')

async function realManifest(): Promise<Record<string, unknown>> {
  return JSON.parse((await fs()).readFileSync(`${EXT}/manifest.json`, 'utf8')) as Record<string, unknown>
}

// ------------------------------------------------------------------ service worker: re-inject on install/update

/** `chrome.tabs.query({url})` with Chrome's match patterns (the fake ignores filters). */
function queryByUrl(): void {
  const all = () => [...chromeFake().tabs.values()]
  const matches = (pattern: string, url: string) => new RegExp(`^${pattern.replace(/[.?+^$()[\]{}|\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(url)
  ;(chrome.tabs as unknown as { query: unknown }).query = async (q: { url?: string | string[] } = {}) => {
    const patterns = q.url === undefined ? null : Array.isArray(q.url) ? q.url : [q.url]
    return all().filter((tab) => !patterns || patterns.some((p) => matches(p, tab.url)))
  }
}

function addTab(id: number, url: string): void {
  const tab: FakeTab = { id, url, active: false, status: 'complete' }
  chromeFake().tabs.set(id, tab)
}

async function bootBackground(): Promise<void> {
  installChromeFake(await realManifest())
  queryByUrl()
  addTab(1, 'https://www.youtube.com/')
  addTab(2, 'https://www.youtube.com/watch?v=abcdefghijk')
  addTab(3, 'https://example.com/')
  addTab(4, 'https://music.youtube.com/')
  const client = new ExtClient({ fetch: new FakeNet().fetch, store: chromeConnectionStore(), now: () => 1 })
  createBackground({ client, modules: [], now: () => 1 }).start()
}

const injected = () =>
  (chromeFake().scriptingCalls as Array<{ target?: { tabId?: number }; files?: string[]; func?: unknown }>)
    .filter((c) => Array.isArray(c.files))
    .map((c) => [c.target?.tabId, c.files])

describe('service worker puts the content script back in open YouTube tabs', () => {
  for (const reason of ['update', 'install'] as const) {
    it(`${reason}: content.js goes into each open www.youtube.com tab, and only there`, async () => {
      await bootBackground()
      chromeFake().events.installed.emit({ reason, previousVersion: '0.1.0' } as chrome.runtime.InstalledDetails)
      await chromeFake().flush()
      expect(injected()).toEqual([
        [1, ['content.js']],
        [2, ['content.js']]
      ])
    })
  }

  it('a browser update does not re-inject (the scripts in the tabs are still alive)', async () => {
    await bootBackground()
    chromeFake().events.installed.emit({ reason: 'chrome_update' } as chrome.runtime.InstalledDetails)
    await chromeFake().flush()
    expect(injected()).toEqual([])
  })

  it('a tab that refuses the script (discarded, closed, error page) does not stop the others', async () => {
    await bootBackground()
    const calls = chromeFake().scriptingCalls
    ;(chrome.scripting as unknown as { executeScript: unknown }).executeScript = async (inj: { target: { tabId: number } }) => {
      calls.push(inj)
      if (inj.target.tabId === 1) throw new Error('Cannot access contents of the page')
      return []
    }
    chromeFake().events.installed.emit({ reason: 'update' } as chrome.runtime.InstalledDetails)
    await chromeFake().flush()
    expect(injected().map(([id]) => id)).toEqual([1, 2])
  })

  it('a discarded tab is skipped (injecting would reload it); the live ones get the script', async () => {
    await bootBackground()
    ;(chromeFake().tabs.get(1) as FakeTab & { discarded?: boolean }).discarded = true
    chromeFake().events.installed.emit({ reason: 'update' } as chrome.runtime.InstalledDetails)
    await chromeFake().flush()
    expect(injected()).toEqual([[2, ['content.js']]])
  })

  it('injects exactly like the manifest: top frame, isolated world (no `world`, no `allFrames`)', async () => {
    await bootBackground()
    chromeFake().events.installed.emit({ reason: 'install' } as chrome.runtime.InstalledDetails)
    await chromeFake().flush()
    expect(chromeFake().scriptingCalls).toStrictEqual([
      { target: { tabId: 1 }, files: ['content.js'] },
      { target: { tabId: 2 }, files: ['content.js'] }
    ])
  })

  it('a tab that never answers does not hold the others, and the run still ends', async () => {
    await bootBackground()
    vi.useFakeTimers()
    try {
      const calls = chromeFake().scriptingCalls
      ;(chrome.scripting as unknown as { executeScript: unknown }).executeScript = (inj: { target: { tabId: number } }) => {
        calls.push(inj)
        // a renderer that hangs: the promise never settles
        return inj.target.tabId === 1 ? new Promise(() => undefined) : Promise.resolve([])
      }
      let finished: number | null = null
      void reinjectContentScripts().then((n) => (finished = n))
      await vi.advanceTimersByTimeAsync(0)
      expect(injected().map(([id]) => id)).toEqual([1, 2])
      expect(finished).toBeNull()
      await vi.advanceTimersByTimeAsync(REINJECT_TAB_TIMEOUT_MS + 1)
      expect(finished).toBe(1)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses only the permissions the manifest already has', async () => {
    const m = (await realManifest()) as { permissions: string[]; host_permissions: string[]; optional_permissions?: string[] }
    expect([...m.permissions].sort()).toEqual(['alarms', 'scripting', 'storage', 'tabs'])
    expect([...m.host_permissions].sort()).toEqual(['http://127.0.0.1/*', 'https://www.youtube.com/*'])
    expect(m.optional_permissions).toBeUndefined()
  })
})

// ------------------------------------------------------------------ content script: the new copy takes over

function fakeModule(name: string, log: string[]): ContentModule {
  return {
    MODULE: name,
    ROUTES: [],
    REAL_ROUTES: [],
    COMMANDS: [],
    matches: () => true,
    start: (ctx) => {
      log.push(`start:${name}`)
      ctx.onState(() => log.push(`state:${name}`))
    },
    stop: () => void log.push(`stop:${name}`)
  }
}

const url = () => new URL('https://www.youtube.com/')

describe('a new copy of the content script takes over the page', () => {
  it('the previous copy stops its modules and stops listening; nothing runs twice', async () => {
    const log: string[] = []
    await startContent({ modules: [fakeModule('old', log)], url, orphaned: () => true })
    const fresh = await startContent({ modules: [fakeModule('new', log)], url })
    expect(log).toEqual(['start:old', 'stop:old', 'start:new'])
    log.length = 0
    document.dispatchEvent(new Event('yt-navigate-finish'))
    await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: { state: EXT_STATE_EXAMPLE, fetched_at: 2 } })
    await chromeFake().flush()
    expect(log).toEqual(['state:new'])
    expect(fresh.active()).toEqual(['new'])
    fresh.dispose()
  })

  it('orphaned copy (its chrome APIs throw): goes inert without an error reaching the page', async () => {
    const log: string[] = []
    const errors: string[] = []
    const onError = (e: ErrorEvent) => errors.push(String(e.message))
    window.addEventListener('error', onError)
    await startContent({ modules: [fakeModule('old', log)], url, orphaned: () => true })
    const invalidated = () => {
      throw new Error('Extension context invalidated.')
    }
    const onChanged = chrome.storage.onChanged as unknown as { removeListener: unknown }
    const onMessage = chrome.runtime.onMessage as unknown as { removeListener: unknown }
    const [keepStorage, keepMessage] = [onChanged.removeListener, onMessage.removeListener]
    onChanged.removeListener = invalidated
    onMessage.removeListener = invalidated
    try {
      const fresh = await startContent({ modules: [fakeModule('new', log)], url })
      expect(log).toEqual(['start:old', 'stop:old', 'start:new'])
      onChanged.removeListener = keepStorage
      onMessage.removeListener = keepMessage
      fresh.dispose()
    } finally {
      onChanged.removeListener = keepStorage
      onMessage.removeListener = keepMessage
      window.removeEventListener('error', onError)
    }
    expect(errors).toEqual([])
  })

  it('a copy that is replaced while it is still starting never attaches its modules', async () => {
    const log: string[] = []
    const first = startContent({ modules: [fakeModule('old', log)], url, orphaned: () => true })
    const second = startContent({ modules: [fakeModule('new', log)], url })
    await first
    const fresh = await second
    expect(log).toEqual(['start:new'])
    fresh.dispose()
  })

  it('a copy replaced while it reads the state cache never listens for commands: only the new copy runs one', async () => {
    const ran: string[] = []
    const withCommand = (name: string): ContentModule => ({
      ...fakeModule(name, []),
      COMMANDS: ['queue.execute'],
      commands: {
        'queue.execute': async () => {
          ran.push(name)
          return { ok: true } as never
        }
      }
    })
    const first = startContent({ modules: [withCommand('old')], url, orphaned: () => true })
    const second = startContent({ modules: [withCommand('new')], url }) // takes over while the first awaits storage
    await first
    const fresh = await second
    expect(chromeFake().events.message.listeners).toHaveLength(1)
    chromeFake().events.message.emit({ type: 'queue.execute', payload: {} }, {} as chrome.runtime.MessageSender, () => undefined)
    await chromeFake().flush()
    expect(ran).toEqual(['new'])
    fresh.dispose()
  })

  it('a copy replaced while one of its modules is starting starts none of the next ones', async () => {
    const log: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const slow: ContentModule = {
      ...fakeModule('old-slow', log),
      start: async () => {
        log.push('start:old-slow')
        await gate
      }
    }
    const first = startContent({ modules: [slow, fakeModule('old-next', log)], url, orphaned: () => true })
    for (let i = 0; i < 5 && !log.includes('start:old-slow'); i++) await chromeFake().flush()
    expect(log).toEqual(['start:old-slow'])
    const fresh = await startContent({ modules: [fakeModule('new', log)], url })
    release()
    await first
    await chromeFake().flush()
    expect(log).not.toContain('start:old-next')
    expect(fresh.active()).toEqual(['new'])
    fresh.dispose()
  })
})

// ------------------------------------------------------------------ sidebar: one bar, whatever the old copy left

const entry = (href: string, title: string, avatar = false) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"${avatar ? ' hidden=""' : ''}></yt-icon><yt-img-shadow${avatar ? '' : ' hidden=""'}></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`
const section = (id: string, items: string) => `<ytd-guide-section-renderer data-test="${id}"><h3 hidden=""></h3><div id="items">${items}</div></ytd-guide-section-renderer>`
const GUIDE = `<ytd-app guide-persistent-and-visible=""><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">${
  section('home', entry('/', 'Home') + entry('/feed/subscriptions', 'Subscriptions')) +
  section('you', entry('/feed/you', 'You')) +
  section('subs', entry('/feed/channels', 'Subscriptions') + entry('/@veritasium', 'Veritasium', true))
}</div></ytd-guide-renderer></div></tp-yt-app-drawer></ytd-app>`

const state: ExtState = { ...EXT_STATE_EXAMPLE, tabs: [{ tab_id: 'all-new', name: 'Tudo novo', count: 3, icon: null }], folders: [], new_total: 3 }

function ctx(): ContentContext {
  return {
    url: url(),
    state,
    send: (async () => ({ ok: true, data: null })) as unknown as ContentContext['send'],
    t,
    onState: () => () => undefined
  }
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
}
const sections = () => [...document.querySelectorAll('tube-guide-section')]
const subs = () => document.querySelector('[data-test="subs"]')!

/** Mimics a content script of a version without the takeover: keeps its own host right above Subscriptions,
 *  puts it back whenever it is moved or removed and gives up after 40 placements, like the real controller. */
function legacyOrphan(): { host: HTMLElement; gaveUp: () => boolean; stop(): void } {
  const host = document.createElement('tube-guide-section')
  host.attachShadow({ mode: 'closed' }).textContent = 'HermesTube (old)'
  let placements = 0
  let dead = false
  const place = () => {
    if (dead) return
    if (host.isConnected && host.nextElementSibling === subs()) return
    if (++placements > 40) {
      dead = true
      mo.disconnect()
      host.remove()
      return
    }
    subs().before(host)
  }
  const mo = new MutationObserver(place)
  mo.observe(document.querySelector('#guide')!, { childList: true, subtree: true })
  place()
  return { host, gaveUp: () => dead, stop: () => (mo.disconnect(), host.remove()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the sidebar shows once after a reload of the extension', () => {
  it('a host left in the guide by the previous copy is removed; the new bar is the only one', async () => {
    document.body.innerHTML = GUIDE
    const stale = document.createElement('tube-guide-section')
    subs().before(stale)
    const roots: ShadowRoot[] = []
    const mod = createSidebarModule({ inspect: (kind, root) => kind === 'section' && roots.push(root) })
    await mod.start(ctx())
    await settle()
    expect(sections()).toHaveLength(1)
    expect(stale.isConnected).toBe(false)
    expect(roots[0]?.textContent).toContain('HermesTube')
    mod.stop()
  })

  it('an orphan of an older version that keeps putting its bar back gives up; the new bar stays', async () => {
    document.body.innerHTML = GUIDE
    const old = legacyOrphan()
    const mod = createSidebarModule()
    await mod.start(ctx())
    await settle()
    expect(old.gaveUp()).toBe(true)
    expect(sections()).toHaveLength(1)
    expect(sections()[0]).not.toBe(old.host)
    expect(sections()[0].nextElementSibling).toBe(subs())
    old.stop()
    mod.stop()
  })

  it('two live copies (takeover missed): the newer one wins, without a fight, also after YouTube redraws the guide', async () => {
    document.body.innerHTML = GUIDE
    const older = createSidebarModule()
    await older.start(ctx())
    await settle()
    const roots: ShadowRoot[] = []
    const newer = createSidebarModule({ inspect: (kind, root) => kind === 'section' && roots.push(root) })
    await newer.start(ctx())
    await settle()
    // YouTube redraws: the subscriptions section is swapped for a new one
    const fresh = subs().cloneNode(true) as Element
    subs().replaceWith(fresh)
    await settle()
    expect(sections()).toHaveLength(1)
    expect(sections()[0].nextElementSibling).toBe(fresh)
    expect(roots).toHaveLength(1)
    expect(roots[0].textContent).toContain('HermesTube')
    older.stop()
    newer.stop()
  })
})
