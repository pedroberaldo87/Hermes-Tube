// "Another computer": the choice that takes the server out of loopback. Turning it on stores the choice, restarts the
// server and shows the address another computer dials; turning it off goes back to loopback. Each state of
// `GET /network` has its own line: off, on with addresses, switching (`pending`), on without an address by `reason`
// (`wsl`, `unavailable`, `needs_crypto`), a failed write, and a route this Hermes does not know yet (no retry button).
import { beforeEach, describe, expect, it } from 'vitest'
import { NetworkChoice } from '../dialogs/onboarding/network'
import type { ExtNetwork } from '../lib/ext-network'
import { registerLocales } from './locales'
import enCommon from '../locales/en/common.json'
import { $, installFakeRest, textOf } from './fake-rest'
import { click, flush, render, until } from './render'
import { setPluginContext } from '../lib/ctx'
import { createMockCtx } from './sdk-mock'
import en from '../locales/en/onboarding.json'

const L = (key: string, vars?: Record<string, string | number>) => textOf(en, key, vars)

const ADDRESS = '192.168.0.24'

function network(bind: 'loopback' | 'local_network', extra: Partial<ExtNetwork> = {}): ExtNetwork {
  return {
    bind,
    listening: bind,
    pending: false,
    port: 47615,
    addresses: bind === 'local_network' ? [{ address: ADDRESS }] : [],
    suggested: null,
    reason: '',
    ...extra
  }
}

const text = (view: { container: HTMLElement }) => view.container.textContent ?? ''
const toggle = (view: { container: HTMLElement }) => $(view.container, '[data-part="pair-network-toggle"]')

