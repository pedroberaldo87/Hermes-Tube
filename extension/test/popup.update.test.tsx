// popup: the invitation (connects by itself, the code only when it did not work), the "Update" notice when Hermes
// ships a newer extension (never updates by itself), and the update page.
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { createPairing, PAIR_INFO_KEY } from '../src/background/pairing'
import { createUpdate, isUpdateSurface } from '../src/background/update'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { setLanguage, t } from '../src/lib/i18n'
import type { InviteFile } from '../src/lib/invite'
import type { DirHandle, HandleStore } from '../src/lib/self-update'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { App } from '../src/popup/App'
import { UpdatePage } from '../src/popup/update-page'
import { chromeFake, installChromeFake } from './setup-chrome'
import { FakeNet, type FakeServer } from './setup-net'

const PORT = EXT_PORTS[1]
const TOKEN = 'tok_SECRET_update_popup_0123456789abcdef'
const TICKET = `inv_${'Q'.repeat(43)}`
const NOW = Date.now()

let root: HTMLElement
let net: FakeNet
let server: FakeServer
let sent: string[]

function world(opts: { invite?: InviteFile | null; serverTicket?: string; shipped?: string } = {}) {
  installChromeFake({ manifest_version: 3, name: 'HermesTube', version: '0.2.0' })
  net = new FakeNet()
  server = net.addServer(PORT, { issuedToken: TOKEN, deviceId: 'dev_1', invite: opts.serverTicket ?? TICKET })
  server.route('GET /ext/state', () => ({ body: { ok: true, data: { ...EXT_STATE_EXAMPLE, extension_version: opts.shipped ?? '0.2.0' } } }))
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports: [PORT] })
  const pairing = createPairing({
    firstSyncDelayMs: 60_000,
    deviceName: () => 'Chrome — macOS',
    clientFor: (ports) => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports }),
    readInvite: async () => (opts.invite === undefined ? null : opts.invite),
    autoInvite: false
  })
  createBackground({ client, modules: [pairing, createUpdate()] }).start()
  sent = []
  chromeFake().events.message.listeners.unshift((msg: unknown) => {
    const m = msg as { type?: string }
    if (typeof m?.type === 'string') sent.push(m.type)
    return undefined
  })
  root = document.createElement('div')
  document.body.appendChild(root)
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await chromeFake().flush()
      await new Promise((r) => setTimeout(r, 3))
    })
  }
}

let closes = 0
async function mount(node = <App now={() => NOW} closeWindow={() => void closes++} />): Promise<void> {
  await act(async () => {
    render(node, root)
  })
  await settle()
}

const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`)

async function click(id: string): Promise<void> {
  await act(async () => {
    q(id)!.click()
  })
  await settle()
}

async function seedConnected(shipped: string | null): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.connection]: { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: NOW - 1000, status: { state: 'connected', last_ok_at: NOW, error: null } },
    [PAIR_INFO_KEY]: { device_name: 'Chrome — macOS', paired_at: NOW - 1000 },
    [STORAGE_KEYS.stateCache]: { state: { ...EXT_STATE_EXAMPLE, extension_version: shipped }, fetched_at: NOW }
  })
  server.opts.token = TOKEN
}

beforeEach(() => setLanguage('en'))
afterEach(() => {
  render(null, root)
  root.remove()
})

describe('the invitation', () => {
  it('not paired, with an invitation: connects by itself; no code typed', async () => {
    world({ invite: { invite: TICKET, address: `http://127.0.0.1:${PORT}`, expires_at: Math.floor(NOW / 1000) + 600 } })
    await mount()
    await settle()
    expect(root.querySelector('[data-testid="conn-state"]')?.getAttribute('data-state')).toBe('connected')
    expect(sent).toContain('pair.invite')
    expect(sent).not.toContain('pair.submit')
    expect(q('code-input')).toBeNull()
  })

  it('a refused invitation: says so and shows the code', async () => {
    world({ invite: { invite: TICKET, address: null, expires_at: Math.floor(NOW / 1000) + 600 }, serverTicket: `inv_${'R'.repeat(43)}` })
    await mount()
    expect(q('invite-problem')?.textContent).toContain(t('popup', 'invite_failed'))
    expect(q('code-input')).not.toBeNull()
  })

  it('a pairing kept from an earlier install that Hermes refuses: the invitation connects by itself, no "Pair again"', async () => {
    world({ invite: { invite: TICKET, address: `http://127.0.0.1:${PORT}`, expires_at: Math.floor(NOW / 1000) + 600 } })
    // what an older build left: its token in the record, refused by this Hermes, its cache in another language
    await chrome.storage.local.set({
      [STORAGE_KEYS.connection]: {
        port: PORT,
        token: 'tok_kept_from_an_earlier_install',
        device_id: 'dev_old',
        paired_at: NOW - 1000,
        status: { state: 'unauthorized', last_ok_at: null, error: { code: 'unauthorized', message: 'x' } }
      },
      [STORAGE_KEYS.stateCache]: { state: { ...EXT_STATE_EXAMPLE, language: 'en' }, fetched_at: NOW - 1000 }
    })
    await mount()
    await settle()
    expect(root.querySelector('[data-testid="conn-state"]')?.getAttribute('data-state')).toBe('connected')
    expect(sent).toContain('pair.invite')
    expect(q('pair-again')).toBeNull()
    expect(net.requests({ path: '/pair/invite' })).toHaveLength(1)
  })

  it('no invitation in the package: the code, as before, with no notice', async () => {
    world({ invite: null })
    await mount()
    expect(q('invite-problem')).toBeNull()
    expect(q('code-input')).not.toBeNull()
  })
})

