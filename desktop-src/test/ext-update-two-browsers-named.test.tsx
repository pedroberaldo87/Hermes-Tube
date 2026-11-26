// With several browsers, the strip and its dialog name one browser by one fixed rule: among the living browsers that
// still need the update, a browser Hermes found installed first, then the one connected first, never by when it was
// last seen (two browsers that both report every 30 s would swap at each read). A browser that already runs the
// shipped files is never named by the Reload step, the other-folder help or "Open the Extensions page": when the named
// browser updates and another still needs it, the texts move to that one. What the dialog says after the write follows
// what was true for the browsers it was opened for, decided at the click.
import { describe, expect, it } from 'vitest'
import { DEVICES_RECHECK_MS, RELOAD_POLL_MS, OTHER_FOLDER_HELP_AFTER_MS, namingOrder } from '../lib/ext-update'
import {
  BRAVE,
  CHROME,
  L,
  NOW_S,
  OLDER,
  OTHER,
  P,
  SHIPPED,
  SHIPPED_VERSION,
  closedStrip,
  device,
  dialog,
  dialogPhase,
  fake,
  go,
  help,
  home,
  phaseOf,
  posts,
  reopenInDialog,
  rowOf,
  stepOf,
  strip,
  stripAction,
  updateThroughDialog,
  useExtUpdateTest
} from './ext-update-fixture'
import { advance, click, flush, until } from './render'
import { sdkMock } from './sdk-mock'

useExtUpdateTest()

const nowS = () => Math.floor(Date.now() / 1000)
// Chrome was connected first, Brave a week later
const chrome = (version: string | null, build: string | null, seen: number) => device('d_chrome', 'Chrome — macOS', version, build, seen, { created_at: NOW_S - 30 * 86_400 })
const brave = (version: string | null, build: string | null, seen: number) => device('d_brave', 'Brave — macOS', version, build, seen, { created_at: NOW_S - 23 * 86_400 })

