// The extension's real client (extension/src/lib/client.ts, with pake.ts and channel.ts) driven in Node against a
// real HermesTube server. Bundled by esbuild (tests/test_pairing_interop.py, and the probe for a second computer):
//
//   node pair_client.mjs --base http://127.0.0.1:<port> --code <6 digits> [--ports 1,2,3] [--requests 70]
//        [--parallel 8] [--restart-wait] [--downgrade] [--name "Node interop"]
//   node pair_client.mjs http://192.168.4.3:47616 <6 digits> [flags]     (the same, base and code by position)
//
// It pairs with the code (SPAKE2, token sealed in round 2), sends `--requests` sealed requests with a body one after
// the other and `--parallel` more at once, then (with `--restart-wait`) prints `{"phase":"restart"}` and waits for one
// line on stdin while the server restarts, and sends again: the client must prove the new instance and repeat the
// refused request once, never ending in `unauthorized`. With `--downgrade`, a `/health` that proves the token but
// announces no channel is served to a pairing already on `channel: 2`: it must end in `server_unverified` with no
// `Authorization` header sent. Prints JSON lines with codes and counts only (never the token or the code); the last
// line is the summary. Exit code 0 only when every step held.
import { ExtClient, memoryConnectionStore, type ConnectionStore, type StoredConnection } from '../../extension/src/lib/client'
import { serverProof } from '../../extension/src/lib/pake'

interface Args {
  base: string
  code: string
  ports: number[] | null
  requests: number
  parallel: number
  restartWait: boolean
  downgrade: boolean
  name: string
}

function parseArgs(argv: string[]): Args {
  const out: Args = { base: '', code: '', ports: null, requests: 70, parallel: 8, restartWait: false, downgrade: false, name: 'Node interop' }
  const positional: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) {
      positional.push(a)
      continue
    }
    const next = (): string => String(argv[++i] ?? '')
    if (a === '--base') out.base = next()
    else if (a === '--code') out.code = next()
    else if (a === '--ports') out.ports = next().split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0)
    else if (a === '--requests') out.requests = Number(next())
    else if (a === '--parallel') out.parallel = Number(next())
    else if (a === '--restart-wait') out.restartWait = true
    else if (a === '--downgrade') out.downgrade = true
    else if (a === '--name') out.name = next()
  }
  if (!out.base && positional[0]) out.base = positional[0]
  if (!out.code && positional[1]) out.code = positional[1]
  return out
}

const ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop'
const args = parseArgs(process.argv.slice(2))
const emit = (line: Record<string, unknown>): void => console.log(JSON.stringify(line))

/** What the wire saw: counts only. */
const wire = { health: 0, sealedRequests: 0, sealedResponses: 0, refused401: 0, bearerSent: 0, codeSent: 0 }
let stripChannel: { token: string } | null = null
/** moved forward to let a proof expire (`VERIFY_TTL_MS`) */
let skewMs = 0

const wrapped: typeof fetch = async (input, init) => {
  const url = new URL(String(input))
  const headers = new Headers(init?.headers)
  const method = (init?.method ?? 'GET').toUpperCase()
  // what the service worker's fetch adds by itself on a cross-origin request
  if (method !== 'GET') headers.set('Origin', ORIGIN)
  if (headers.has('Authorization')) wire.bearerSent += 1
  if (headers.has('X-HTBox-Auth')) wire.sealedRequests += 1
  if (typeof init?.body === 'string' && args.code && init.body.includes(args.code)) wire.codeSent += 1
  const res = await fetch(url, { ...init, headers })
  if (url.pathname === '/health') {
    wire.health += 1
    if (stripChannel && url.searchParams.get('nonce')) {
      // a server that proves the token but announces no channel (what a host without the cipher answers)
      const env = (await res.json()) as { ok: boolean; data: Record<string, unknown> }
      const nonce = url.searchParams.get('nonce') ?? ''
      const { channel: _channel, ...data } = env.data
      data.proof = await serverProof(stripChannel.token, nonce, Number(url.port), '')
      return new Response(JSON.stringify({ ...env, data }), { status: res.status, headers: { 'Content-Type': 'application/json' } })
    }
  }
  if (res.headers.get('X-HTBox-Sealed') === '2') wire.sealedResponses += 1
  if (res.status === 401) wire.refused401 += 1
  return res
}

