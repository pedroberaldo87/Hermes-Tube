// Who may ask the service worker for something that reaches Hermes on the browser's behalf. `lib/router.ts` ignores
// other extensions and runs `messageSenderAllowed` before any handler (plan B24): the per-type table is
// `EXT_REQUEST_SENDERS` in `lib/routes.ts`.
import type { ExtRequestType } from '../../../shared/ext-messages'
import { EXT_REQUEST_SENDERS } from './routes'

const YOUTUBE_PAGE = /^https:\/\/www\.youtube\.com\//

/** The address belongs to one of this extension's own pages (`chrome-extension://<this id>/…`). */
function ownPage(url: string | undefined): boolean {
  return typeof url === 'string' && url.startsWith(chrome.runtime.getURL(''))
}

/**
 * The sender is this extension's own page (the popup), its own page open as a top-level tab (the pairing screen the
 * first load opens, `popup/index.html?welcome=1`), or its content script in the top frame of a https://www.youtube.com
 * page. A sender from a tab must say it is the top frame (`frameId` 0): a missing frame id is refused, not trusted.
 */
export function senderAllowed(sender: chrome.runtime.MessageSender | null | undefined): boolean {
  if (!sender || sender.id !== chrome.runtime.id) return false
  if (sender.tab) {
    if (sender.frameId !== 0) return false
    const url = sender.url ?? sender.tab.url ?? ''
    return YOUTUBE_PAGE.test(url) || ownPage(url)
  }
  return ownPage(sender.url)
}

/** The sender is one of this extension's own pages (the popup, or its own page open as a tab), in any frame. */
export function fromOwnPage(sender: chrome.runtime.MessageSender | null | undefined): boolean {
  return Boolean(sender && sender.id === chrome.runtime.id && ownPage(sender.url))
}

/**
 * The background router's rule (plan B24): `pages` types only from this extension's own pages; `pages_and_youtube`
 * also from the content script in the top frame of a https://www.youtube.com page (`senderAllowed`). An unknown type,
 * a subframe, another site or another extension: refused.
 */
export function messageSenderAllowed(type: string, sender: chrome.runtime.MessageSender | null | undefined): boolean {
  const rule = (EXT_REQUEST_SENDERS as Record<string, string | undefined>)[type as ExtRequestType]
  if (rule === 'pages') return fromOwnPage(sender)
  if (rule === 'pages_and_youtube') return fromOwnPage(sender) || senderAllowed(sender)
  return false
}