describe('two browsers written for; the first one updates', () => {
  it('the Reload step, the help and "Open the Extensions page" name the second one, never the first; the end once both update', async () => {
    fake.browsers = [CHROME, BRAVE]
    fake.devices = [chrome(OLDER, null, NOW_S - 20), brave(OLDER, null, NOW_S - 10)]
    const view = await home()
    await updateThroughDialog(view)
    expect(posts()[0].opts?.body).toEqual({ browser: 'chrome', open_folder: false })
    expect((await closedStrip(view))?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Google Chrome' }))

    // Chrome is reloaded; Brave keeps reporting the old copy
    fake.devices = [chrome(SHIPPED_VERSION, SHIPPED, nowS() + 1), brave(OLDER, null, nowS() + 1)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => rowOf(view.container, 'd_chrome')?.getAttribute('data-state') === 'updated')
    expect(phaseOf(view.container)).toBe('reload')
    expect(dialogPhase(view.container)).toBe('reload')
    for (const scope of [await closedStrip(view), stepOf(view.container, 'reload')]) {
      expect(scope?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Brave' }))
      expect(scope?.textContent).not.toContain('Google Chrome')
    }

    // a minute later, Brave still on the old copy: the help names Brave
    for (let i = 0; i < 4; i++) {
      fake.devices = [fake.devices[0], brave(OLDER, null, nowS())]
      await advance(OTHER_FOLDER_HELP_AFTER_MS / 3)
    }
    for (const scope of [await closedStrip(view), dialog(view.container)]) {
      expect(help(scope)?.textContent).toContain(L('update_banner.other_folder_if', { browser: 'Brave' }))
      expect(help(scope)?.textContent).not.toContain('Google Chrome')
    }
    // "Open the Extensions page", twice from the dialog (the strip behind it has no button): Brave's
    click(reopenInDialog(view.container))
    await until(() => posts().length === 2)
    await flush(5)
    click(reopenInDialog(view.container))
    await until(() => posts().length === 3)
    expect(posts()[1].opts?.body).toEqual({ browser: 'brave', open_folder: false })
    expect(posts()[2].opts?.body).toEqual({ browser: 'brave', open_folder: false })

    // Brave is reloaded: the end, with the older number's text
    fake.devices = [fake.devices[0], brave(SHIPPED_VERSION, SHIPPED, nowS() + 1)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => dialogPhase(view.container) === 'done')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.updated_title'))
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_updated', { version: SHIPPED_VERSION }))
    expect(strip(view.container)).toBeNull()
  })

  it('PT-BR: the Reload step names the second one', async () => {
    sdkMock.locale.set('pt-BR')
    fake.browsers = [CHROME, BRAVE]
    fake.devices = [chrome(OLDER, null, NOW_S - 20), brave(OLDER, null, NOW_S - 10)]
    const view = await home()
    await updateThroughDialog(view)
    fake.devices = [chrome(SHIPPED_VERSION, SHIPPED, nowS() + 1), brave(OLDER, null, nowS() + 1)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => rowOf(view.container, 'd_chrome')?.getAttribute('data-state') === 'updated')
    const closed = (await closedStrip(view))?.textContent
    expect(closed).toContain(P('pair.setup.step_reload', { browser: 'Brave' }))
    expect(closed).not.toContain('Google Chrome')
  })
})

describe('one older browser and one with other files, both alive, seen in turn', () => {
  it('the named browser, the sentence and the button stay the same over the reads; after the write the dialog says the files, through each update', async () => {
    fake.browsers = [CHROME, BRAVE]
    fake.folder = { version: SHIPPED_VERSION, files: false }
    const seenInTurn = (i: number) => [chrome(OLDER, null, nowS() - (i % 2 ? 1 : 15)), brave(SHIPPED_VERSION, OTHER, nowS() - (i % 2 ? 15 : 1))]
    fake.devices = seenInTurn(0)
    const view = await home()
    const first = { text: strip(view.container)?.textContent, action: stripAction(view.container)?.textContent }
    expect(first.text).toContain(L('update_banner.offer', { name: 'Chrome — macOS', bundled: SHIPPED_VERSION }))
    expect(first.action).toBe(L('pair.setup.update_action'))
    for (let i = 1; i <= 5; i++) {
      fake.devices = seenInTurn(i)
      await advance(DEVICES_RECHECK_MS + 10)
      await flush(3)
      expect(strip(view.container)?.textContent, `read ${i}`).toBe(first.text)
      expect(stripAction(view.container)?.textContent, `read ${i}`).toBe(first.action)
    }
    // the dialog reads at the Reload pace: its sentence and its button stay too
    click(stripAction(view.container))
    await until(() => go(view.container))
    const top = dialog(view.container)?.querySelector('p')?.textContent
    for (let i = 0; i < 4; i++) {
      fake.devices = seenInTurn(i)
      await advance(RELOAD_POLL_MS + 10)
      expect(dialog(view.container)?.querySelector('p')?.textContent).toBe(top)
      expect(go(view.container)?.textContent).toContain(L('pair.setup.update_open', { browser: 'Google Chrome' }))
    }
    click(go(view.container))
    await until(() => dialogPhase(view.container) === 'reload')
    // one of them had other files: the dialog says Hermes updated the files, whichever was seen last
    for (let i = 0; i < 3; i++) {
      fake.devices = seenInTurn(i).map((d) => ({ ...d, last_seen: (d.last_seen ?? 0) + 30 }))
      await advance(RELOAD_POLL_MS + 10)
      expect(stepOf(view.container, 'files')?.textContent).toContain(L('pair.setup.step_restored', { version: SHIPPED_VERSION }))
    }
    // Chrome is reloaded first, then Brave: the end says the files
    fake.devices = [chrome(SHIPPED_VERSION, SHIPPED, nowS() + 1), brave(SHIPPED_VERSION, OTHER, nowS() + 1)]
    await advance(RELOAD_POLL_MS + 10)
    expect((await closedStrip(view))?.textContent).toContain(L('pair.setup.step_reload', { browser: 'Brave' }))
    fake.devices = [fake.devices[0], brave(SHIPPED_VERSION, SHIPPED, nowS() + 1)]
    await advance(RELOAD_POLL_MS + 10)
    await until(() => dialogPhase(view.container) === 'done')
    expect(dialog(view.container)?.textContent).toContain(L('pair.setup.step_restored', { version: SHIPPED_VERSION }))
    expect(dialog(view.container)?.textContent).not.toContain(L('pair.setup.step_updated', { version: SHIPPED_VERSION }))
  })
})

describe('the naming order', () => {
  it('a browser Hermes found first, then the one connected first, then by id; never by when it was seen', () => {
    const c = chrome(OLDER, null, NOW_S - 1)
    const b = brave(OLDER, null, NOW_S - 100)
    const edge = device('d_edge', 'Edge — macOS', OLDER, null, NOW_S, { created_at: NOW_S - 90 * 86_400 })
    expect(namingOrder([b, c], [CHROME, BRAVE]).map((d) => d.id)).toEqual(['d_chrome', 'd_brave'])
    expect(namingOrder([{ ...c, last_seen: NOW_S - 500 }, b], [CHROME, BRAVE]).map((d) => d.id)).toEqual(['d_chrome', 'd_brave'])
    // Edge was connected before both, but Hermes did not find it: it comes after
    expect(namingOrder([edge, b, c], [CHROME, BRAVE]).map((d) => d.id)).toEqual(['d_chrome', 'd_brave', 'd_edge'])
    const twin = { ...c, id: 'd_a' }
    expect(namingOrder([c, twin], [CHROME]).map((d) => d.id)).toEqual(['d_a', 'd_chrome'])
  })
})
