// `POST /extension/setup` answers `unchanged` when the folder Hermes keeps already holds the files it ships (written
// before: the browser was closed, or the Desktop restarted before Reload). Nothing was written, so nothing says
// "Files updated" or "Hermes updated": the strip and the dialog say the files are already the ones Hermes ships and one
// step is left (Reload), and the end says what is true: the browser now runs them. A write that answers `updated` keeps
// today's texts, also after "Open the Extensions page" (whose own answer is `unchanged`: the files were just written).
import { describe, expect, it } from 'vitest'
import { RELOAD_POLL_MS } from '../lib/ext-update'
import {
  L,
  NOW_S,
  OLDER,
  P,
  SHIPPED,
  SHIPPED_VERSION,
  closedStrip,
  device,
  dialog,
  dialogPhase,
  fake,
  home,
  phaseOf,
  posts,
  reopenInDialog,
  stepOf,
  updateThroughDialog,
  useExtUpdateTest
} from './ext-update-fixture'
import { advance, click, flush, until } from './render'
import { sdkMock } from './sdk-mock'

useExtUpdateTest()

const NAME = 'Chrome — macOS'
const nowS = () => Math.floor(Date.now() / 1000)
const V = { version: SHIPPED_VERSION }
/** Every text that claims Hermes wrote the files, in both languages. */
const WROTE = (t: typeof L) => [t('update_banner.updated'), t('pair.setup.step_updated', V), t('pair.setup.step_restored', V)]

async function reloadedEnd(view: Awaited<ReturnType<typeof home>>) {
  fake.devices = [device('d1', NAME, SHIPPED_VERSION, SHIPPED, nowS() + 1)]
  await advance(RELOAD_POLL_MS + 10)
  await until(() => dialogPhase(view.container) === 'done')
}

describe('the write answers `unchanged`: the files were already there', () => {
  it('the strip, the dialog\'s steps and the end say the files are the ones Hermes ships, never that Hermes updated them', async () => {
    fake.folder = { version: SHIPPED_VERSION, files: true }
    fake.devices = [device('d1', NAME, OLDER, null, NOW_S - 20)]
    const view = await home()
    await updateThroughDialog(view)
    expect(posts()).toHaveLength(1)
    expect(phaseOf(view.container)).toBe('reload')
    const stripText = (await closedStrip(view))?.textContent ?? ''
    expect(stripText).toContain(L('update_banner.in_place'))
    expect(stripText).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))
    expect(dialog(view.container)?.querySelector('p')?.textContent).toBe(L('update_banner.in_place'))
    expect(stepOf(view.container, 'files')?.textContent).toContain(L('pair.setup.step_in_place', V))
    expect(stepOf(view.container, 'files')?.getAttribute('data-status')).toBe('done')
    expect(stepOf(view.container, 'reload')?.getAttribute('data-status')).toBe('running')
    for (const s of WROTE(L)) expect(view.text()).not.toContain(s)

    // "Open the Extensions page" again: still the same
    click(reopenInDialog(view.container))
    await until(() => posts().length === 2)
    await flush(5)
    expect((await closedStrip(view))?.textContent).toContain(L('update_banner.in_place'))

    await reloadedEnd(view)
    const end = dialog(view.container)?.textContent ?? ''
    expect(end).toContain(L('pair.setup.updated_title'))
    expect(end).toContain(L('pair.setup.step_now_runs', V))
    for (const s of WROTE(L)) expect(end).not.toContain(s)
  })

  it('PT-BR: the strip, the step and the end', async () => {
    sdkMock.locale.set('pt-BR')
    fake.folder = { version: SHIPPED_VERSION, files: true }
    fake.devices = [device('d1', NAME, OLDER, null, NOW_S - 20)]
    const view = await home()
    await updateThroughDialog(view)
    expect((await closedStrip(view))?.textContent).toContain(P('update_banner.in_place'))
    expect(stepOf(view.container, 'files')?.textContent).toContain(P('pair.setup.step_in_place', V))
    for (const s of WROTE(P)) expect(view.text()).not.toContain(s)
    await reloadedEnd(view)
    expect(dialog(view.container)?.textContent).toContain(P('pair.setup.step_now_runs', V))
  })
})

describe('the write answers `updated`: as today', () => {
  it('"Files updated", "Hermes updated the extension to version …", also after "Open the Extensions page" answers `unchanged`; the end the same', async () => {
    fake.folder = { version: OLDER, files: true }
    fake.devices = [device('d1', NAME, OLDER, null, NOW_S - 20)]
    const view = await home()
    await updateThroughDialog(view)
    expect((await closedStrip(view))?.textContent).toContain(L('update_banner.updated'))
    expect(stepOf(view.container, 'files')?.textContent).toContain(L('pair.setup.step_updated', V))
    // the page again: the backend now answers `unchanged` (the files were just written)
    click(reopenInDialog(view.container))
    await until(() => posts().length === 2)
    await flush(5)
    expect((await closedStrip(view))?.textContent).toContain(L('update_banner.updated'))
    expect((await closedStrip(view))?.textContent).not.toContain(L('update_banner.in_place'))
    expect(stepOf(view.container, 'files')?.textContent).toContain(L('pair.setup.step_updated', V))
    await reloadedEnd(view)
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_updated', V))
    expect(dialog(view.container)?.textContent).not.toContain(L('pair.setup.step_now_runs', V))
  })
})
