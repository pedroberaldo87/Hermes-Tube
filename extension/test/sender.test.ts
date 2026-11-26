// Who may ask the service worker for something that reaches Hermes (`lib/sender.ts`): this extension's popup, its
// content script in the top frame of a https://www.youtube.com page, or one of its own pages open as a top-level tab
// (the pairing screen the first load opens, `popup/index.html?welcome=1`). Everything else is refused.
import { describe, expect, it } from 'vitest'
import { WELCOME_PAGE } from '../src/background/welcome'
import { senderAllowed } from '../src/lib/sender'
import { FAKE_EXTENSION_ID } from './setup-chrome'

const OWN = `chrome-extension://${FAKE_EXTENSION_ID}/`
const OTHER_EXT = 'chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz/'
const WELCOME_URL = `${OWN}${WELCOME_PAGE}`
const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'

type Sender = chrome.runtime.MessageSender
const tab = (url: string) => ({ id: 9, url }) as chrome.tabs.Tab
const s = (v: Partial<Sender>): Sender => ({ id: FAKE_EXTENSION_ID, ...v }) as Sender

describe('senderAllowed', () => {
  const allowed: Array<[string, Sender]> = [
    ['the popup (no tab)', s({ url: `${OWN}popup/index.html`, origin: OWN.slice(0, -1) })],
    ['the content script in a top-level YouTube page', s({ tab: tab(YT), frameId: 0, url: YT })],
    ['the welcome tab (own page, top frame)', s({ tab: tab(WELCOME_URL), frameId: 0, url: WELCOME_URL, origin: OWN.slice(0, -1) })],
    ['another page of this extension open in a tab (top frame)', s({ tab: tab(`${OWN}popup/index.html`), frameId: 0, url: `${OWN}popup/index.html` })],
    ['the welcome tab when only the tab carries the address', s({ tab: tab(WELCOME_URL), frameId: 0 })]
  ]
  for (const [what, sender] of allowed) {
    it(`accepted: ${what}`, () => {
      expect(senderAllowed(sender)).toBe(true)
    })
  }

  const refused: Array<[string, Sender | null | undefined]> = [
    ['no sender', null],
    ['undefined sender', undefined],
    ['another extension (id)', { ...s({ tab: tab(WELCOME_URL), frameId: 0, url: WELCOME_URL }), id: 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' }],
    ['a page of another extension in a tab', s({ tab: tab(`${OTHER_EXT}popup/index.html`), frameId: 0, url: `${OTHER_EXT}popup/index.html` })],
    ['an own page inside a frame of a tab', s({ tab: tab(WELCOME_URL), frameId: 3, url: WELCOME_URL })],
    ['an own page inside a frame of another site', s({ tab: tab('https://evil.example/'), frameId: 2, url: WELCOME_URL })],
    ['an own page in a tab without a frame id', s({ tab: tab(WELCOME_URL), url: WELCOME_URL })],
    ['a look-alike extension address (own id as a prefix)', s({ tab: tab(`chrome-extension://${FAKE_EXTENSION_ID}x/a.html`), frameId: 0, url: `chrome-extension://${FAKE_EXTENSION_ID}x/a.html` })],
    ['another site in a tab', s({ tab: tab('https://evil.example/'), frameId: 0, url: 'https://evil.example/' })],
    ['a top-level tab whose frame says another site while the tab says the welcome page', s({ tab: tab(WELCOME_URL), frameId: 0, url: 'https://evil.example/' })],
    ['a YouTube frame that is not the top one', s({ tab: tab(YT), frameId: 4, url: 'https://www.youtube.com/embed/x' })],
    ['a YouTube tab without a frame id', s({ tab: tab(YT), url: YT })],
    ['a tab with no address at all', s({ tab: { id: 9 } as chrome.tabs.Tab, frameId: 0 })],
    ['a page of another extension without a tab', s({ url: `${OTHER_EXT}x.html` })],
    ['a sender without a page', s({})]
  ]
  for (const [what, sender] of refused) {
    it(`refused: ${what}`, () => {
      expect(senderAllowed(sender)).toBe(false)
    })
  }
})
