// @vitest-environment node
// Plan C20: the service worker's debug hooks (`globalThis.__tubeDebug`: dispatch without a sender, pair, discover…) are
// left out of the release build. Only a build made with TUBE_EXT_DEBUG=1 (the Playwright harness) carries them.
import { describe, expect, it } from 'vitest'

type Fs = { readFileSync(p: string, enc: 'utf8'): string; mkdtempSync(prefix: string): string; rmSync(p: string, o: object): void }
type Vite = { build(c: { configFile: string; mode: string; logLevel: string }): Promise<unknown> }
const fs = (): Promise<Fs> => import('node:fs' as string) as Promise<Fs>
const EXT = (import.meta as unknown as { dirname: string }).dirname.replace(/\/test$/, '')
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env

/** builds only the service worker into a fresh folder and returns background.js */
async function buildBackground(debug: boolean): Promise<string> {
  const f = await fs()
  const dir = f.mkdtempSync(`${env.TMPDIR || '/tmp'}/tube-ext-hygiene-`)
  const saved = { dist: env.EXT_DIST_DIR, debug: env.TUBE_EXT_DEBUG }
  env.EXT_DIST_DIR = dir
  if (debug) env.TUBE_EXT_DEBUG = '1'
  else delete env.TUBE_EXT_DEBUG
  try {
    const vite = (await import('vite' as string)) as Vite
    await vite.build({ configFile: `${EXT}/vite.config.ts`, mode: 'background', logLevel: 'silent' })
    return f.readFileSync(`${dir}/background.js`, 'utf8')
  } finally {
    if (saved.dist === undefined) delete env.EXT_DIST_DIR
    else env.EXT_DIST_DIR = saved.dist
    if (saved.debug === undefined) delete env.TUBE_EXT_DEBUG
    else env.TUBE_EXT_DEBUG = saved.debug
    f.rmSync(dir, { recursive: true, force: true })
  }
}

describe('C20: build hygiene', () => {
  it('background.js does not contain __tubeDebug', async () => {
    const js = await buildBackground(false)
    expect(js).toContain('createBackground') // the real service worker was built
    expect(js).not.toContain('__tubeDebug')
  }, 120_000)

  it('a build for the Playwright harness (TUBE_EXT_DEBUG=1) keeps the hooks', async () => {
    expect(await buildBackground(true)).toContain('__tubeDebug')
  }, 120_000)
})

describe('C-15: build targets', () => {
  it('every build target has its entry file and build:ext runs exactly those targets', async () => {
    type F = Fs & { existsSync(p: string): boolean }
    const f = (await fs()) as F
    const { ENTRIES } = (await import(`${EXT}/vite.config.ts` as string)) as { ENTRIES: Record<string, string> }
    expect(Object.keys(ENTRIES)).toEqual(['background', 'content', 'popup'])
    for (const [target, entry] of Object.entries(ENTRIES)) expect(f.existsSync(entry), target).toBe(true)
    const pkg = JSON.parse(f.readFileSync(`${EXT}/../package.json`, 'utf8')) as { scripts: Record<string, string> }
    const script = pkg.scripts['build:ext']
    expect(script).not.toContain('main-world')
    expect(/for m in ([\w ]+); do/.exec(script)?.[1].split(' ')).toEqual(Object.keys(ENTRIES))
  })
})
