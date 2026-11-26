// The build stamp on the state call: the service worker tells Hermes which built files it was loaded from
// (`GET /ext/state?v=N.N.N&b=<64 hex>`), and only the stamp compiled into it.
//
// A browser keeps running the service worker it loaded until the person presses Reload on the extension's card, even
// after the folder's files are replaced and the worker is stopped and started again; a page of the extension (popup,
// update page) is loaded fresh from the folder. So a page never sends a stamp of its own: it asks the worker, which
// sends the one it was built with.
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ALARMS, STORAGE_KEYS } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { createPairing, PAIR_INFO_KEY } from '../src/background/pairing'
import { createUpdate } from '../src/background/update'
import { createBackground } from '../src/lib/background'
import { compiledBuild } from '../src/lib/build-stamp'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { setLanguage } from '../src/lib/i18n'
import type { DirHandle, HandleStore } from '../src/lib/self-update'
import { App } from '../src/popup/App'
import { UpdatePage } from '../src/popup/update-page'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake, installChromeFake } from './setup-chrome'
import { FakeNet, type FakeServer } from './setup-net'

const PORT = EXT_PORTS[2]
const TOKEN = 'tok_SECRET_build_stamp_0123456789abcdef'
const NOW = Date.now()
/** the stamp compiled into the running service worker (the files it was loaded from) */
const WORKER = 'a'.repeat(64)
/** the stamp a page would carry if it were compiled into it: the newer files now in the folder */
const PAGE = '0123456789abcdef'.repeat(4)

type Scope = { __TUBE_EXT_BUILD__?: string }
const scope = globalThis as unknown as Scope

let net: FakeNet
let server: FakeServer
let root: HTMLElement

function world(build: string | undefined, version = '0.2.1') {
  const fake = installChromeFake({ manifest_version: 3, name: 'HermesTube', version })
  net = new FakeNet()
  server = net.addServer(PORT, { issuedToken: TOKEN, deviceId: 'dev_1' })
  server.route('GET /ext/state', () => ({ body: { ok: true, data: { ...EXT_STATE_EXAMPLE, extension_version: version } } }))
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports: [PORT] })
  const pairing = createPairing({
    firstSyncDelayMs: 60_000,
    deviceName: () => 'Chrome — macOS',
    clientFor: (ports) => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports }),
    readInvite: async () => null,
    autoInvite: false
  })
  const bg = createBackground({ client, modules: [pairing, createUpdate()], build })
  return { fake, bg }
}

async function seedConnected(): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.connection]: { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: NOW - 1000, status: { state: 'connected', last_ok_at: NOW, error: null } },
    [PAIR_INFO_KEY]: { device_name: 'Chrome — macOS', paired_at: NOW - 1000 },
    [STORAGE_KEYS.stateCache]: { state: { ...EXT_STATE_EXAMPLE, extension_version: '0.2.1' }, fetched_at: NOW }
  })
  server.opts.token = TOKEN
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await chromeFake().flush()
      await new Promise((r) => setTimeout(r, 3))
    })
  }
}

const stateQueries = () => net.requests({ path: '/ext/state' }).map((r) => r.query)

beforeEach(() => {
  setLanguage('en')
  delete scope.__TUBE_EXT_BUILD__
  root = document.createElement('div')
  document.body.appendChild(root)
})

afterEach(() => {
  render(null, root)
  root.remove()
  delete scope.__TUBE_EXT_BUILD__
})

describe('the service worker reports its build stamp', () => {
  it('every state read carries the stamp next to the version: the alarm, a forced read, a page asking, a reload', async () => {
    const { fake, bg } = world(WORKER)
    await seedConnected()
    bg.start()
    await fake.fire(ALARMS.state)
    await expect.poll(() => stateQueries().length).toBe(1)
    await bg.refreshState()
    await chrome.runtime.sendMessage({ type: 'state.get', payload: { refresh: true } })
    fake.events.installed.emit({ reason: 'update', previousVersion: '0.2.1' } as chrome.runtime.InstalledDetails)
    // four sealed reads in a row (WebCrypto each): a loaded machine needs more than the default second
    await expect.poll(() => stateQueries().length, { timeout: 15_000 }).toBeGreaterThanOrEqual(4)
    for (const q of stateQueries()) expect(q).toEqual({ v: '0.2.1', b: WORKER })
  })

  it('a worker built without a stamp sends the version alone, as before', async () => {
    const { bg } = world(undefined)
    await seedConnected()
    await bg.refreshState()
    expect(stateQueries()).toEqual([{ v: '0.2.1' }])
  })

  it('the stamp is the one compiled into the bundle, never the placeholder', () => {
    expect(compiledBuild()).toBeUndefined() // nothing compiled in (a page bundle, or Vitest)
    scope.__TUBE_EXT_BUILD__ = `tube-ext-build:${WORKER}`
    expect(compiledBuild()).toBe(WORKER)
    for (const raw of [`tube-ext-build:${'0'.repeat(64)}`, `tube-ext-build:${'A'.repeat(64)}`, WORKER, `tube-ext-build:${WORKER}x`, '']) {
      scope.__TUBE_EXT_BUILD__ = raw
      expect(compiledBuild()).toBeUndefined()
    }
  })

  it('only the service worker build has a place for the stamp: the pages are built without one', async () => {
    type Config = (env: { mode: string; command: string }) => { define?: Record<string, string> }
    const config = ((await import('../vite.config' as string)) as { default: Config }).default
    expect(config({ mode: 'background', command: 'build' }).define?.__TUBE_EXT_BUILD__).toBe(JSON.stringify(`tube-ext-build:${'0'.repeat(64)}`))
    // (main-world has no entry in this tree; the build skips it)
    for (const mode of ['popup', 'content']) {
      expect(config({ mode, command: 'build' }).define ?? {}).not.toHaveProperty('__TUBE_EXT_BUILD__')
    }
  })
})

describe('a page of the extension never reports a stamp of its own', () => {
  it('the popup and the update page, loaded fresh from newer files: every state read carries the worker\'s stamp', async () => {
    const { bg } = world(WORKER)
    await seedConnected()
    bg.start()
    // the worst case: the page's own bundle carries the stamp of the newer files now in the folder
    scope.__TUBE_EXT_BUILD__ = `tube-ext-build:${PAGE}`
    await act(async () => {
      render(<App now={() => NOW} closeWindow={() => undefined} />, root)
    })
    await settle()
    await chrome.runtime.sendMessage({ type: 'state.get', payload: { refresh: true } })
    const handles: HandleStore = { get: async () => null, put: async () => undefined }
    const page = document.createElement('div')
    document.body.appendChild(page)
    await act(async () => {
      render(<UpdatePage deps={{ handles, pick: async () => ({}) as unknown as DirHandle, reload: () => undefined, fetchPackage: async () => ({ ok: false, error: { code: 'x' } }) }} />, page)
    })
    await settle()
    render(null, page)
    page.remove()
    const queries = stateQueries()
    expect(queries.length).toBeGreaterThanOrEqual(2)
    for (const q of queries) expect(q).toEqual({ v: '0.2.1', b: WORKER })
    expect(JSON.stringify(net.log)).not.toContain(PAGE)
  })
})
