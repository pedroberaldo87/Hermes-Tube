// @vitest-environment node
// The screenshot audit over the scenarios the 0.2.2 review found red (review D-06, D-07, D-09, D-12): every route the
// screen asks for has an answer, the Manage header actions stay on screen at 360 px, a History row is read in full at
// 360 px (two lines, no "…"), the "Another computer" scenarios exist and the audit runs in English by default, with
// Portuguese on request. Real Chromium (skipped without it); shots go to a temporary folder, never docs/design/shots.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { buildPreview, chromiumAvailable, hostCssAvailable, issuesOf, listDir, removeTree, takeShots, tempTree } from '../preview/node.mjs'

// the class prefix build.mjs derives from the plugin id
const PREFIX = `${PLUGIN_ID.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-`
const NETWORK = ['pair-network-off', 'pair-network-on', 'pair-network-pending', 'pair-network-wsl', 'pair-network-missing']
const REVIEWED = ['onboarding-pair-code', 'onboarding-pair-down', 'onboarding-setup-offer', 'watch-error', 'manage-narrow', 'manage-error', 'history-list']

let root = ''
// contrast and accent are measured over the app's real CSS, which lives in ref/ (git-ignored, not in the public
// cut): without it every color is the browser's default and the audit would only measure that
const HOST_CSS = hostCssAvailable()

beforeAll(async () => {
  root = tempTree({ 'keep/.keep': '' })
  await buildPreview({ outdir: `${root}/out` })
}, 120_000)

afterAll(() => {
  if (root) removeTree(root)
})

describe.skipIf(!chromiumAvailable() || !HOST_CSS)('audit at 360 px', () => {
  it('the reviewed scenarios and the network ones have no problem, in English by default', async () => {
    const views = [...REVIEWED, ...NETWORK].map((id) => `real-${id}`)
    const report = await takeShots({ outdir: `${root}/out`, views, widths: [360], themes: ['light'], shotsDir: `${root}/shots`, prefix: PREFIX, writeReport: false })
    expect(report.map((r) => r.view)).toEqual(views)
    const problems = report.flatMap((r) => issuesOf(r).map((p) => `${r.view}: ${p}`))
    expect(problems).toEqual([])
    for (const r of report) expect(r.lang).toBe('en')
    expect(listDir(`${root}/shots`)).toContain('real-manage-narrow.light.360.jpg')
    // History: the line of what changed is read in full (two lines below ~480 px, no ellipsis)
    const history = report.find((r) => r.view === 'real-history-list')
    expect(history?.ellipsized.filter((e) => e.startsWith('srow'))).toEqual([])
  }, 400_000)

  it('at 900 px the hover bar of the last card in a row stays on screen (Subscriptions with the update strip)', async () => {
    const views = ['real-home-ext-outdated', 'real-home-ext-update-dialog']
    const report = await takeShots({ outdir: `${root}/out`, views, widths: [900], themes: ['light'], shotsDir: `${root}/shots-900`, prefix: PREFIX, writeReport: false })
    expect(report.flatMap((r) => issuesOf(r).map((p) => `${r.view}: ${p}`))).toEqual([])
  }, 200_000)

  it('--langs adds the Portuguese shot next to the English one', async () => {
    const report = await takeShots({ outdir: `${root}/out`, views: ['real-history-list'], widths: [360], themes: ['dark'], langs: ['en', 'pt'], shotsDir: `${root}/shots-langs`, prefix: PREFIX, writeReport: false })
    expect(report.map((r) => [r.lang, r.file])).toEqual([
      ['en', 'real-history-list.dark.360.jpg'],
      ['pt', 'real-history-list.dark.360.pt.jpg']
    ])
  }, 120_000)
})
