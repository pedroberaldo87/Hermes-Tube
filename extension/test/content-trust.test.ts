// Plan C18: what a YouTube page script can do to the content script. A page can dispatch any DOM event
// (they cross the isolated worlds) and click any element it can reach. It must not be able to switch the extension
// off with the takeover event, reach into the notices' Shadow roots, or press Cancel/Stop for the person.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OVERLAY_TAG, showSyncOverlay } from '../src/content/sync-overlay'
import { closedRootOf } from '../src/lib/closed-shadow'
import { TAKEOVER_EVENT, startContent, type ContentModule } from '../src/lib/content'

afterEach(() => {
  document.body.innerHTML = ''
})

function fakeModule(name: string, log: string[]): ContentModule {
  return {
    MODULE: name,
    COMMANDS: [],
    matches: () => true,
    start: () => void log.push(`start:${name}`),
    stop: () => void log.push(`stop:${name}`)
  } as unknown as ContentModule
}
const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
}

describe('C18: page signals cannot switch the extension off', () => {
  it('a page-dispatched tube-ext:takeover does not stop modules', async () => {
    const log: string[] = []
    const rt = await startContent({ modules: [fakeModule('live', log)], url: () => new URL('https://www.youtube.com/') })
    await settle()
    expect(rt.active()).toEqual(['live'])
    // a page script: the same event a new copy would fire
    document.dispatchEvent(new CustomEvent(TAKEOVER_EVENT))
    await settle()
    expect(rt.active()).toEqual(['live'])
    expect(log).not.toContain('stop:live')
    rt.dispose()
  })

  it('an orphaned copy (the extension was reloaded: no runtime) still yields to the new one', async () => {
    const log: string[] = []
    const url = () => new URL('https://www.youtube.com/')
    const old = await startContent({ modules: [fakeModule('old', log)], url, orphaned: () => true })
    await settle()
    const fresh = await startContent({ modules: [fakeModule('new', log)], url })
    await settle()
    expect(old.active()).toEqual([])
    expect(fresh.active()).toEqual(['new'])
    fresh.dispose()
  })
})

describe('C18: the notices are closed to the page', () => {
  it('overlay host.shadowRoot is null', () => {
    const o = showSyncOverlay({ onCancel: () => undefined })
    const host = document.querySelector(OVERLAY_TAG) as HTMLElement
    expect(host.shadowRoot).toBeNull()
    expect(closedRootOf(host)?.querySelector('button')).not.toBeNull()
    o.remove()
  })

  it('an untrusted click or Esc on Cancel does nothing; a real one cancels', () => {
    const onCancel = vi.fn()
    const o = showSyncOverlay({ onCancel })
    const host = document.querySelector(OVERLAY_TAG)!
    const btn = (closedRootOf(host) ?? host.shadowRoot)!.querySelector('button')!
    btn.click() // synthetic: isTrusted false
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onCancel).not.toHaveBeenCalled()
    o.remove()
    const real = vi.fn()
    const o2 = showSyncOverlay({ onCancel: real, trusted: () => true })
    const host2 = document.querySelector(OVERLAY_TAG)!
    ;(closedRootOf(host2) ?? host2.shadowRoot)!.querySelector('button')!.click()
    expect(real).toHaveBeenCalledTimes(1)
    o2.remove()
  })
})
