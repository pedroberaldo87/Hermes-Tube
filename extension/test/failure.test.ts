// Why a request failed, in the three ways a person can act on: Hermes unreachable, HermesTube absent in the Hermes
// that answered (`404 {"detail": "Plugin not found"}`), this browser not paired. Read from the errors the client has.
import { describe, expect, it } from 'vitest'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { ExtClient, chromeConnectionStore, pluginNotFound, type StoredConnection } from '../src/lib/client'
import { failureKey, failureKind } from '../src/lib/failure'
import { FakeNet } from './setup-net'

describe('failureKind', () => {
  it('maps the client errors to the three cases', () => {
    expect(failureKind({ code: 'ext_endpoint_down', reason: 'reconnect_needed' })).toBe('unreachable')
    expect(failureKind({ code: 'timeout' })).toBe('unreachable')
    expect(failureKind({ code: 'not_found', reason: 'plugin_absent' })).toBe('plugin_absent')
    expect(failureKind({ code: 'plugin_disabled' })).toBe('plugin_absent')
    expect(failureKind({ code: 'unauthorized', reason: 'unpaired' })).toBe('unpaired')
    expect(failureKind({ code: 'unauthorized', reason: 'server_unverified' })).toBe('unpaired')
    expect(failureKind({ code: 'invalid' })).toBe('other')
    expect(failureKind({ code: 'not_found' })).toBe('other')
    expect(failureKind(null)).toBe('other')
    expect(failureKey('bar_error', { code: 'timeout' })).toBe('bar_error_unreachable')
    expect(failureKey('bar_error', { code: 'invalid' })).toBe('bar_error')
  })

  it('recognizes the dashboard answer for a plugin it does not have', () => {
    expect(pluginNotFound({ detail: 'Plugin not found' })).toBe(true)
    expect(pluginNotFound({ detail: 'Not Found' })).toBe(false)
    expect(pluginNotFound(null)).toBe(false)
  })
})

describe('the client tells HermesTube absent from Hermes closed', () => {
  async function seed(conn: Partial<StoredConnection>) {
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { port: 443, token: 'tok-A', device_id: 'dev-A', paired_at: 1, ...conn } })
  }

  it('nothing answering → unreachable', async () => {
    const net = new FakeNet()
    await seed({ port: 47615 })
    const res = await new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 1_000, ports: [47615] }).request('GET /ext/state')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(failureKind(res.error)).toBe('unreachable')
  })

  it('not paired → unpaired', async () => {
    const net = new FakeNet()
    const res = await new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 1_000 }).request('GET /ext/state')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(failureKind(res.error)).toBe('unpaired')
  })
})
