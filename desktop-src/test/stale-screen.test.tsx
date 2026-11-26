// The plugin updated with Hermes Desktop open: the Desktop keeps running its copy of the old plugin.js while Hermes
// already runs the new code. `GET /status` says which build of the Desktop half is on disk (`desktop_build`); a screen
// whose own build is older shows, above every section, a notice instead of any error (never the "Restart Hermes" line:
// a restart does not renew the Desktop's copy). The notice names the app's "Reload desktop plugins" command and its
// button opens the command palette; it never reloads the window (plan B18). "Restart Hermes" stays for a server that
// really is older than the screen (no `desktop_build`, no texts through `/status`).
import type { ReactElement } from 'react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { $diskBuild, isStaleBuild, setScreenBuild } from '../lib/build'
import { showSection } from '../lib/nav'
import { TEXTS_CONFIRM_MS } from '../lib/texts'
import plugin from '../main'
import { textsAnswer } from './locales'
import { click, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const STATUS = {
  new_total: 0,
  new_by_tab: [],
  fav_new: [],
  ext_endpoint_up: true,
  last_rss_at: null,
  refresh_running: false,
  queue_pending: 0,
  search_pending: 0,
  devices_online: 0,
  ext_port: null,
  rss_down_since: null,
  rss_fallback_channels: 0
}

const EXTRAS = { honest_thumbnails: false, hn_lens: false, hn_channels: false, import_lists: false, hn_dataset_ready: false, hn_video_count: 0, hn_credit: '' }

const X = 'a'.repeat(64)
const Y = 'b'.repeat(64)
const SCREEN = { version: '0.2.0', build: X }

const EN_NOTICE = 'HermesTube was updated. To use the new version, open the command palette and run “Reload desktop plugins”.'
const PT_NOTICE = 'O HermesTube foi atualizado. Para usar a versão nova, abra a paleta de comandos e execute “Reload desktop plugins”.'

interface Server {
  /** `desktop_build` the server reports (`null`: a server older than the field). */
  build: { version: string; build: string } | null
  /** `/texts` behaviour. */
  texts?: 'ok' | 'internal' | 'missing'
  /** `/status?texts=` brings the texts (the current code) or not (a first-version code). */
  statusTexts?: boolean
}

function serve(server: Server) {
  sdkMock.restHandler = (path) => {
    const [route, qs = ''] = path.split('?')
    const query = new URLSearchParams(qs)
    if (route === '/texts') {
      if (server.texts === 'internal') return { ok: false, error: { code: 'internal', message: 'internal error' } }
      if (server.texts === 'missing') return Promise.reject(new Error('404: {"detail":"Not Found"}'))
      const folder = (['en', 'pt-BR'] as const).find((l) => l.toLowerCase() === (query.get('locale') ?? '').toLowerCase()) ?? 'en'
      return { ok: true, data: textsAnswer(folder) }
    }
    if (route === '/status') {
      const data: Record<string, unknown> = { ...STATUS }
      if (server.build) data.desktop_build = server.build
      const texts = query.get('texts')
      if (texts && server.statusTexts !== false) data.texts = textsAnswer(texts.toLowerCase() === 'pt-br' ? 'pt-BR' : 'en')
      return { ok: true, data }
    }
    if (route === '/extras') return { ok: true, data: EXTRAS }
    return { ok: true, data: { items: [], devices: [] } }
  }
}

let handle: ReturnType<typeof createMockCtx>
const page = () => render(handle.registrations.filter((r) => r.area === 'routes')[0].render() as ReactElement)

async function until<T>(ready: () => T | null | undefined | false, ms = 6000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const got = ready()
    if (got) return got
    if (Date.now() > end) throw new Error('until: timed out')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  }
}

