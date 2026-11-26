// The mascot switch is a plugin option (`mascot_favorites` in the `config_schema`, sent back in `GET /status`), not
// a page of its own in Settings ▸ Plugins: a page registered there would take the gear in Capabilities ▸ Plugins away
// from the options form (language, intervals...). register() adds no settings page and does no network; with
// `mascot_favorites: false` in the status the mascot says nothing (and keeps learning, so turning it back on dumps
// no backlog).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID, STATUS_POLL_MS } from '../../shared/ids'
import { $petFallback } from '../lib/pet'
import { ShellHost } from '../lib/shell'
import enChat from '../locales/en/chat.json'
import ptChat from '../locales/pt-BR/chat.json'
import plugin from '../main'
import { registerLocales } from './locales'
import { advance, flush, render } from './render'
import { listRepoFiles, readRepoFile } from './repo.mjs'
import { createMockCtx, sdkMock } from './sdk-mock'

type StatusWithOption = StatusResponse & { mascot_favorites?: boolean }

function status(latest: string, mascot?: boolean): StatusWithOption {
  return {
    new_total: 1,
    new_by_tab: [],
    fav_new: [{ channel_id: 'UC1', title: 'Veritasium', count: 1, latest_video_id: latest, latest_title: 'Sky' }],
    ext_endpoint_up: true,
    last_rss_at: null,
    refresh_running: false,
    queue_pending: 0,
    search_pending: 0,
    devices_online: 0,
    ext_port: null,
    rss_down_since: null,
    rss_fallback_channels: 0,
    ...(mascot === undefined ? {} : { mascot_favorites: mascot })
  }
}

let handle: ReturnType<typeof createMockCtx>
let statusSeq: StatusWithOption[]
let served: number

beforeEach(() => {
  statusSeq = []
  served = 0
  sdkMock.restHandler = (rawPath) => {
    const path = rawPath.split('?')[0]
    if (path === '/status') {
      const s = statusSeq[Math.min(served, statusSeq.length - 1)]
      served += 1
      return { ok: true, data: s }
    }
    return { ok: true, data: { items: [] } }
  }
  handle = createMockCtx(PLUGIN_ID)
  plugin.register(handle.ctx)
})

afterEach(() => {
  vi.useRealTimers()
  handle.dispose()
})

describe('register(): no page of its own in Settings ▸ Plugins', () => {
  it('registers no settings page, so the gear keeps opening the options form; no network', () => {
    expect(handle.registrations.filter((r) => r.area === 'settings.plugins')).toEqual([])
    expect(sdkMock.restCalls).toEqual([])
  })
})

describe('the mascot follows `mascot_favorites` from GET /status', () => {
  async function run(seq: StatusWithOption[]) {
    vi.useFakeTimers()
    statusSeq = seq
    // the interface texts already arrived (the mascot says nothing with an empty line)
    registerLocales(handle.ctx)
    render(<ShellHost />)
    await flush()
    for (let i = 1; i < seq.length; i++) await advance(STATUS_POLL_MS)
    expect(served).toBeGreaterThanOrEqual(seq.length)
  }
  const said = () => [...sdkMock.petLines.map((l) => l.text), ...($petFallback.get() ? [$petFallback.get()?.text] : [])]

  it('option on (or not sent): a new favorite video is announced', async () => {
    await run([status('v1'), status('v2', true)])
    expect(said()).toHaveLength(1)
  })

  it('`mascot_favorites: false`: no mascot line at all, neither in the bubble nor on the chip', async () => {
    await run([status('v1', false), status('v2', false), status('v3', false)])
    expect(sdkMock.petLines).toEqual([])
    expect($petFallback.get()).toBeNull()
  })

  it('turned back on: what arrived while it was off is not dumped; the next new video is', async () => {
    await run([status('v1', false), status('v2', false), status('v2', true), status('v3', true)])
    expect(said()).toHaveLength(1)
    expect(sdkMock.petLines[0]?.options).toMatchObject({ id: 'fav:UC1' })
  })
})

describe('nothing is left of the local switch', () => {
  it('the `mascot.setting` texts are gone from both languages', () => {
    expect((enChat.mascot as Record<string, unknown>).setting).toBeUndefined()
    expect((ptChat.mascot as Record<string, unknown>).setting).toBeUndefined()
  })

  it('no source mentions the removed component or its storage key', () => {
    const files = listRepoFiles('desktop-src', ['.ts', '.tsx']).filter((f) => !f.startsWith('desktop-src/test/') && !f.startsWith('desktop-src/types/'))
    expect(files.length).toBeGreaterThan(20)
    const hits = files.filter((f) => /MascotSettings|setMascotEnabled|isMascotEnabled|chat\.mascot\.enabled|mascot\.setting/.test(readRepoFile(f)))
    expect(hits).toEqual([])
  })
})
