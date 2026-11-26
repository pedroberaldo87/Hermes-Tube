// Plan A12: listeners and timers of screens go through the plugin ctx. Unloading the plugin (the ctx's dispose) removes
// them even when React never unmounts (the host tears the plugin down; a reload swaps the module): no listener stays
// on the document or the window, and no interval keeps firing.
import { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { PairingCode } from '../components/welcome'
import { AutoClose } from '../dialogs/onboarding/parts'
import { setPluginContext } from '../lib/ctx'
import { useNowTicker } from '../lib/jobs'
import { usePaneLink } from '../pages/home/pane-link'
import { Picker } from '../pages/manage/Picker'
import { registerLocales } from './locales'
import { render } from './render'
import { createMockCtx } from './sdk-mock'

type Add = typeof EventTarget.prototype.addEventListener
type Remove = typeof EventTarget.prototype.removeEventListener

/** Live listeners on document/window: added − removed, per target and type. */
function trackDomListeners() {
  const live = new Map<string, number>()
  const origAdd: Add = EventTarget.prototype.addEventListener
  const origRemove: Remove = EventTarget.prototype.removeEventListener
  const name = (t: EventTarget) => (t === document ? 'document' : t === window ? 'window' : null)
  const bump = (t: EventTarget, type: string, n: number) => {
    const who = name(t)
    if (who && type !== 'error') live.set(`${who}:${type}`, (live.get(`${who}:${type}`) ?? 0) + n)
  }
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, fn: Parameters<Add>[1], opts?: Parameters<Add>[2]) {
    bump(this, type, 1)
    return origAdd.call(this, type, fn, opts)
  } as Add
  EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, fn: Parameters<Remove>[1], opts?: Parameters<Remove>[2]) {
    bump(this, type, -1)
    return origRemove.call(this, type, fn, opts)
  } as Remove
  return {
    live: () => Object.fromEntries([...live].filter(([, n]) => n > 0)),
    restore() {
      EventTarget.prototype.addEventListener = origAdd
      EventTarget.prototype.removeEventListener = origRemove
    }
  }
}

function Ticker() {
  const now = useNowTicker(true, 1000)
  return <span data-now={now} />
}

function PaneLinked() {
  const [, setSeen] = useState(0)
  usePaneLink({ onTab: () => setSeen((n) => n + 1), onTarget: () => setSeen((n) => n + 1) })
  return null
}

let handle: ReturnType<typeof createMockCtx>
let dom: ReturnType<typeof trackDomListeners>

beforeEach(() => {
  vi.useFakeTimers()
  handle = createMockCtx(PLUGIN_ID)
  setPluginContext(handle.ctx)
  registerLocales(handle.ctx)
})

afterEach(() => {
  dom?.restore()
})

describe('screen listeners and timers are scoped to the plugin (A12)', () => {
  it('unload removes the picker outside-click listener and every interval, without a React unmount', () => {
    // React DOM listens on the document once per root it creates: that is the host's part, so it counts as before
    const timersBefore = vi.getTimerCount()
    render(<span />)
    dom = trackDomListeners()
    render(
      <>
        <Picker label="Folder" options={[{ value: 'a', label: 'A' }]} value="a" onClose={() => undefined} />
        <Ticker />
        <PaneLinked />
        <PairingCode code="123456" expiresAt={Date.now() + 60_000} />
        <AutoClose onDone={() => undefined} />
      </>
    )
    // jsdom's own focus bookkeeping (a 0 ms timer) is not the plugin's
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(vi.getTimerCount()).toBeGreaterThan(timersBefore)
    expect(Object.keys(dom.live())).toContain('document:mousedown')
    handle.dispose()
    expect(dom.live()).toEqual({})
    expect(vi.getTimerCount()).toBe(timersBefore)
  })
})
