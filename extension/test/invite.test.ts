// The invitation in the extension package: the first run pairs with no code (`POST /pair/invite`), once; a refused
// or expired one falls back to the code (which keeps working); one that found nobody is tried again later.
import { describe, expect, it } from 'vitest'
import type { Envelope } from '../../shared/api-types'
import { STORAGE_KEYS, type ExtRequests, type InviteRecord } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { INVITE_FILE } from '../src/lib/package-files'
import { createPairing } from '../src/background/pairing'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore, type StoredConnection } from '../src/lib/client'
import { type InviteFile, inviteAddress, parseInvite, readPackagedInvite } from '../src/lib/invite'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'
import { FakeNet } from './setup-net'
import { rawConnection, storedPairing } from './stored-connection'

const PORT = EXT_PORTS[1]
const TICKET = `inv_${'A'.repeat(20)}${'b'.repeat(23)}`
const TOKEN = 'tok_from_the_invitation_0123456789abcdef'
const NOW_S = Math.floor(Date.now() / 1000)

const file = (over: Partial<InviteFile> = {}): InviteFile => ({ invite: TICKET, address: `http://127.0.0.1:${PORT}`, expires_at: NOW_S + 1800, ...over })

function world(opts: { invite?: InviteFile | null; serverTicket?: string; up?: boolean; code?: string } = {}) {
  const net = new FakeNet()
  const server = net.addServer(PORT, { invite: opts.serverTicket ?? TICKET, issuedToken: TOKEN, deviceId: 'dev_inv', pairingCode: opts.code })
  server.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE } }))
  if (opts.up === false) net.down(PORT)
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports: [PORT] })
  const pairing = createPairing({
    firstSyncDelayMs: 60_000,
    deviceName: () => 'Chrome — macOS',
    clientFor: (ports) => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports }),
    readInvite: async () => (opts.invite === undefined ? file() : opts.invite)
  })
  const bg = createBackground({ client, modules: [pairing] })
  bg.start()
  return { net, server, client, bg }
}

const send = <K extends keyof ExtRequests>(type: K, payload: ExtRequests[K]['req']) =>
  chromeFake().chrome.runtime.sendMessage({ type, payload }) as Promise<Envelope<ExtRequests[K]['res']>>

const settle = async () => {
  await chromeFake().flush()
  await new Promise((r) => setTimeout(r, 5))
  await chromeFake().flush()
}

const stored = () => chromeFake().storage.get(STORAGE_KEYS.connection) as StoredConnection | undefined
const record = () => chromeFake().storage.get(STORAGE_KEYS.invite) as InviteRecord | undefined

describe('the invitation file', () => {
  it('accepts only the expected shape', () => {
    const ok = { kind: 'extension-invite', v: 1, invite: TICKET, address: 'http://127.0.0.1:47615', expires_at: 2_000_000_000, note: 'x' }
    expect(parseInvite(ok)).toEqual({ invite: TICKET, address: 'http://127.0.0.1:47615', expires_at: 2_000_000_000 })
    expect(parseInvite({ ...ok, address: null })?.address).toBeNull()
    for (const bad of [
      null,
      [],
      { ...ok, kind: 'other' },
      { ...ok, v: 2 },
      { ...ok, invite: 'inv_short' },
      { ...ok, invite: 'tok_' + 'A'.repeat(43) },
      { ...ok, expires_at: 'soon' },
      { ...ok, address: 'http://evil.example.com:80' },
      // only this computer: any https address makes the file not an invitation
      { ...ok, address: 'https://hermes.example.net:8443' },
      { ...ok, address: 'https://127.0.0.1:47615' },
      { ...ok, address: 'http://localhost:47615' },
      { ...ok, address: 'http://127.0.0.1:80' }
    ]) {
      expect(parseInvite(bad)).toBeNull()
    }
    expect(inviteAddress('https://hermes.example.net')).toBeUndefined()
  })

  it('carries only a port of EXT_PORTS: 47615 to 47624 pass, 47630 and the neighbours do not', () => {
    expect(inviteAddress('http://127.0.0.1:47615')).toBe('http://127.0.0.1:47615')
    expect(inviteAddress('http://127.0.0.1:47624')).toBe('http://127.0.0.1:47624')
    for (const port of [47630, 47614, 47625, 1024, 65535]) {
      expect(inviteAddress(`http://127.0.0.1:${port}`), String(port)).toBeUndefined()
      expect(parseInvite({ kind: 'extension-invite', v: 1, invite: TICKET, address: `http://127.0.0.1:${port}`, expires_at: 2_000_000_000 }), String(port)).toBeNull()
    }
  })

  it('is read from the extension package itself', async () => {
    const urls: string[] = []
    const fetchImpl = (async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify({ kind: 'extension-invite', v: 1, invite: TICKET, address: null, expires_at: 2_000_000_000 }))
    }) as unknown as typeof fetch
    expect(await readPackagedInvite(fetchImpl)).toMatchObject({ invite: TICKET })
    expect(urls).toEqual([chrome.runtime.getURL(INVITE_FILE)])
    const missing = (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    expect(await readPackagedInvite(missing)).toBeNull()
  })
})

describe('first run', () => {
  it('installed with an invitation → paired with no code, the same token and device the code gives', async () => {
    const w = world()
    chromeFake().events.installed.emit({ reason: 'install' } as chrome.runtime.InstalledDetails)
    await settle()
    await expect.poll(async () => (await storedPairing())?.token).toBe(TOKEN)
    expect(rawConnection()).not.toHaveProperty('token')
    expect(stored()).toMatchObject({ port: PORT, device_id: 'dev_inv', auth: 'invite1' })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
    expect(w.net.requests({ path: '/pair/invite' })[0].body).toEqual({ invite: TICKET, name: 'Chrome — macOS' })
    expect(w.net.requests({ path: '/pair/complete' })).toHaveLength(0)
    expect(record()).toMatchObject({ outcome: 'paired' })
    // the ticket itself is never stored
    expect(JSON.stringify([...chromeFake().storage.entries()])).not.toContain(TICKET)
    expect((await w.client.status()).state).toBe('connected')
  })

  it('the popup asking again after pairing: nothing is sent (the recorded outcome comes back)', async () => {
    const w = world()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'paired' } })
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'paired' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
  })

  it('a refused invitation (used, replaced, unknown) → the code, and the same ticket is never sent again', async () => {
    const w = world({ serverTicket: `inv_${'Z'.repeat(43)}`, code: '481516' })
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'refused', reason: 'unknown' } })
    expect(stored()).toBeUndefined()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'refused' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
    // the code still pairs
    const res = await send('pair.submit', { code: '481516', port: PORT })
    expect(res.ok).toBe(true)
    expect(stored()?.auth).toBe('pake1')
  })

  it('an expired invitation is not sent at all', async () => {
    const w = world({ invite: file({ expires_at: NOW_S - 1 }) })
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'expired' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(0)
  })

  it('Hermes not answering yet → tried again later (the popup opening), then pairs', async () => {
    const w = world({ up: false })
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'unreachable' } })
    const again = w.net.addServer(PORT, { invite: TICKET, issuedToken: TOKEN, deviceId: 'dev_inv' })
    again.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE } }))
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'paired' } })
    expect((await storedPairing())?.token).toBe(TOKEN)
  })

  it('no invitation in the package (a build without one) → nothing happens', async () => {
    const w = world({ invite: null })
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'none' } })
    expect(w.net.log).toHaveLength(0)
  })
})
