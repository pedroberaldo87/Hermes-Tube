// The Hermes this window is connected to has no HermesTube at all: its server answers every route of the plugin with
// `404 {"detail":"Plugin not found"}` (measured: a Desktop connected to another computer's Hermes that did not have
// the plugin). The screen says so, with the connection's name, instead of "Restart Hermes to finish updating", and does
// not ask `GET /status?texts=` (that fallback is for a Hermes left open across an update). The restart line stays for
// the real case: a Hermes whose router predates the route (texts.first-version.test.tsx).
import type { ReactElement } from 'react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { TubeApiError, isPluginAbsent } from '../lib/rest'
import { textsState } from '../lib/texts'
import enCommon from '../locales/en/common.json'
import ptCommon from '../locales/pt-BR/common.json'
import plugin from '../main'
import { render } from './render'
import { createMockCtx, host, sdkMock } from './sdk-mock'

/** How the Desktop's `ctx.rest` rejects on the Hermes server's answer for a plugin it does not have. */
const ABSENT = '404: {"detail":"Plugin not found"}'
const ABSENT_IPC = `Error invoking remote method 'hermes:api': Error: ${ABSENT}`

const hostAny = host as unknown as Record<string, unknown>
let handle: ReturnType<typeof createMockCtx>
const page = () => render(handle.registrations.filter((r) => r.area === 'routes')[0].render() as ReactElement)

async function until<T>(ready: () => T | null | undefined | false, ms = 4000): Promise<T> {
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

const gate = (view: { container: HTMLElement }) => view.container.querySelector('[data-part="texts-gate"]')

function absentEverywhere(message = ABSENT) {
  sdkMock.restHandler = () => Promise.reject(new Error(message))
}

function remoteConnection() {
  hostAny.connections = () =>
    Promise.resolve([
      { id: 'local', kind: 'local', label: 'This device', primary: true, tokenSet: false, tokenPreview: null },
      { id: 'office', kind: 'remote', label: 'Office', url: 'https://office.example.net:9119', primary: false, tokenSet: true, tokenPreview: null }
    ])
  hostAny.activeConnectionId = () => 'office'
  act(() => host.state.connectionId.set('office'))
}

beforeEach(() => {
  handle = createMockCtx(PLUGIN_ID)
  plugin.register(handle.ctx)
})

afterEach(() => {
  delete hostAny.connections
  delete hostAny.activeConnectionId
  host.state.connectionId.set(null)
})

describe('404 Plugin not found on the connected Hermes', () => {
  it('names the connection, never asks for a restart, and does not try /status?texts=', async () => {
    remoteConnection()
    absentEverywhere()
    const view = page()
    await until(() => textsState('en').status === 'error')
    const g = await until(() => gate(view)?.getAttribute('data-state') === 'absent' && gate(view))
    expect(g.textContent).toContain(enCommon.plugin_absent.replace('{name}', 'Office'))
    expect(g.textContent).not.toContain(enCommon.update_restart)
    expect(sdkMock.restCalls.map((c) => c.path).filter((p) => p.includes('texts='))).toEqual([])
  })

  it('the same through the Desktop IPC bridge, in Portuguese', async () => {
    remoteConnection()
    absentEverywhere(ABSENT_IPC)
    act(() => sdkMock.locale.set('pt-br'))
    const view = page()
    const g = await until(() => gate(view)?.getAttribute('data-state') === 'absent' && gate(view))
    expect(g.textContent).toContain(ptCommon.plugin_absent.replace('{name}', 'Office'))
    expect(g.textContent).not.toContain(ptCommon.update_restart)
  })

  it('a connection without a name: the sentence without it', async () => {
    absentEverywhere()
    const view = page()
    const g = await until(() => gate(view)?.getAttribute('data-state') === 'absent' && gate(view))
    expect(g.textContent).toContain(enCommon.plugin_absent_unnamed)
  })

  it('tells the plugin missing from a route missing (the update case keeps its restart line)', () => {
    expect(isPluginAbsent(new TubeApiError({ code: 'internal', message: ABSENT }, true))).toBe(true)
    expect(isPluginAbsent(new TubeApiError({ code: 'internal', message: ABSENT_IPC }, true))).toBe(true)
    expect(isPluginAbsent(new TubeApiError({ code: 'internal', message: '404: {"detail":"Not Found"}' }, true))).toBe(false)
    expect(isPluginAbsent(new TubeApiError({ code: 'not_found', message: 'unknown route' }))).toBe(false)
    expect(isPluginAbsent(null)).toBe(false)
  })
})
