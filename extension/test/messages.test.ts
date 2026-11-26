// Plan B24: one router decides who may send each message to the service worker. The extension's own pages (the popup,
// the first-load tab, the update page) may send every type; the content script in the top frame of a
// https://www.youtube.com page only the types the bar, the tracker and the page notices use. Pairing, the sync of the
// subscription list, the queue controls and the update download are popup-only. Anything else is refused before any
// handler runs: a subframe, another site, another extension.
import { describe, expect, it } from 'vitest'
import type { ExtRequestType } from '../../shared/ext-messages'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { BACKGROUND_MODULES } from '../src/lib/registry-background'
import { EXT_REQUEST_SENDERS, EXT_REQUEST_TYPES } from '../src/lib/routes'
import { FAKE_EXTENSION_ID, chromeFake } from './setup-chrome'
import { FakeNet } from './setup-net'

const OWN = `chrome-extension://${FAKE_EXTENSION_ID}`
const POPUP = { url: `${OWN}/popup/index.html`, origin: OWN }
const YT_TOP = { url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', origin: 'https://www.youtube.com', frameId: 0, tab: { id: 7, url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' } }
const YT_FRAME = { ...YT_TOP, frameId: 3, url: 'https://www.youtube.com/embed/AAAAAAAAAAA' }
const OTHER_SITE = { url: 'https://evil.example/', origin: 'https://evil.example', frameId: 0, tab: { id: 8, url: 'https://evil.example/' } }

/** The popup-only types the plan names (a change here is a deliberate decision, not a refactor). */
const POPUP_ONLY: readonly ExtRequestType[] = ['pair.submit', 'pair.invite', 'pair.unpair', 'sync.subscriptions', 'sync.now', 'queue.stop', 'queue.resume', 'update.fetch']

type Reply = { ok: boolean; error?: { code: string; reason?: string } }
const send = (type: string, sender: object) =>
  (chromeFake().chrome.runtime.sendMessage as unknown as (m: unknown, s: object) => Promise<Reply>)({ type, payload: {} }, sender)
const refusedForSender = (r: Reply | undefined) => r?.ok === false && r.error?.code === 'origin_forbidden' && r.error?.reason === 'sender'

function start() {
  const net = new FakeNet()
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), healthTimeoutMs: 5, requestTimeoutMs: 50 })
  const bg = createBackground({ client, modules: BACKGROUND_MODULES })
  bg.start()
  return bg
}

describe('B24: one sender rule per message type', () => {
  it('the table names every message type, and the popup-only ones are the plan list', () => {
    expect(Object.keys(EXT_REQUEST_SENDERS).sort()).toEqual([...EXT_REQUEST_TYPES].sort())
    const pagesOnly = EXT_REQUEST_TYPES.filter((t) => EXT_REQUEST_SENDERS[t] === 'pages')
    expect(pagesOnly.sort()).toEqual([...POPUP_ONLY].sort())
  })

  it('privileged_types_reject_foreign_sender: walks the whole type table', async () => {
    start()
    for (const type of EXT_REQUEST_TYPES) {
      const fromYouTube = await send(type, YT_TOP)
      if (EXT_REQUEST_SENDERS[type] === 'pages') expect(refusedForSender(fromYouTube), `${type} from a YouTube tab`).toBe(true)
      else expect(refusedForSender(fromYouTube), `${type} from a YouTube tab`).toBe(false)
      // never from a subframe or another site, whatever the type
      expect(refusedForSender(await send(type, YT_FRAME)), `${type} from a YouTube subframe`).toBe(true)
      expect(refusedForSender(await send(type, OTHER_SITE)), `${type} from another site`).toBe(true)
      // the popup may send every type
      expect(refusedForSender(await send(type, POPUP)), `${type} from the popup`).toBe(false)
    }
  })

  it('another extension gets no answer at all', async () => {
    start()
    const res = await (chromeFake().chrome.runtime.sendMessage as unknown as (m: unknown, s: object) => Promise<unknown>)(
      { type: 'pair.unpair', payload: {} },
      { id: 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz', url: 'chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz/x.html' }
    )
    expect(res).toBeUndefined()
  })
})