describe('another computer', () => {
  beforeEach(() => {
    const ctx = createMockCtx()
    setPluginContext(ctx.ctx)
    registerLocales(ctx)
  })

  it('starts on this computer only: title, what turning it on changes, the off state and "Turn on for my network"', async () => {
    installFakeRest({ 'GET /network': () => network('loopback') })
    const view = render(<NetworkChoice />)
    await flush()
    const title = $(view.container, '[data-part="pair-network-title"]')
    expect(title?.className).toContain('t-strong')
    expect(title?.textContent).toBe(L('pair.network.title'))
    expect(text(view)).toContain(L('pair.network.effect'))
    expect($(view.container, '[data-part="pair-network-state"]')?.textContent).toContain(L('pair.network.off'))
    expect($(view.container, '[data-part="pair-network-state"] [data-part="pair-network-icon"]')).not.toBeNull()
    expect(toggle(view)?.textContent).toBe(L('pair.network.turn_on'))
    expect(text(view)).not.toContain(ADDRESS)
  })

  it('stores the choice, then shows address:port without a label and "Turn off"', async () => {
    let bind: 'loopback' | 'local_network' = 'loopback'
    const rest = installFakeRest({
      'GET /network': () => network(bind),
      'POST /network': (req) => {
        bind = (req.body as { bind: 'loopback' | 'local_network' }).bind
        return network(bind)
      }
    })
    const view = render(<NetworkChoice />)
    await flush()
    click(toggle(view))
    await flush()
    const sent = rest.callsTo('POST', '/network')
    expect(sent).toHaveLength(1)
    expect((sent[0].body as { bind: string }).bind).toBe('local_network')
    await until(() => text(view).includes(`${ADDRESS}:47615`))
    expect($(view.container, '[data-part="pair-network-addresses"]')?.textContent).toBe(`${ADDRESS}:47615`)
    expect(text(view)).toContain(L('pair.network.on'))
    expect(toggle(view)?.textContent).toBe(L('pair.network.turn_off'))
    expect(text(view)).not.toContain('rede')
  })

  it('a suggested address comes alone first; every other address stays listed under "if that one doesn\'t connect"', async () => {
    // the server lists in numeric order; a bridge of a virtual machine sorts before the real card here
    const addresses = [{ address: '192.168.4.3' }, { address: '192.168.97.0' }, { address: '192.168.139.3' }]
    installFakeRest({ 'GET /network': () => network('local_network', { addresses: [addresses[1], addresses[0], addresses[2]], suggested: '192.168.4.3' }) })
    const view = render(<NetworkChoice />)
    await until(() => text(view).includes('192.168.4.3:47615'))
    expect($(view.container, '[data-part="pair-network-addresses"]')?.textContent).toBe('192.168.4.3:47615')
    expect($(view.container, '[data-part="pair-network-others-title"]')?.textContent).toBe(L('pair.network.others'))
    const others = [...view.container.querySelectorAll('[data-part="pair-network-others"] li')].map((li) => li.textContent)
    expect(others).toEqual(['192.168.97.0:47615', '192.168.139.3:47615'])
  })

  it('without a suggestion every address is listed together, in the server\'s order, with no "if that one doesn\'t connect"', async () => {
    const addresses = [{ address: '10.0.1.0' }, { address: '192.168.1.5' }]
    installFakeRest({ 'GET /network': () => network('local_network', { addresses, suggested: null }) })
    const view = render(<NetworkChoice />)
    await until(() => text(view).includes('10.0.1.0:47615'))
    const listed = [...view.container.querySelectorAll('[data-part="pair-network-addresses"] li')].map((li) => li.textContent)
    expect(listed).toEqual(['10.0.1.0:47615', '192.168.1.5:47615'])
    expect($(view.container, '[data-part="pair-network-others"]')).toBeNull()
    expect(text(view)).not.toContain(L('pair.network.others'))
  })

  it('a suggestion that is not one of the addresses is ignored (an older or a confused server): nothing is hidden', async () => {
    const addresses = [{ address: '192.168.1.5' }, { address: '192.168.2.5' }]
    installFakeRest({ 'GET /network': () => network('local_network', { addresses, suggested: '10.8.0.5' }) })
    const view = render(<NetworkChoice />)
    await until(() => text(view).includes('192.168.2.5:47615'))
    const listed = [...view.container.querySelectorAll('[data-part="pair-network-addresses"] li')].map((li) => li.textContent)
    expect(listed).toEqual(['192.168.1.5:47615', '192.168.2.5:47615'])
    expect($(view.container, '[data-part="pair-network-others"]')).toBeNull()
  })

  it('pending: says Hermes is switching, with no address and no "can connect"', async () => {
    installFakeRest({ 'GET /network': () => network('local_network', { listening: 'loopback', pending: true }) })
    const view = render(<NetworkChoice />)
    await flush()
    expect($(view.container, '[data-part="pair-network-state"]')?.textContent).toContain(L('pair.network.pending'))
    expect($(view.container, '[data-part="pair-network-addresses"]')).toBeNull()
    expect(text(view)).not.toContain(L('pair.network.on'))
  })

  it('on without a port: never "can connect"', async () => {
    installFakeRest({ 'GET /network': () => network('local_network', { port: null, listening: null }) })
    const view = render(<NetworkChoice />)
    await flush()
    expect(text(view)).not.toContain(L('pair.network.on'))
    expect($(view.container, '[data-part="pair-network-addresses"]')).toBeNull()
  })

  for (const reason of ['wsl', 'unavailable', 'needs_crypto'] as const) {
    it(`on with reason ${reason}: its own notice, no address, no "can connect"`, async () => {
      installFakeRest({ 'GET /network': () => network('local_network', { addresses: [], reason }) })
      const view = render(<NetworkChoice />)
      await flush()
      const notice = $(view.container, '[data-part="pair-network-reason"]')
      expect(notice?.getAttribute('data-reason')).toBe(reason)
      expect(notice?.textContent).toContain(L(`pair.network.reason.${reason}`))
      expect(text(view)).not.toContain(L('pair.network.on'))
      expect($(view.container, '[data-part="pair-network-addresses"]')).toBeNull()
    })
  }

  it('on with no address and no reason: says no address was found', async () => {
    installFakeRest({ 'GET /network': () => network('local_network', { addresses: [] }) })
    const view = render(<NetworkChoice />)
    await flush()
    expect($(view.container, '[data-part="pair-network-reason"]')?.getAttribute('data-reason')).toBe('unavailable')
    expect(text(view)).not.toContain(L('pair.network.on'))
  })

  it('a route this Hermes does not know yet asks for a restart, with no retry button', async () => {
    installFakeRest({
      'GET /network': () => {
        throw new Error('404: {"detail":"Not Found"}')
      }
    })
    const view = render(<NetworkChoice />)
    await flush()
    await until(() => $(view.container, '[data-part="pair-network-restart"]') !== null)
    const notice = $(view.container, '[data-part="pair-network-restart"]')
    expect(notice?.textContent).toContain(textOf(enCommon, 'update_restart'))
    expect(notice?.querySelectorAll('button').length).toBe(0)
    expect(toggle(view)).toBeNull()
  })

  it('a read that failed for another reason keeps "Try again"', async () => {
    installFakeRest({
      'GET /network': () => {
        throw new Error('boom')
      }
    })
    const view = render(<NetworkChoice />)
    await flush()
    await until(() => $(view.container, '[data-part="pair-network-restart"]') !== null)
    expect($(view.container, '[data-part="pair-network-restart"]')?.querySelectorAll('button').length).toBe(1)
  })

  it('says so when the setting did not change', async () => {
    installFakeRest({
      'GET /network': () => network('loopback'),
      'POST /network': () => {
        throw new Error('boom')
      }
    })
    const view = render(<NetworkChoice />)
    await flush()
    click(toggle(view))
    await until(() => text(view).includes(L('pair.network.failed')))
  })

  it('with `download`, a turned-on network offers the extension for the other computer', async () => {
    installFakeRest({ 'GET /network': () => network('local_network') })
    const view = render(<NetworkChoice download />)
    await flush()
    expect($(view.container, '[data-part="ext-download-button"]')?.textContent).toContain(L('pair.download.button'))
  })
})
