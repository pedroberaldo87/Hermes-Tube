// content/sidebar — the one way a control in the bar asks the service worker to change something.
//
// Every write the bar sends to Hermes goes through `runAction`: it refuses a click or key that did not come from the
// person (`event.isTrusted` is false for anything the page dispatches), then sends one `ExtRequests` message to the
// background and hands back its envelope (`{ok, data}` or `{ok: false, error}`) for the bar to show. Nothing here
// reaches the unsubscribe queue: the allowed messages are listed below, and the queue's are not among them.
//
// What this gate covers is what leaves the page: the messages in `BAR_ACTIONS`. The bar's own look in this browser
// (the block collapsed, the dock open, the edit mode on, which folders are expanded) is kept in `chrome.storage.local`
// without it: none of that reaches Hermes, and the page cannot reach those controls (closed Shadow DOM).
import type { ExtReply, ExtRequestType, ExtRequests } from '../../../../shared/ext-messages'
import type { ContentContext } from '../../lib/content'
import { fail } from '../../lib/envelope'

/**
 * Messages a bar control may send (writes; reads go through `ctx.send` directly). `videos.state` is the card's
 * "Watch later" (the same route the video pane's quick actions use).
 */
export const BAR_ACTIONS = [
  'prefs.set',
  'channel.update',
  'channel.follow',
  'folder.create',
  'folder.update',
  'folders.reorder',
  'change.undo',
  'playlist.add',
  'videos.state'
] as const satisfies readonly ExtRequestType[]

export type BarAction = (typeof BAR_ACTIONS)[number]

/** Whether an event came from the person (tests pass their own; the default is the browser's word). */
export type TrustCheck = (e: Event) => boolean

export const isTrustedEvent: TrustCheck = (e) => e.isTrusted === true

/**
 * Sends `type` with `payload` after a real click or key. A synthetic event answers `{ok: false, error: {code:
 * 'invalid', reason: 'untrusted'}}` without sending anything.
 */
export async function runAction<K extends BarAction>(
  ctx: Pick<ContentContext, 'send'>,
  trusted: TrustCheck,
  e: Event | null,
  type: K,
  payload: ExtRequests[K]['req']
): Promise<ExtReply<K>> {
  if (!e || !trusted(e)) return fail('invalid', 'not a click from the person', { reason: 'untrusted' }) as ExtReply<K>
  if (!(BAR_ACTIONS as readonly string[]).includes(type)) return fail('invalid', `not a bar action: ${type}`) as ExtReply<K>
  return ctx.send(type, payload)
}
