// Backup in Manage: "Export backup" reads GET /export (longer wait) and downloads it from the page (Blob +
// <a download>); "Import backup…" picks a file with <input type="file">, checks the size before reading, reads the JSON,
// asks first (it merges, deletes nothing, never queues an unsubscription) and sends POST /import {data} with a longer
// wait, then shows what came in. A file too big, not JSON or not a backup stops before anything is sent.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataReport } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import enManage from '../locales/en/manage.json'
import ptManage from '../locales/pt-BR/manage.json'
import { ManageView } from '../pages/manage'
import { BACKUP_SCHEMA_VERSION, BACKUP_TIMEOUT_MS, MAX_IMPORT_BYTES, backupFileName, readBackup } from '../pages/manage/backup'
import { $, $$, type FakeRest, buttonBy, deferred, installFakeRest, leafKeys, textOf } from './fake-rest'
import { click, flush, render } from './render'
import { readRepoFile } from './repo.mjs'
import { createMockCtx, sdkMock } from './sdk-mock'

vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>()
  const { createElement } = await import('react')
  type AnyProps = Record<string, unknown>
  const DropdownMenuItem = ({ children, onSelect, ...rest }: AnyProps) =>
    createElement('div', { role: 'menuitem', tabIndex: 0, onClick: onSelect, ...rest }, children as never)
  return { ...mod, DropdownMenuItem }
})

const M = (key: string, vars?: Record<string, string | number>) => textOf(enManage, key, vars)

const BACKUP = {
  schema_version: 3,
  channels: [{ id: 'UCaaaaaaaaaaaaaaaaaaaaaa' }, { id: 'UCbbbbbbbbbbbbbbbbbbbbbb' }],
  folders: [{ id: 'f1' }],
  tags: [],
  tabs: [{ id: 't1' }, { id: 't2' }, { id: 't3' }]
}

const REPORT: DataReport = { channels: 2, folders: 1, tags: 0, tabs: 3, videos: 40, skipped: 1, warnings: ['1 tab already existed'] }

let rest: FakeRest
let anchors: Array<{ href: string; download: string }>
let revoked: string[]