describe('the Update notice', () => {
  it('Hermes ships a newer extension: the notice with Update; the click opens the update page in a tab', async () => {
    world({ shipped: '0.2.1' })
    await seedConnected('0.2.1')
    await mount()
    expect(q('update-notice')?.textContent).toContain(t('popup', 'update_available', { version: '0.2.1' }))
    expect(chromeFake().tabs.size).toBe(0)
    await click('update-open')
    expect(sent).toContain('update.open')
    const urls = [...chromeFake().tabs.values()].map((tab) => tab.url)
    expect(urls).toEqual([chrome.runtime.getURL('popup/index.html?update=1')])
    expect(isUpdateSurface(new URL(urls[0]).search)).toBe(true)
    expect(closes).toBeGreaterThan(0)
  })

  it('same or older version: no notice', async () => {
    world()
    await seedConnected('0.2.0')
    await mount()
    expect(q('update-notice')).toBeNull()
  })

  it('nothing updates by itself: no write, no tab, no fetch of the files without the click', async () => {
    world({ shipped: '0.3.0' })
    await seedConnected('0.3.0')
    await mount()
    expect(sent).not.toContain('update.open')
    expect(sent).not.toContain('update.fetch')
    expect(net.requests({ path: '/ext/package' })).toHaveLength(0)
  })

  it('update.fetch answers only the extension pages, never a YouTube tab', async () => {
    world()
    await seedConnected('0.3.0')
    const sendAs = chromeFake().chrome.runtime.sendMessage as unknown as (m: unknown, s: unknown) => Promise<unknown>
    const fromTab = (await sendAs(
      { type: 'update.fetch', payload: {} },
      { url: 'https://www.youtube.com/', tab: { id: 1, url: 'https://www.youtube.com/' } as chrome.tabs.Tab, frameId: 0 }
    )) as { ok: boolean; error?: { code: string } }
    expect(fromTab.ok).toBe(false)
    expect(fromTab.error?.code).toBe('origin_forbidden')
    expect(net.requests({ path: '/ext/package' })).toHaveLength(0)
  })
})

describe('the update page', () => {
  it('a folder that is not this extension: says so, nothing written, no reload', async () => {
    world()
    let reloads = 0
    const ops: string[] = []
    const dir = {
      kind: 'directory',
      name: 'Downloads',
      getFileHandle: async () => {
        throw new DOMException('missing', 'NotFoundError')
      },
      getDirectoryHandle: async () => {
        throw new DOMException('missing', 'NotFoundError')
      },
      removeEntry: async (n: string) => void ops.push(n),
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted'
    } as unknown as DirHandle
    const handles: HandleStore = { get: async () => null, put: async () => undefined }
    await mount(<UpdatePage deps={{ handles, pick: async () => dir, reload: () => void reloads++, fetchPackage: async () => ({ ok: false, error: { code: 'x' } }) }} />)
    expect(q('update-go')?.textContent).toBe(t('popup', 'update_pick'))
    await click('update-go')
    expect(q('update-problem')?.textContent).toBe(t('popup', 'update_wrong_folder'))
    expect(ops).toEqual([])
    expect(reloads).toBe(0)
  })
})
