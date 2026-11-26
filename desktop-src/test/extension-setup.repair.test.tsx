// "Set up the extension" when the folder differs from the bundle but the version is the same (a file was changed or
// removed, or the plugin ships another build of the same version): the panel says the folder differs from the
// extension this plugin ships and offers to update the files, not a new version. The button does the same
// thing (POST /extension/setup). A truly newer bundle keeps the "new version" wording.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtensionSetupResult, ExtensionSetupStatus } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { ExtensionSetup } from '../dialogs/onboarding/setup'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import enJson from '../locales/en/onboarding.json'
import ptJson from '../locales/pt-BR/onboarding.json'
import { click, flush, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

type Tree = { [k: string]: Tree | string }

function from(tree: Tree, key: string, vars: Record<string, string | number> = {}): string {
  let node: Tree | string | undefined = tree
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined
  if (typeof node !== 'string') throw new Error(`missing key in onboarding.json: ${key}`)
  return node.replace(/\{(\w+)\}/g, (m, n: string) => (n in vars ? String(vars[n]) : m))
}
const L = (key: string, vars?: Record<string, string | number>) => from(enJson as unknown as Tree, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => from(ptJson as unknown as Tree, key, vars)

const PATH = '/home-folder/ana/HermesTube Extension'
const CHROME = { key: 'chrome', name: 'Google Chrome', extensions_url: 'chrome://extensions/', sandbox: null, app_id: null, folder_visible: true } as const

function statusOf(extra: Partial<ExtensionSetupStatus> = {}): ExtensionSetupStatus {
  return { state: 'update_available', path: PATH, bundled_version: '0.1.0', installed_version: '0.1.0', platform: 'macos', browsers: [CHROME], ...extra }
}

const RESULT: ExtensionSetupResult = {
  state: 'installed',
  action: 'updated',
  path: PATH,
  version: '0.1.0',
  opened: { extensions_page: true, folder: true },
  open_problem: null,
  platform: 'macos',
  browser: CHROME
}

let setup: ExtensionSetupStatus
let posts: number

beforeEach(() => {
  vi.useFakeTimers()
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  posts = 0
  sdkMock.restHandler = (rawPath, opts) => {
    const method = String(opts?.method ?? 'GET')
    if (rawPath.startsWith('/extension/setup') && method === 'GET') return Promise.resolve({ ok: true, data: setup })
    if (rawPath.startsWith('/extension/setup') && method === 'POST') {
      posts++
      setup = { ...setup, state: 'installed' }
      return Promise.resolve({ ok: true, data: RESULT })
    }
    return Promise.resolve({ ok: false, error: { code: 'not_found', message: rawPath } })
  }
})

const action = (root: ParentNode) => root.querySelector('[data-part="ext-setup-action"]')

describe('extension folder with changed files, same version', () => {
  it('speaks of updating the files, not of a new version; the button still runs the setup', async () => {
    setup = statusOf()
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    expect(view.text()).toContain(L('pair.setup.repair_title'))
    expect(view.text()).toContain(L('pair.setup.repair_desc', { version: '0.1.0' }))
    expect(view.text()).not.toContain(L('pair.setup.update_title'))
    expect(action(view.container)?.textContent).toContain(L('pair.setup.repair_action'))
    click(action(view.container))
    expect(posts).toBe(0) // the first click only shows the steps
    click(view.container.querySelector('[data-part="ext-setup-go"]'))
    await flush(10)
    expect(posts).toBe(1)
    const steps = [...view.container.querySelectorAll('[data-part="ext-setup"] [data-part="steps"] li')]
    expect(steps[0].textContent).toContain(L('pair.setup.step_restored', { version: '0.1.0' }))
    expect(view.text()).not.toContain(L('pair.setup.step_updated', { version: '0.1.0' }))
    expect(steps[1].textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
  })

  it('a newer bundled version keeps the "new version" wording', async () => {
    setup = statusOf({ installed_version: '0.1.0', bundled_version: '0.2.0' })
    const view = render(<ExtensionSetup connected={false} />)
    await flush(10)
    expect(view.text()).toContain(L('pair.setup.update_title'))
    expect(view.text()).not.toContain(L('pair.setup.repair_title'))
    expect(action(view.container)?.textContent).toContain(L('pair.setup.update_action'))
  })

  it('texts in both languages', () => {
    for (const key of ['pair.setup.repair_title', 'pair.setup.repair_desc', 'pair.setup.repair_action', 'pair.setup.step_restored']) {
      expect(P(key, { version: '1' })).not.toBe(L(key, { version: '1' }))
    }
    expect(L('pair.setup.repair_title').toLowerCase()).not.toContain('new version')
  })

  it('neutral wording: true both for edited files and for a rebuilt extension of the same version', () => {
    const keys = ['pair.setup.repair_title', 'pair.setup.repair_desc', 'pair.setup.repair_action', 'pair.setup.step_restored']
    const en = keys.map((k) => L(k, { version: '0.1.0' })).join(' ')
    const pt = keys.map((k) => P(k, { version: '0.1.0' })).join(' ')
    // no claim that someone changed or deleted files
    expect(en).not.toMatch(/changed|missing|original|restor/i)
    expect(pt).not.toMatch(/alterad|faltando|originais|restaur/i)
    // what is true in both cases: the folder differs from the extension this plugin ships; update the files
    expect(L('pair.setup.repair_title')).toMatch(/different/i)
    expect(P('pair.setup.repair_title')).toMatch(/diferente/i)
    expect(L('pair.setup.repair_title')).toMatch(/this plugin/i)
    expect(P('pair.setup.repair_title')).toMatch(/este plugin/i)
    expect(L('pair.setup.repair_action')).toBe('Update the files')
    expect(P('pair.setup.repair_action')).toBe('Atualizar os arquivos')
    for (const t of [en, pt]) expect(t).not.toMatch(/[\u2014\u2013]/)
  })
})