beforeEach(() => {
  rest = installFakeRest({
    'GET /channels': () => ({ items: [], total: 0 }),
    'GET /folders': () => ({ items: [] }),
    'GET /tags': () => ({ items: [] }),
    'GET /changes': () => ({ items: [] }),
    'GET /devices': () => ({ items: [] }),
    'GET /demo': () => ({ loaded: false }),
    'GET /export': () => BACKUP,
    'POST /import': () => REPORT
  })
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  anchors = []
  revoked = []
  let n = 0
  ;(URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => `blob:mock/${++n}`
  ;(URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = (u: string) => {
    revoked.push(u)
  }
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    anchors.push({ href: this.href, download: this.download })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const menuItem = (root: ParentNode, label: string) => $$(root, '[role="menuitem"]').find((m) => (m.textContent ?? '').trim() === label) ?? null

function fileOf(text: string, name = 'backup.json', size?: number): File {
  const file = new File([text], name, { type: 'application/json' })
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
  return file
}

function choose(root: ParentNode, file: File) {
  const input = $<HTMLInputElement>(root, 'input[type="file"][data-part="backup-file"]') as HTMLInputElement | null
  if (!input) throw new Error('no file input')
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function mountManage() {
  const view = render(<ManageView />)
  await flush(12)
  return view
}

describe('pure helpers', () => {
  it('file name carries the day', () => {
    expect(backupFileName(new Date(2026, 10, 12, 9))).toBe('hermestube-backup-2026-11-12.json')
  })

  it('readBackup: size checked before reading; JSON object with an integer schema_version; counts', async () => {
    const big = fileOf('{}', 'big.json', MAX_IMPORT_BYTES + 1)
    const text = vi.spyOn(big, 'text')
    expect(await readBackup(big)).toEqual({ ok: false, error: 'too_big' })
    expect(text).not.toHaveBeenCalled()
    expect(await readBackup(fileOf('not json'))).toEqual({ ok: false, error: 'unreadable' })
    expect(await readBackup(fileOf('[1,2]'))).toEqual({ ok: false, error: 'not_backup' })
    expect(await readBackup(fileOf('{"channels": []}'))).toEqual({ ok: false, error: 'not_backup' })
    const ok = await readBackup(fileOf(JSON.stringify(BACKUP), 'mine.json'))
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.backup.name).toBe('mine.json')
      expect(ok.backup.counts).toEqual({ channels: 2, folders: 1, tags: 0, tabs: 3 })
      expect(ok.backup.data).toEqual(BACKUP)
    }
  })
})

describe('export', () => {
  it('reads GET /export with a longer wait and downloads the file from the page', async () => {
    const view = await mountManage()
    click(menuItem(view.container, M('more.export')))
    await flush(12)
    const call = rest.callsTo('GET', '/export')[0]
    expect(call).toBeDefined()
    expect(Number(call.opts?.timeoutMs)).toBe(BACKUP_TIMEOUT_MS)
    expect(BACKUP_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000)
    expect(anchors).toHaveLength(1)
    expect(anchors[0].href).toMatch(/^blob:/)
    expect(anchors[0].download).toMatch(/^hermestube-backup-\d{4}-\d{2}-\d{2}\.json$/)
    expect(sdkMock.notifications.at(-1)?.kind).toBe('success')
    // the page cannot know whether the file was saved (the save dialog can be cancelled): it says where the person is
    // (the Desktop's save dialog), never that the export is done
    expect(sdkMock.notifications.at(-1)?.message).toBe(M('backup.exported', { file: anchors[0].download }))
    expect(M('backup.exported', { file: 'x.json' })).toBe('Choose where to save x.json')
    expect(textOf(ptManage, 'backup.exported', { file: 'x.json' })).toBe('Escolha onde salvar x.json')
    for (const s of [M('backup.exported', { file: 'x' }), textOf(ptManage, 'backup.exported', { file: 'x' })]) expect(s).not.toMatch(/saved|salvo/i)
  })

  it('while the export runs, a progress note says so', async () => {
    const wait = deferred<unknown>()
    rest.routes['GET /export'] = () => wait.promise
    const view = await mountManage()
    click(menuItem(view.container, M('more.export')))
    await flush(6)
    expect(sdkMock.notifications.at(-1)?.message).toBe(M('backup.exporting'))
    expect(sdkMock.notifications.at(-1)?.kind).not.toBe('error')
    expect(anchors).toHaveLength(0)
    wait.resolve(BACKUP)
    await flush(12)
    expect(anchors).toHaveLength(1)
    expect(sdkMock.notifications.at(-1)?.kind).toBe('success')
  })

  it('a failed export says why and downloads nothing', async () => {
    rest.routes['GET /export'] = () => {
      throw { code: 'internal', message: 'disk' }
    }
    const view = await mountManage()
    click(menuItem(view.container, M('more.export')))
    await flush(12)
    expect(anchors).toHaveLength(0)
    expect(sdkMock.notifications.at(-1)?.kind).toBe('error')
  })
})

describe('import', () => {
  it('asks first (what happens), then sends {data} with a longer wait and shows what came in', async () => {
    const view = await mountManage()
    expect(menuItem(view.container, M('more.import'))).not.toBeNull()
    choose(view.container, fileOf(JSON.stringify(BACKUP), 'mine.json'))
    await flush(12)
    const dialog = $(document.body, '[data-part="backup-import"]')
    expect(dialog).not.toBeNull()
    const text = dialog?.textContent ?? ''
    expect(text).toContain('mine.json')
    expect(text).toContain(M('backup.effect_merge'))
    expect(text).toContain(M('backup.effect_keep'))
    expect(text).toContain(M('backup.effect_queue'))
    expect(rest.callsTo('POST', '/import')).toHaveLength(0)

    click(buttonBy(document.body, M('backup.confirm')))
    await flush(12)
    const post = rest.callsTo('POST', '/import')
    expect(post).toHaveLength(1)
    expect(post[0].body).toEqual({ data: BACKUP })
    expect(Number(post[0].opts?.timeoutMs)).toBe(BACKUP_TIMEOUT_MS)
    const done = $(document.body, '[data-part="backup-import"]')?.textContent ?? ''
    expect(done).toContain(M('backup.done_title'))
    expect(done).toContain(M('backup.report.channels'))
    expect(done).toContain('40')
    expect(done).toContain('1 tab already existed')
    click(buttonBy(document.body, M('backup.close')))
    expect($(document.body, '[data-part="backup-import"]')).toBeNull()
  })

  it('"Not now" sends nothing', async () => {
    const view = await mountManage()
    choose(view.container, fileOf(JSON.stringify(BACKUP)))
    await flush(12)
    click(buttonBy(document.body, M('backup.cancel')))
    await flush()
    expect($(document.body, '[data-part="backup-import"]')).toBeNull()
    expect(rest.callsTo('POST', '/import')).toHaveLength(0)
  })

  it('a file that is not a backup stops with a message and nothing is sent', async () => {
    const view = await mountManage()
    choose(view.container, fileOf('{"hello": 1}'))
    await flush(12)
    expect(sdkMock.notifications.at(-1)?.message).toBe(M('backup.error_not_backup'))
    expect($(document.body, '[data-part="backup-import"]')).toBeNull()
    expect(rest.callsTo('POST', '/import')).toHaveLength(0)
  })

  it('a backup from a newer HermesTube is refused before the confirmation, and nothing is sent', async () => {
    const view = await mountManage()
    choose(view.container, fileOf(JSON.stringify({ ...BACKUP, schema_version: BACKUP_SCHEMA_VERSION + 1 }), 'future.json'))
    await flush(12)
    expect(sdkMock.notifications.at(-1)?.kind).toBe('error')
    expect(sdkMock.notifications.at(-1)?.message).toBe(M('backup.error_newer'))
    expect($(document.body, '[data-part="backup-import"]')).toBeNull()
    expect(rest.callsTo('POST', '/import')).toHaveLength(0)
  })

  it('a JSON file that only looks like a backup (another app, or no library in it) is refused before the confirmation', async () => {
    expect(await readBackup(fileOf(JSON.stringify({ schema_version: 1, app: 'someone-else', channels: [] })))).toEqual({ ok: false, error: 'not_backup' })
    expect(await readBackup(fileOf(JSON.stringify({ schema_version: 2, theme: 'dark' })))).toEqual({ ok: false, error: 'not_backup' })
    expect(await readBackup(fileOf(JSON.stringify({ schema_version: 0, channels: [] })))).toEqual({ ok: false, error: 'not_backup' })
    expect(await readBackup(fileOf(JSON.stringify({ schema_version: BACKUP_SCHEMA_VERSION + 1, channels: [] })))).toEqual({ ok: false, error: 'newer' })
    // what the plugin writes, and the older nested layout, are accepted
    expect((await readBackup(fileOf(JSON.stringify({ ...BACKUP, app: PLUGIN_ID })))).ok).toBe(true)
    expect((await readBackup(fileOf(JSON.stringify({ schema_version: 1, tables: { channels: [] } })))).ok).toBe(true)
    const view = await mountManage()
    choose(view.container, fileOf(JSON.stringify({ schema_version: 2, theme: 'dark' })))
    await flush(12)
    expect(sdkMock.notifications.at(-1)?.message).toBe(M('backup.error_not_backup'))
    expect($(document.body, '[data-part="backup-import"]')).toBeNull()
  })

  it('the client knows the same newest backup version as the plugin', () => {
    const py = readRepoFile('plugin/core/types.py')
    expect(Number(py.match(/^SCHEMA_VERSION\s*=\s*(\d+)/m)?.[1])).toBe(BACKUP_SCHEMA_VERSION)
  })

  it('an import refused as invalid shows the backend reason too', async () => {
    rest.routes['POST /import'] = () => {
      throw { code: 'invalid', message: 'import: export of version 9, newer than this one (3)', details: { field: 'schema_version' } }
    }
    const view = await mountManage()
    choose(view.container, fileOf(JSON.stringify(BACKUP)))
    await flush(12)
    click(buttonBy(document.body, M('backup.confirm')))
    await flush(12)
    const alert = $(document.body, '[data-part="backup-import"] [role="alert"]')?.textContent ?? ''
    expect(alert).toContain('import: export of version 9, newer than this one (3)')
  })

  it('the confirmation says what the import does: adds what is missing, keeps what is here, brings the video state', () => {
    for (const [bundle, words] of [
      [enManage, [/adds what is missing/i, /stay as they are/i, /video/i]],
      [ptManage, [/acrescenta o que falta/i, /fica como está|ficam como estão/i, /vídeo/i]]
    ] as const) {
      const effects = ['backup.effect_merge', 'backup.effect_existing', 'backup.effect_videos', 'backup.effect_keep', 'backup.effect_queue'].map((k) => textOf(bundle, k)).join(' ')
      for (const w of words) expect(effects).toMatch(w)
      // no promise that what is here gets updated
      expect(effects).not.toMatch(/updates what|atualiza o que/i)
      expect(effects).not.toMatch(/[\u2014\u2013]/)
    }
  })

  it('the confirmation lists those effects', async () => {
    const view = await mountManage()
    choose(view.container, fileOf(JSON.stringify(BACKUP)))
    await flush(12)
    const text = $(document.body, '[data-part="backup-import"]')?.textContent ?? ''
    for (const k of ['backup.effect_merge', 'backup.effect_existing', 'backup.effect_videos', 'backup.effect_keep', 'backup.effect_queue']) expect(text).toContain(M(k))
  })

  it('a refused import keeps the dialog with the reason', async () => {
    rest.routes['POST /import'] = () => {
      throw { code: 'invalid', message: 'schema_version 9 is newer' }
    }
    const view = await mountManage()
    choose(view.container, fileOf(JSON.stringify(BACKUP)))
    await flush(12)
    click(buttonBy(document.body, M('backup.confirm')))
    await flush(12)
    const dialog = $(document.body, '[data-part="backup-import"]')
    expect(dialog?.querySelector('[role="alert"]')).not.toBeNull()
  })

  it('the texts exist in both languages with the same keys', () => {
    const en = leafKeys({ more: (enManage as Record<string, unknown>).more, backup: (enManage as Record<string, unknown>).backup })
    const pt = leafKeys({ more: (ptManage as Record<string, unknown>).more, backup: (ptManage as Record<string, unknown>).backup })
    expect(pt.sort()).toEqual(en.sort())
    expect(en.length).toBeGreaterThan(10)
  })
})
