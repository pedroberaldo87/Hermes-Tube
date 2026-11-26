// Keeps the queue on screen in step with the extension when nothing else tells the screen.
// The `queue.changed` event only arrives when the extension's server runs in the process that serves this window; it
// can run elsewhere (messaging gateway, routine script, plugin host), and then the event is dropped. The poll is the
// guarantee, but React Query skips `refetchInterval` while the document is hidden and the host turns off refetch on
// focus, so a window that was hidden while the extension ran kept the old queue until a reload. Here:
//  - coming back to the window reads the queue again at once;
//  - a hidden window with an approved or running item still reads it, at a slower pace.
// A finished item then refreshes the ex-subscriptions and the candidates (the page's `doneSeen` effect).
// Listeners and timers go through the plugin's scoped ctx (cleared on unload/reload/disable): never on `document` or
// bare.
import { useEffect } from 'react'
import { maybePluginContext } from '../../lib/ctx'
import { invalidateRest } from '../../lib/rest'
import { QUEUE_HIDDEN_POLL_MS } from './model'

/** `fn` after `ms` through the scoped ctx; the disposer cancels it (nothing runs without a registered plugin). */
export const later = (fn: () => void, ms: number) => maybePluginContext()?.setTimeout(fn, ms)

/** `fn` every `ms` through the scoped ctx; the disposer stops it. */
export const every = (fn: () => void, ms: number) => maybePluginContext()?.setInterval(fn, ms)

function documentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

/** `active`: the queue has an approved or running item (something the extension may finish at any moment). */
export function useQueueCatchUp(active: boolean): void {
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    return maybePluginContext()?.addEventListener(document, 'visibilitychange', () => {
      if (!documentHidden()) void invalidateRest('GET /queue', 'GET /status')
    })
  }, [])

  useEffect(() => {
    if (!active) return undefined
    return every(() => {
      // visible: React Query's own poll already runs (every 2 s while something is pending)
      if (documentHidden()) void invalidateRest('GET /queue')
    }, QUEUE_HIDDEN_POLL_MS)
  }, [active])
}
