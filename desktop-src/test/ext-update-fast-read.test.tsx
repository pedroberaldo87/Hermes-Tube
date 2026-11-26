// How often the update strip reads `GET /devices` after a write. The fast read (`RELOAD_POLL_MS`) runs only while the
// dialog is open or a living browser is expected to report (it talked after the write, or is alive). A browser that did
// not respond (closed, or gone for good) can stay recent for days: behind the calm line it gets only the slow read
// (`DEVICES_RECHECK_MS`), which still notices it when it opens again.
import { describe, expect, it } from 'vitest'
import { $extUpdateDialog, DEVICES_RECHECK_MS, RELOAD_POLL_MS } from '../lib/ext-update'
import { BRAVE, CHROME, L, NOW_S, OLDER, SHIPPED, SHIPPED_VERSION, calm, device, dialog, dialogPhase, fake, home, reads, strip, updateThroughDialog, useExtUpdateTest } from './ext-update-fixture'
import { advance, click, flush, until } from './render'
import type { RenderResult } from './render'

useExtUpdateTest()

const IN_USE = device('d1', 'Chrome — macOS', OLDER, null, NOW_S - 20)
/** Closed during the update: last seen an hour before, it never answers. */
const CLOSED = device('d2', 'Brave — macOS', OLDER, null, NOW_S - 3_600, { created_at: NOW_S - 10 * 86_400 })

/** Reads of `GET /devices` made while the clock moves `ms`. */
async function readsOver(ms: number): Promise<number> {
  await flush(5)
  const before = reads('GET /devices')
  await advance(ms)
  await flush(5)
  return reads('GET /devices') - before
}

/** The browser in use updates; the closed one does not answer. The dialog says \"Extension updated\". */
async function oneUpdatedOneClosed(): Promise<RenderResult> {
  fake.browsers = [CHROME, BRAVE]
  fake.devices = [IN_USE, CLOSED]
  const view = await home()
  await updateThroughDialog(view)
  fake.devices = [device('d1', 'Chrome — macOS', SHIPPED_VERSION, SHIPPED, NOW_S + 5), CLOSED]
  await advance(RELOAD_POLL_MS + 10)
  await until(() => dialogPhase(view.container) === 'done')
  return view
}

describe('after a write, only a browser that did not respond is left', () => {
  it('the dialog closed: only the slow read behind the calm line, still reading', async () => {
    const view = await oneUpdatedOneClosed()
    click(dialog(view.container)!.querySelector<HTMLElement>('[data-part="ext-update-ok"]'))
    await until(() => calm(view.container))
    expect(strip(view.container)).toBeNull()
    expect(calm(view.container)?.textContent).toContain(L('update_banner.silent'))
    const made = await readsOver(10 * DEVICES_RECHECK_MS)
    expect(made).toBeGreaterThanOrEqual(9)
    expect(made).toBeLessThanOrEqual(11)
    // the calm line is still there, and nothing else
    expect(calm(view.container)).not.toBeNull()
    expect(strip(view.container)).toBeNull()
  })

  it('the dialog still open: the fast read', async () => {
    const view = await oneUpdatedOneClosed()
    expect(dialog(view.container)).not.toBeNull()
    expect(await readsOver(20 * RELOAD_POLL_MS)).toBeGreaterThanOrEqual(18)
  })
})

describe('after a write, a living browser waits for Reload', () => {
  it('the dialog closed: the fast read, as long as it waits', async () => {
    fake.devices = [IN_USE]
    const view = await home()
    await updateThroughDialog(view)
    // it talked after the write, with the old copy: Reload not pressed yet
    fake.devices = [device('d1', 'Chrome — macOS', OLDER, null, NOW_S + 30)]
    $extUpdateDialog.set(null)
    await until(() => dialog(view.container) === null)
    expect(strip(view.container)?.getAttribute('data-phase')).toBe('reload')
    expect(await readsOver(20 * RELOAD_POLL_MS)).toBeGreaterThanOrEqual(18)
  })
})