function oneLine(): Promise<void> {
  return new Promise((resolve) => {
    process.stdin.setEncoding('utf8')
    const done = (): void => {
      process.stdin.off('data', onData)
      process.stdin.off('end', done)
      process.stdin.pause()
      resolve()
    }
    const onData = (chunk: string): void => {
      if (chunk.includes('\n')) done()
    }
    process.stdin.on('data', onData)
    process.stdin.on('end', done)
    process.stdin.resume()
  })
}

const errCode = (env: { ok: boolean; error?: { code?: string; reason?: string } }): string =>
  env.ok ? 'ok' : `${env.error?.code ?? 'unknown'}${env.error?.reason ? `:${env.error.reason}` : ''}`

async function main(): Promise<number> {
  if (!args.base || !/^\d{6}$/.test(args.code)) {
    emit({ summary: { usage: 'node pair_client.mjs <http://address:port> <6-digit code> [flags]' } })
    return 2
  }
  const u = new URL(args.base)
  const port = Number(u.port)
  const inner = memoryConnectionStore(null)
  let latest: StoredConnection | null = null
  const store: ConnectionStore = {
    load: () => inner.load(),
    save: async (c) => {
      latest = c
      await inner.save(c)
    },
    clear: () => inner.clear(),
  }
  const client = new ExtClient({
    fetch: wrapped,
    store,
    host: u.hostname,
    ports: args.ports ?? [port],
    healthTimeoutMs: 3_000,
    proofRetryMs: 50,
    now: () => Date.now() + skewMs,
  })
  const summary: Record<string, unknown> = {}
  let good = true

  const paired = await client.pair(args.code, args.name)
  summary.pair = errCode(paired)
  summary.sealedToken = (latest as StoredConnection | null)?.channel === 2
  emit({ phase: 'pair', result: summary.pair })
  if (!paired.ok) {
    summary.wire = wire
    emit({ summary })
    return 1
  }

  // one after the other, each with a body; the answer must echo what the body asked for
  let inOrder = 0
  for (let i = 0; i < args.requests; i++) {
    const want = i % 2 === 0
    const r = await client.request('PATCH /ext/prefs', { body: { only_favorites: want } })
    if (r.ok && r.data.only_favorites === want) inOrder += 1
  }
  // at once: the answers come back in any order, each opened with its own request's counter
  const batch = await Promise.all(
    Array.from({ length: args.parallel }, (_, i) => client.request('PATCH /ext/prefs', { body: { only_favorites: i % 2 === 1 } }))
  )
  const parallel = batch.filter((r, i) => r.ok && r.data.only_favorites === (i % 2 === 1)).length
  summary.sealedOk = inOrder
  summary.parallelOk = parallel
  summary.channel2 = (await store.load())?.channel === 2
  emit({ phase: 'sealed', ok: inOrder, of: args.requests, parallel, ofParallel: args.parallel })
  good = good && inOrder === args.requests && parallel === args.parallel && summary.channel2 === true

  if (args.restartWait) {
    emit({ phase: 'restart' })
    await oneLine()
    const before401 = wire.refused401
    const after = await Promise.all(
      Array.from({ length: args.parallel }, (_, i) => client.request('PATCH /ext/prefs', { body: { only_favorites: i % 2 === 0 } }))
    )
    const codes = after.map(errCode)
    const one = await client.request('GET /ext/prefs')
    summary.recovery = codes.every((c) => c === 'ok') && one.ok ? 'ok' : [...new Set([...codes, errCode(one)])].join(',')
    summary.recoveryRefused = wire.refused401 - before401
    emit({ phase: 'recovery', result: summary.recovery, refusedThenRepeated: summary.recoveryRefused })
    good = good && summary.recovery === 'ok'
  }

  if (args.downgrade) {
    const conn = await store.load()
    const bearerBefore = wire.bearerSent
    stripChannel = conn ? { token: conn.token } : null
    skewMs += 61_000 // the proof of the address expired: the next request asks `/health` again
    const r = await client.request('GET /ext/prefs')
    stripChannel = null
    summary.downgrade = errCode(r)
    summary.downgradeBearer = wire.bearerSent - bearerBefore
    emit({ phase: 'downgrade', result: summary.downgrade, bearer: summary.downgradeBearer })
    good = good && summary.downgrade === 'unauthorized:server_unverified' && summary.downgradeBearer === 0
  }

  summary.wire = wire
  good = good && wire.bearerSent === 0 && wire.codeSent === 0
  emit({ summary })
  return good ? 0 : 1
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    emit({ summary: { crash: err instanceof Error ? err.name : 'unknown' } })
    process.exit(2)
  }
)