async function pause(ms: number): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const notice = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="stale-screen"]')
const reloadButton = (root: ParentNode) =>
  [...(notice(root)?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Open command palette' || b.textContent === 'Abrir paleta de comandos')

beforeEach(() => {
  setScreenBuild(SCREEN)
  handle = createMockCtx(PLUGIN_ID)
  plugin.register(handle.ctx)
})

afterEach(() => {
  setScreenBuild(undefined)
})

describe('the rule', () => {
  it('older or different build of the same version: stale; same build, unknown or a newer screen: not', () => {
    expect(isStaleBuild(SCREEN, { version: '0.2.0', build: Y })).toBe(true)
    expect(isStaleBuild(SCREEN, { version: '0.2.1', build: Y })).toBe(true)
    expect(isStaleBuild(SCREEN, { version: '0.10.0', build: Y })).toBe(true)
    expect(isStaleBuild(SCREEN, { version: '0.2.0', build: X })).toBe(false)
    expect(isStaleBuild(SCREEN, null)).toBe(false)
    expect(isStaleBuild(null, { version: '0.2.0', build: Y })).toBe(false)
    expect(isStaleBuild(SCREEN, { version: '0.1.9', build: Y })).toBe(false)
    expect(isStaleBuild({ version: '0.10.0', build: X }, { version: '0.9.0', build: Y })).toBe(false)
  })
})

describe('a screen older than the code on disk', () => {
  it('shows the notice with its button under the header, and no restart line', async () => {
    serve({ build: { version: '0.2.0', build: Y } })
    const view = page()
    const box = await until(() => notice(view.container))
    expect(box.textContent).toContain(EN_NOTICE)
    expect(reloadButton(view.container)).toBeTruthy()
    // the same place and look as the extension update strip
    expect(box.closest('[data-part="shell-strip"]')).toBeTruthy()
    expect(box.querySelector('[data-part="banner"]')?.getAttribute('data-tone')).toBe('warning')
    expect(box.querySelector('[data-part="banner"]')?.getAttribute('data-strong')).toBe('true')
    expect(view.container.textContent).not.toContain('Restart Hermes')
    expect(view.container.querySelectorAll('[data-part="stale-screen"]')).toHaveLength(1)
  })

  it('stays in every section', async () => {
    serve({ build: { version: '0.2.0', build: Y } })
    const view = page()
    await until(() => notice(view.container))
    for (const section of ['manage', 'cleanup', 'home'] as const) {
      act(() => showSection(section))
      await until(() => view.container.querySelector(`[data-part="shell"][data-section="${section}"]`))
      expect(view.container.querySelectorAll('[data-part="stale-screen"]')).toHaveLength(1)
      const shell = view.container.querySelector('[data-part="shell"]')!
      // above the sections, not inside one
      expect(notice(view.container)?.closest('[data-part="shell-section"]')).toBeNull()
      expect(shell.contains(notice(view.container))).toBe(true)
    }
  })

  it('in Portuguese', async () => {
    act(() => sdkMock.locale.set('pt-br'))
    serve({ build: { version: '0.2.0', build: Y } })
    const view = page()
    const box = await until(() => notice(view.container))
    expect(box.textContent).toContain(PT_NOTICE)
    expect(reloadButton(view.container)?.textContent).toBe('Abrir paleta de comandos')
  })

  it('the button opens the command palette on every click, keeps the notice and asks nothing of the server', async () => {
    serve({ build: { version: '0.2.0', build: Y } })
    const view = page()
    await until(() => reloadButton(view.container))
    const before = sdkMock.restCalls.length
    click(reloadButton(view.container)!)
    click(reloadButton(view.container)!)
    expect(sdkMock.actions).toEqual(['nav.commandPalette', 'nav.commandPalette'])
    await pause(200)
    // the instruction stays on screen until the plugin reloads
    expect(notice(view.container)?.textContent).toContain(EN_NOTICE)
    const asked = sdkMock.restCalls.slice(before).map((c) => c.path)
    expect(asked.filter((p) => p.includes('desktop='))).toEqual([])
  })

  // plan B18 (R2DSK): the notice never reloads the whole Desktop window (every chat, terminal and pane). The plugin SDK
  // at v0.23.1 has no plugin reload for a plugin to call (`ctx.runAction` offers only view/nav actions), so the button
  // opens the command palette and the text names the app's own "Reload desktop plugins" command
  it('stale_notice_does_not_reload_window', async () => {
    const navigations: string[] = []
    const vc = (globalThis as { jsdom?: { virtualConsole: { on: (e: string, fn: (err: Error) => void) => void; off: (e: string, fn: (err: Error) => void) => void } } }).jsdom?.virtualConsole
    const onError = (err: Error) => {
      if (/navigation/i.test(err.message)) navigations.push(err.message)
    }
    expect(vc).toBeTruthy()
    vc!.on('jsdomError', onError)
    try {
      serve({ build: { version: '0.2.0', build: Y } })
      const view = page()
      const box = await until(() => notice(view.container))
      const button = box.querySelector('button')
      expect(button).toBeTruthy()
      click(button!)
      await pause(50)
      expect(navigations).toEqual([])
      expect(sdkMock.actions).toContain('nav.commandPalette')
      expect(button!.textContent).toBe('Open command palette')
      expect(box.textContent).toContain('Reload desktop plugins')
    } finally {
      vc!.off('jsdomError', onError)
    }
  })

  it('a plugin reload that brought back the same screen does not offer it again', async () => {
    serve({ build: { version: '0.2.0', build: Y } })
    const view = page()
    await until(() => reloadButton(view.container))
    click(reloadButton(view.container)!)
    await until(() => sdkMock.actions.includes('nav.commandPalette'))
    view.unmount()
    // "Reload desktop plugins" brought back the same plugin.js (a copy Hermes does not manage): no notice loop
    const storage = handle.storage
    handle.dispose()
    handle = createMockCtx(PLUGIN_ID)
    for (const [k, v] of storage) handle.storage.set(k, v)
    plugin.register(handle.ctx)
    const again = page()
    await until(() => again.container.querySelector('[data-part="shell"]'))
    await until(() => $diskBuild.get()?.build === Y)
    await pause(100)
    expect(notice(again.container)).toBeNull()
  })

  it('texts that do not load: the notice instead of the error', async () => {
    serve({ build: { version: '0.2.0', build: Y }, texts: 'internal' })
    const view = page()
    const gate = await until(() => view.container.querySelector('[data-part="texts-gate"][data-state="stale"]'))
    expect(gate.textContent).toContain(EN_NOTICE)
    expect(view.container.textContent).not.toContain("couldn't load its texts")
    expect(view.container.textContent).not.toContain('Restart Hermes')
    expect(reloadButton(gate)).toBeTruthy()
  })
})

describe('no notice', () => {
  it('same build on disk', async () => {
    serve({ build: { version: '0.2.0', build: X } })
    const view = page()
    await until(() => view.container.querySelector('[data-part="shell"]'))
    await until(() => $diskBuild.get()?.build === X)
    await pause(100)
    expect(notice(view.container)).toBeNull()
  })

  it('a server that does not say its build', async () => {
    serve({ build: null })
    const view = page()
    await until(() => view.container.querySelector('[data-part="shell"]'))
    await pause(300)
    expect(notice(view.container)).toBeNull()
  })
})

describe('a server that really is older than the screen', () => {
  it('first-version router over first-version code: still the restart line, no notice', async () => {
    serve({ build: null, texts: 'missing', statusTexts: false })
    const view = page()
    const err = await until(() => view.container.querySelector('[data-part="texts-gate"][data-state="error"]'), TEXTS_CONFIRM_MS + 4000)
    expect(err.textContent).toContain('Restart Hermes to finish updating HermesTube.')
    expect(notice(view.container)).toBeNull()
  })
})
