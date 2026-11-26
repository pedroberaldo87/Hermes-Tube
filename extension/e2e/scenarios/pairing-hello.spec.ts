// The pairing screen says hello to the real extension server: opening the first-load tab while a pairing code is
// active records the instant (`meta.ext_pairing_seen_at`, exposed by `GET /status`), with no credential and nothing
// about the person; with no active code nothing is recorded.
//
// The server is the real plugin code on a throwaway database (`../live/server.py`, which refuses to start unless the
// database is inside TMPDIR), driven over stdin/stdout. Needs the project's Python (`TUBE_PY`, default `python`).
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { expect, test } from '../harness/index.ts'
import { ROOT } from '../harness/paths.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const PYTHON = process.env.TUBE_PY || 'python'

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
    const dir = mkdtempSync(join(tmp, 'tube-hello-server-'))
    const proc = spawn(PYTHON, [join(HERE, '..', 'live', 'server.py')], {
      cwd: ROOT,
      env: { ...process.env, TUBE_DB_PATH: join(dir, 'tube.db'), TMPDIR: tmp },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    return new RealServer(proc, dir)
  }

  get dbPath(): string {
    return join(this.dir, 'tube.db')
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

  /** `meta.ext_pairing_seen_at` as the server stored it (`null` = never). */
  seenAt(): number | null {
    const db = new DatabaseSync(this.dbPath, { readOnly: true })
    try {
      const row = db.prepare("SELECT value FROM meta WHERE key = 'ext_pairing_seen_at'").get() as { value?: string } | undefined
      return row?.value ? Number(row.value) : null
    } finally {
      db.close()
    }
  }

  async stop(): Promise<void> {
    await this.call({ cmd: 'stop' }).catch(() => undefined)
    this.proc.kill()
    rmSync(this.dir, { recursive: true, force: true })
  }
}

test('first-load tab: recorded only while a code is active, never a credential', async ({ context, extensionId, serviceWorker }) => {
  const server = RealServer.start()
  try {
    const { port } = await server.call<{ port: number }>({ cmd: 'start' })
    expect(port).toBeGreaterThan(0)
    const welcome = `chrome-extension://${extensionId}/popup/index.html?welcome=1`

    // no active code: the tab opens, says hello, nothing is recorded
    const first = await context.newPage()
    await first.goto(welcome)
    await expect(first.getByTestId('conn-state')).toHaveAttribute('data-state', 'unpaired')
    await first.waitForTimeout(1500)
    expect(server.seenAt()).toBeNull()
    await first.close()

    // Hermes shows a code (the welcome dialog opened); the person loads the extension and its tab opens
    await server.call({ cmd: 'code' })
    const openedAt = Math.floor(Date.now() / 1000)
    const tab = await context.newPage()
    await tab.goto(welcome)
    await expect(tab.getByTestId('conn-state')).toHaveAttribute('data-state', 'unpaired')
    await expect.poll(() => server.seenAt(), { timeout: 10_000 }).not.toBeNull()
    expect(server.seenAt()!).toBeGreaterThanOrEqual(openedAt)

    // nothing was paired and no device exists: the hello carries no credential
    expect(await server.call<unknown[]>({ cmd: 'devices' })).toEqual([])
    const st = await serviceWorker.evaluate(() => (globalThis as unknown as { __tubeDebug: { status(): Promise<{ state: string }> } }).__tubeDebug.status())
    expect(st.state).toBe('unpaired')
  } finally {
    await server.stop()
  }
})
