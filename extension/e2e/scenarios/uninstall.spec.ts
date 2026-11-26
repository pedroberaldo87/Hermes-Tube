// Removing the extension tells Hermes, in the real browser. The extension is loaded from a folder (as a person loads
// it) and paired; it asks for its disconnect-only key and registers the removal address; then it removes itself
// (`chrome.management.uninstallSelf`, the same removal as the Remove button) and the browser opens
// `GET /ext/uninstalled?d=<device>&k=<key>`:
//   1. on the stub: the request carries the device and the very key the stub handed out;
//   2. on the real plugin code (`../live/server.py`, a throwaway database inside TMPDIR): the device is revoked.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { Worker } from '@playwright/test'
import { expect, test, type SwScope } from '../harness/index.ts'
import { ROOT } from '../harness/paths.ts'

const KEY = 'e2e_disconnect_only_key_0123456789abcdef'
const HERE = dirname(fileURLToPath(import.meta.url))
const PYTHON = process.env.TUBE_PY || 'python'

type WithChrome = SwScope & { chrome: { management: { uninstallSelf(): Promise<void> } } }

/** Removes the extension from inside it; its service worker goes away with it, so the answer may never come. */
function removeExtension(sw: Worker): void {
  void sw.evaluate(() => (globalThis as unknown as WithChrome).chrome.management.uninstallSelf()).catch(() => undefined)
}

test('removing the extension opens the removal address with the right key', async ({ context, serviceWorker, stub, seedPairing }) => {
  stub.set('POST /ext/uninstall-key', { body: { ok: true, data: { key: KEY } } })
  const since = Date.now()
  const conn = await seedPairing({ waitForState: false })
  const keyAsk = await stub.waitFor((r) => r.key === 'POST /ext/uninstall-key', { since })
  expect(keyAsk.via).toMatchObject({ kind: 'channel', token: conn.token })
  // the address is registered right after the answer arrives
  await new Promise((r) => setTimeout(r, 500))

  const opened = context.waitForEvent('page', { timeout: 15_000 }).catch(() => null)
  const removedAt = Date.now()
  removeExtension(serviceWorker)

  const hit = await stub.waitFor((r) => r.path === '/ext/uninstalled', { since: removedAt, timeout: 15_000 })
  expect(hit.method).toBe('GET')
  expect(hit.query).toEqual({ d: conn.device_id, k: KEY })
  // a browser navigation: no token, no extension origin
  expect(hit.headers.authorization).toBeUndefined()
  expect(hit.headers.origin).toBeUndefined()
  expect(hit.headers.accept ?? '').toContain('text/html')
  const page = await opened
  expect(page?.url()).toBe(`http://127.0.0.1:${stub.port}/ext/uninstalled?d=${conn.device_id}&k=${KEY}`)
})

// ------------------------------------------------------------------ the real plugin code

class RealServer {
  private readonly waiting: ((line: string) => void)[] = []
  private constructor(
    private readonly proc: ChildProcessWithoutNullStreams,
    readonly dir: string
  ) {
    createInterface({ input: proc.stdout }).on('line', (line) => this.waiting.shift()?.(line))
  }

  static start(): RealServer {
    const tmp = process.env.TMPDIR || tmpdir()
    const dir = mkdtempSync(join(tmp, 'tube-uninstall-server-'))
    const proc = spawn(PYTHON, [join(HERE, '..', 'live', 'server.py')], {
      cwd: ROOT,
      env: { ...process.env, TUBE_DB_PATH: join(dir, 'tube.db'), TMPDIR: tmp },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    return new RealServer(proc, dir)
  }

  call<T = unknown>(cmd: Record<string, unknown>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server: no answer to ${String(cmd.cmd)}`)), 30_000)
      this.waiting.push((line) => {
        clearTimeout(timer)
        const msg = JSON.parse(line) as { ok: boolean; data?: T; error?: string }
        if (msg.ok) resolve(msg.data as T)
        else reject(new Error(`server: ${msg.error}`))
      })
      this.proc.stdin.write(`${JSON.stringify(cmd)}\n`)
    })
  }

  async stop(): Promise<void> {
    await this.call({ cmd: 'stop' }).catch(() => undefined)
    this.proc.kill()
    rmSync(this.dir, { recursive: true, force: true })
  }
}

type Call = { handler: string; ok: boolean }

test('the real plugin revokes the browser that removed the extension', async ({ context, serviceWorker }) => {
  const server = RealServer.start()
  try {
    const { port } = await server.call<{ port: number }>({ cmd: 'start' })
    expect(port).toBeGreaterThan(0)
    const { code } = await server.call<{ code: string }>({ cmd: 'code' })
    const paired = await serviceWorker.evaluate(
      (c) => (globalThis as unknown as SwScope).__tubeDebug.pair(c, 'Chrome — macOS') as Promise<{ ok: boolean }>,
      code
    )
    expect(paired.ok).toBe(true)
    const devices = await server.call<{ id: string }[]>({ cmd: 'devices' })
    expect(devices).toHaveLength(1)
    // the key was asked for right after pairing
    await expect
      .poll(async () => (await server.call<Call[]>({ cmd: 'calls' })).some((c) => c.handler === 'uninstall_key' && c.ok), { timeout: 10_000 })
      .toBe(true)
    await new Promise((r) => setTimeout(r, 500))

    const opened = context.waitForEvent('page', { timeout: 15_000 }).catch(() => null)
    removeExtension(serviceWorker)
    await expect.poll(async () => (await server.call<unknown[]>({ cmd: 'devices' })).length, { timeout: 15_000 }).toBe(0)
    const calls = await server.call<Call[]>({ cmd: 'calls' })
    expect(calls.some((c) => c.handler === 'uninstalled')).toBe(true)
    // the tab the browser opened says it, in the Hermes language (English here: a throwaway profile)
    const page = await opened
    expect(page).not.toBeNull()
    await expect(page!.locator('body')).toContainText('HermesTube was removed from this browser and disconnected from Hermes.')
  } finally {
    await server.stop()
  }
})
