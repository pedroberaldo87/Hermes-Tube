// Popup section "On YouTube": the same three bar positions and "only favorites" as the gear in the bar, read from
// the cached `ExtState.prefs` (then refreshed from Hermes) and written through the background (`prefs.set`). The
// current keyboard shortcut is shown, with the way to change it.
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BrowserPrefs, ExtState } from '../../shared/api-types'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { prefs as prefsModule } from '../src/background/prefs'
import { WELCOME_PAGE } from '../src/background/welcome'
import { BAR_COMMAND } from '../src/lib/bar'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { catalog, setLanguage } from '../src/lib/i18n'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { App } from '../src/popup/App'
import { BarSettings } from '../src/popup/bar-settings'
import { chromeFake } from './setup-chrome'
import { FakeNet, errorBody, type FakeServer } from './setup-net'

const PORT = EXT_PORTS[0]
const TOKEN = 'tok-bar'
const NOW = 1_762_800_000_000

let root: HTMLElement
let server: FakeServer
let net: FakeNet
let serverPrefs: BrowserPrefs

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await chromeFake().flush()
      await new Promise((r) => setTimeout(r, 2))
    })
  }
}

async function boot(statePrefs: Partial<BrowserPrefs> = {}): Promise<void> {
  serverPrefs = { ...BROWSER_PREFS_DEFAULTS, updated_at: 1762700000, ...statePrefs }
  net = new FakeNet()
  server = net.addServer(PORT, { token: TOKEN })
  const state = (): ExtState => ({ ...EXT_STATE_EXAMPLE, language: 'en', prefs: serverPrefs })
  server.route('GET /ext/state', () => ({ body: { ok: true, data: state() } }))
  server.route('GET /ext/prefs', () => ({ body: { ok: true, data: serverPrefs } }))
  server.route('PATCH /ext/prefs', (req) => {
    serverPrefs = { ...serverPrefs, ...(req.body as Partial<BrowserPrefs>), updated_at: serverPrefs.updated_at! + 1 }
    return { body: { ok: true, data: serverPrefs } }
  })
  await chrome.storage.local.set({
    [STORAGE_KEYS.connection]: { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: NOW, status: { state: 'connected', last_ok_at: NOW, error: null } },
    [STORAGE_KEYS.stateCache]: { state: state(), fetched_at: NOW }
  })
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() })
  createBackground({ client, modules: [prefsModule] }).start()
  root = document.createElement('div')
  document.body.append(root)
  await act(async () => {
    render(<App now={() => NOW} />, root)
  })
  await settle()
}

const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)
const section = () => q('[data-testid="bar-settings"]')

beforeEach(() => setLanguage('en'))
afterEach(() => {
  render(null, root)
  root.remove()
})

