// The network choice stays visible outside the pairing step: with `bind = local_network`, the Connected browsers
// section says "Open to this computer's network" with "Turn off" (even with no browser listed), and the click goes back
// to loopback. With loopback, nothing about the network there.
import { beforeEach, describe, expect, it } from 'vitest'
import { DevicesSection } from '../dialogs/onboarding/devices'
import { setPluginContext } from '../lib/ctx'
import en from '../locales/en/onboarding.json'
import { $, installFakeRest, textOf } from './fake-rest'
import { registerLocales } from './locales'
import { click, flush, render, until } from './render'
import { createMockCtx } from './sdk-mock'

const L = (key: string) => textOf(en, key)

const DEVICE = { id: 'd1', name: 'Chrome on Mac', created_at: 1, last_seen: null, revoked_at: null, origin: null }

function net(bind: 'loopback' | 'local_network') {
  return { bind, listening: bind, pending: false, port: 47615, addresses: bind === 'local_network' ? [{ address: '192.168.0.24' }] : [], reason: '' }
}

describe('devices and the network', () => {
  beforeEach(() => {
    const ctx = createMockCtx()
    setPluginContext(ctx.ctx)
    registerLocales(ctx)
  })

  it('bind=local_network: "Open to this computer\'s network" with Turn off, which goes back to loopback', async () => {
    let bind: 'loopback' | 'local_network' = 'local_network'
    const rest = installFakeRest({
      'GET /devices': () => ({ items: [DEVICE] }),
      'GET /network': () => net(bind),
      'POST /network': (req) => {
        bind = (req.body as { bind: 'loopback' | 'local_network' }).bind
        return net(bind)
      }
    })
    const view = render(<DevicesSection />)
    await until(() => $(view.container, '[data-part="devices-network"]') !== null)
    const line = $(view.container, '[data-part="devices-network"]')
    expect(line?.textContent).toContain(L('devices.network_on'))
    const off = $(view.container, '[data-part="devices-network-off"]')
    expect(off?.textContent).toBe(L('devices.network_turn_off'))
    click(off)
    await flush()
    const sent = rest.callsTo('POST', '/network')
    expect(sent).toHaveLength(1)
    expect((sent[0].body as { bind: string }).bind).toBe('loopback')
    await until(() => $(view.container, '[data-part="devices-network"]') === null)
  })

  it('also with no browser listed yet', async () => {
    installFakeRest({ 'GET /devices': () => ({ items: [] }), 'GET /network': () => net('local_network') })
    const view = render(<DevicesSection />)
    await until(() => $(view.container, '[data-part="devices-network"]') !== null)
  })

  it('loopback: nothing about the network', async () => {
    installFakeRest({ 'GET /devices': () => ({ items: [DEVICE] }), 'GET /network': () => net('loopback') })
    const view = render(<DevicesSection />)
    await until(() => (view.container.textContent ?? '').includes('Chrome on Mac'))
    await flush()
    expect($(view.container, '[data-part="devices-network"]')).toBeNull()
  })
})
