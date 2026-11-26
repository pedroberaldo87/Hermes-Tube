// (Chromium) Real layout of the outdated-extension line in "Connected browsers", over the built preview. For each
// scenario × width × language × theme: the measurements of every line (lines, cut, "…", the "Disconnect" button of
// its row) and, for the scenarios given in `shown`, whether that part of the dialog is in view once the screenshot
// collector has walked the dialog body and put it back at the top (preview/node.mjs `settle`). No network.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/* runs in the browser (no closures) */
function measureNotes() {
  const out = []
  for (const note of document.querySelectorAll('[data-part="device-outdated"]')) {
    const row = note.closest('[data-part="device-row"]')
    const button = row?.querySelector('[data-part="device-revoke"]')
    if (!row || !button) continue
    button.scrollIntoView({ block: 'center' })
    const cs = getComputedStyle(note)
    const nr = note.getBoundingClientRect()
    const rr = row.getBoundingClientRect()
    const br = button.getBoundingClientRect()
    const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2)
    out.push({
      row: row.dataset.id ?? '',
      text: (note.textContent ?? '').trim(),
      width: Math.round(nr.width),
      lines: +(nr.height / parseFloat(cs.lineHeight)).toFixed(2),
      cut: note.scrollHeight > note.clientHeight + 1 || note.scrollWidth > note.clientWidth + 1,
      ellipsis: cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap',
      buttonHit: !!hit && button.contains(hit),
      buttonInRow: br.left >= rr.left - 0.5 && br.right <= rr.right + 0.5 && br.top >= rr.top - 0.5 && br.bottom <= rr.bottom + 0.5,
      buttonAboveNote: br.bottom <= nr.top + 1
    })
  }
  return out
}

/* runs in the browser: the collector's walk, its wait, then whether each `sel` match is inside the visible body */
async function walkThenCheck(sel) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el)
    if (!/(auto|scroll)/.test(cs.overflowY) || el.scrollHeight <= el.clientHeight + 1) continue
    for (let y = 0; y < el.scrollHeight; y += 300) {
      el.scrollTop = y
      await wait(40)
    }
    el.scrollTop = 0
  }
  await wait(700)
  const body = document.querySelector('[data-part="dialog-body"]')
  const box = body?.getBoundingClientRect()
  return [...document.querySelectorAll(sel)].map((el) => {
    const r = el.getBoundingClientRect()
    return !!box && r.height > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
  })
}

export async function measureDeviceNotes({ outdir, notes, shown, widths, langs, themes }) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  const one = async (id, width, lang, theme) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.route('**/*', (route) => (route.request().url().startsWith('file:') ? route.continue() : route.abort()))
    await page.goto(`${pathToFileURL(join(outdir, 'index.html')).href}?scenario=${encodeURIComponent(id)}&theme=${theme}&lang=${lang}&shot=1`)
    await page.waitForSelector('[data-preview-ready="true"]')
    await page.waitForSelector(shown[id] ?? '[data-part="device-outdated"]', { timeout: 10_000 }).catch(() => undefined)
    await page.waitForTimeout(300)
    const inView = shown[id] ? await page.evaluate(walkThenCheck, shown[id]) : []
    const measured = notes.includes(id) ? await page.evaluate(measureNotes) : []
    await page.close()
    return { id, width, lang, theme, errors, notes: measured, inView }
  }
  try {
    const jobs = []
    for (const id of new Set([...notes, ...Object.keys(shown)]))
      for (const width of widths) for (const lang of langs) for (const theme of themes) jobs.push(one(id, width, lang, theme))
    return await Promise.all(jobs)
  } finally {
    await browser.close()
  }
}