describe('popup: bar settings', () => {
  it('paired: the three positions and only favorites, with the current values', async () => {
    await boot({ bar_position: 'right', only_favorites: true })
    const s = section()!
    expect(s).not.toBeNull()
    const radios = [...s.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios.map((r) => r.value)).toEqual(['left', 'right', 'off'])
    expect(radios.find((r) => r.checked)?.value).toBe('right')
    expect(s.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true)
    // every control has a real label
    for (const input of s.querySelectorAll('input')) expect(input.closest('label')?.textContent?.trim().length).toBeGreaterThan(0)
  })

  it('changing the position writes PATCH /ext/prefs through the background; the cache follows', async () => {
    await boot()
    await act(async () => {
      section()!.querySelector<HTMLInputElement>('input[value="off"]')!.click()
    })
    await settle()
    const patch = net.requests({ path: '/ext/prefs', method: 'PATCH' })
    expect(patch.map((r) => r.body)).toEqual([{ bar_position: 'off' }])
    const cached = chromeFake().storage.get(STORAGE_KEYS.stateCache) as { state: ExtState }
    expect(cached.state.prefs?.bar_position).toBe('off')
    expect(section()!.querySelector<HTMLInputElement>('input[value="off"]')!.checked).toBe(true)
  })

  it('only favorites from the popup', async () => {
    await boot()
    await act(async () => {
      section()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()
    })
    await settle()
    expect(net.requests({ path: '/ext/prefs', method: 'PATCH' }).map((r) => r.body)).toEqual([{ only_favorites: true }])
  })

  it('a change made in Hermes shows up when the popup opens (refresh)', async () => {
    serverPrefs = { ...BROWSER_PREFS_DEFAULTS }
    await boot()
    // Hermes changed it after the last state read
    serverPrefs = { ...serverPrefs, bar_position: 'right', updated_at: 1762800000 }
    render(null, root)
    await act(async () => {
      render(<App now={() => NOW} />, root)
    })
    await settle()
    expect(section()!.querySelector<HTMLInputElement>('input[value="right"]')!.checked).toBe(true)
  })

  it('a failed save says so and puts the old value back', async () => {
    await boot()
    server.route('PATCH /ext/prefs', () => ({ status: 503, body: errorBody('busy') }))
    await act(async () => {
      section()!.querySelector<HTMLInputElement>('input[value="right"]')!.click()
    })
    await settle()
    expect(q('[data-testid="bar-error"]')!.textContent).toBe(catalog('en', 'popup').bar_error)
    expect(section()!.querySelector<HTMLInputElement>('input[value="left"]')!.checked).toBe(true)
  })

  it('shows the keyboard shortcut set in Chrome, and where to change it', async () => {
    chromeFake().commandShortcuts[BAR_COMMAND] = 'Alt+Shift+Y'
    await boot()
    expect(q('[data-testid="bar-shortcut"]')!.textContent).toContain('Alt+Shift+Y')
    await act(async () => {
      q<HTMLButtonElement>('[data-testid="bar-shortcut-change"]')!.click()
    })
    await settle()
    expect([...chromeFake().tabs.values()].map((tab) => tab.url)).toContain('chrome://extensions/shortcuts')
  })

  it('no shortcut set: says so', async () => {
    chromeFake().commandShortcuts[BAR_COMMAND] = ''
    await boot()
    expect(q('[data-testid="bar-shortcut"]')!.textContent).toBe(catalog('en', 'popup').bar_shortcut_none)
  })

  it('component alone: no prefs yet = nothing to show', () => {
    const host = document.createElement('div')
    render(<BarSettings prefs={null} busy={false} error={null} shortcut={null} onChange={() => undefined} onShortcut={() => undefined} />, host)
    expect(host.innerHTML).toBe('')
  })

  it('texts: en and pt-BR have the same new keys, no dashes as punctuation', () => {
    const en = catalog('en', 'popup')
    const pt = catalog('pt-BR', 'popup')
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort())
    for (const k of Object.keys(en).filter((key) => key.startsWith('bar_'))) {
      for (const text of [en[k], pt[k]]) expect(text, k).not.toMatch(/[\u2013\u2014]/)
    }
    expect(Object.keys(en).filter((key) => key.startsWith('bar_')).length).toBeGreaterThanOrEqual(8)
  })
})

describe('popup page open as the first-load tab (?welcome=1)', () => {
  /** What Chrome reports for a message from the popup page when it is open in a tab: a tab, the top frame. */
  function fromWelcomeTab(): void {
    const url = chrome.runtime.getURL(WELCOME_PAGE)
    const runtime = chromeFake().chrome.runtime as unknown as { sendMessage: (m: unknown, s?: object) => Promise<unknown> }
    const send = runtime.sendMessage
    runtime.sendMessage = (m: unknown) => send(m, { tab: { id: 31, url, active: true }, frameId: 0, url, origin: new URL(url).origin })
  }

  it('changing the position saves it (PATCH /ext/prefs) and shows no error', async () => {
    fromWelcomeTab()
    await boot()
    await act(async () => {
      section()!.querySelector<HTMLInputElement>('input[value="right"]')!.click()
    })
    await settle()
    expect(net.requests({ path: '/ext/prefs', method: 'PATCH' }).map((r) => r.body)).toEqual([{ bar_position: 'right' }])
    expect(q('[data-testid="bar-error"]')?.textContent?.trim() ?? '').toBe('')
    expect(section()!.querySelector<HTMLInputElement>('input[value="right"]')!.checked).toBe(true)
  })

  it('only favorites saves too', async () => {
    fromWelcomeTab()
    await boot()
    await act(async () => {
      section()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()
    })
    await settle()
    expect(net.requests({ path: '/ext/prefs', method: 'PATCH' }).map((r) => r.body)).toEqual([{ only_favorites: true }])
    expect(q('[data-testid="bar-error"]')?.textContent?.trim() ?? '').toBe('')
  })
})
