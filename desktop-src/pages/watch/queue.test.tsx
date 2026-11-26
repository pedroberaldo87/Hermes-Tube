// "Up next" queue panel on its own: a video id is never trusted inside a CSS selector (plan C10), and a drag stays
// inside the plugin's scope (plan A12: no document listener, no capture phase, Escape still reaches the app).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FeedItem } from '../../../shared/api-types'
import { PLUGIN_ID } from '../../../shared/ids'
import { setPluginContext } from '../../lib/ctx'
import { useT } from '../../lib/i18n'
import type { Queue } from '../../lib/queue'
import { registerLocales } from '../../test/locales'
import { flush, render } from '../../test/render'
import { createMockCtx } from '../../test/sdk-mock'
import { QueuePanel } from './queue'

const NOW_S = Math.floor(Date.now() / 1000)

function item(id: string, n: number): FeedItem {
  return {
    video: { id, title: `Video ${n}`, channel_id: `UC${String(n).padStart(22, 'x')}`, channel_title: `Channel ${n}`, published_at: NOW_S - n * 3600, duration_s: 600, is_short: false },
    channel: null,
    why: null,
    badges: [],
    is_new: false,
    state: 'new',
    reaction: null
  } as unknown as FeedItem
}

function Panel({ queue, seq = 1 }: { queue: Queue; seq?: number }) {
  const t = useT('watch')
  return <QueuePanel queue={queue} t={t} seq={seq} now={NOW_S * 1000} />
}

const rowOf = (root: ParentNode, i: number) => root.querySelectorAll<HTMLElement>('[data-part="watch-next-item"]')[i]
const part = (row: HTMLElement, name: string) => row.querySelector<HTMLElement>(`[data-part="${name}"]`)!

function keydown(el: Element, key: string, extra: Partial<KeyboardEventInit> = {}): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })
  act(() => {
    el.dispatchEvent(ev)
  })
  return ev
}

function pointer(target: EventTarget, type: string, clientY: number): void {
  act(() => {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 40, clientY }))
  })
}

let errors: unknown[]
const onError = (e: ErrorEvent) => {
  errors.push(e.error ?? e.message)
  e.preventDefault()
}

beforeEach(() => {
  const handle = createMockCtx(PLUGIN_ID)
  setPluginContext(handle.ctx)
  registerLocales(handle.ctx)
  errors = []
  window.addEventListener('error', onError)
})

afterEach(() => {
  window.removeEventListener('error', onError)
  vi.restoreAllMocks()
})

describe('queue ids in selectors (C10)', () => {
  it('a video id with a quote: the open effect and a keyboard move do not throw', async () => {
    const odd = 'a"b] x'
    const queue: Queue = { origin: null, items: [item('wjZofJX0v4M', 1), item(odd, 2), item('VMj-3S1tku0', 3)], current: odd, serial: 1 }
    // the list scrolls, so the open effect looks the current row up by its id
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100)
    const v = render(<Panel queue={queue} />)
    await flush()
    v.rerender(<Panel queue={queue} seq={2} />)
    await flush()
    const row = part(rowOf(v.container, 1), 'watch-next-row')
    row.focus()
    keydown(row, 'ArrowDown', { altKey: true })
    await flush()
    expect(errors).toEqual([])
    expect(v.container.querySelectorAll('[data-part="watch-next-item"]')).toHaveLength(3)
  })
})

describe('drag stays in scope (A12)', () => {
  it('escape_reaches_app_during_drag', async () => {
    const queue: Queue = { origin: null, items: [item('wjZofJX0v4M', 1), item('VMj-3S1tku0', 2), item('ujkD4SxPKOI', 3)], current: 'wjZofJX0v4M', serial: 1 }
    // the app listens for keys on its own window, in the bubble phase
    const appKeys: Array<{ key: string; prevented: boolean }> = []
    const appKey = (e: KeyboardEvent) => appKeys.push({ key: e.key, prevented: e.defaultPrevented })
    window.addEventListener('keydown', appKey)
    try {
      const v = render(<Panel queue={queue} />)
      await flush()
      const docListen = vi.spyOn(document, 'addEventListener')
      pointer(part(rowOf(v.container, 1), 'watch-next-grip'), 'pointerdown', 100)
      expect(rowOf(v.container, 1).getAttribute('data-dragging')).toBe('true')
      // the drag put nothing on the document (and so nothing in its capture phase)
      expect(docListen.mock.calls.map(([type, , opts]) => `${type}${opts === true ? ' (capture)' : ''}`)).toEqual([])
      // Escape anywhere else in the app reaches the app untouched
      const outside = keydown(document.body, 'Escape')
      expect(outside.defaultPrevented).toBe(false)
      expect(appKeys).toEqual([{ key: 'Escape', prevented: false }])
      // Escape where the drag put the focus (the dragged row) cancels the drag, and still reaches the app
      expect(v.container.contains(document.activeElement)).toBe(true)
      keydown(document.activeElement!, 'Escape')
      expect(v.container.querySelector('[data-dragging="true"]')).toBeNull()
      expect(appKeys.map((k) => k.key)).toEqual(['Escape', 'Escape'])
    } finally {
      window.removeEventListener('keydown', appKey)
    }
  })
})
