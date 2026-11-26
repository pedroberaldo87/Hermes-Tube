// The update page names the real folder when Hermes wrote it on its own computer: the folder's marker (read from the
// extension's own package, no network) carries its path. Then the page does not send the person to Downloads and the
// picker opens where Chrome would by default. A folder downloaded as a .zip has no path in its marker: Downloads.
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { FOLDER_PATH_KEY, cleanFolderPath, readFolderPath } from '../src/lib/folder-path'
import { catalog, setLanguage, t } from '../src/lib/i18n'
import { FOLDER_MARKER_FILE } from '../src/lib/package-files'
import type { DirHandle, HandleStore } from '../src/lib/self-update'
import { PICKER_ID, UpdatePage, pickerOptions } from '../src/popup/update-page'
import { installChromeFake } from './setup-chrome'

const LOCAL = '/home-folder/ana/HermesTube Extension'

let root: HTMLElement | null = null

function memoryStore(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

function markerFetch(marker: unknown, seen: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    seen.push(String(input))
    if (marker === undefined) throw new TypeError('not found')
    return new Response(JSON.stringify(marker), { status: 200 })
  }) as typeof fetch
}

const MARKER = { created_by: PLUGIN_ID, kind: 'chrome-extension-folder', version: '0.2.0', files: [] }

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 3))
    })
  }
}

const q = (id: string) => root?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null

async function page(folderPath: string | null): Promise<unknown[]> {
  installChromeFake({ manifest_version: 3, name: 'HermesTube', version: '0.2.0' })
  const host = document.createElement('div')
  root = host
  document.body.appendChild(host)
  const opts: unknown[] = []
  ;(window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async (o: unknown) => {
    opts.push(o)
    throw new DOMException('closed', 'AbortError')
  }
  const handles: HandleStore = { get: async () => null, put: async () => undefined }
  await act(async () => {
    render(<UpdatePage deps={{ handles, fetchPackage: async () => ({ ok: false, error: { code: 'x' } }) }} folderPath={async () => folderPath} />, host)
  })
  await settle()
  return opts
}

beforeEach(() => setLanguage('en'))
afterEach(() => {
  if (root) render(null, root)
  root?.remove()
  root = null
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker
})

describe('where the folder is', () => {
  it('reads the path from the folder marker in its own package and keeps it', async () => {
    installChromeFake({ manifest_version: 3, name: 'HermesTube', version: '0.2.0' })
    const store = memoryStore()
    const seen: string[] = []
    expect(await readFolderPath(markerFetch({ ...MARKER, path: LOCAL }, seen), store)).toBe(LOCAL)
    expect(seen).toEqual([chrome.runtime.getURL(FOLDER_MARKER_FILE)])
    expect(store.data.get(FOLDER_PATH_KEY)).toBe(LOCAL)
    // an in-place update writes the marker of the download (no path): the path read before stays
    expect(await readFolderPath(markerFetch(MARKER), store)).toBe(LOCAL)
  })

  it('a downloaded folder (no path in its marker, or no marker) has none', async () => {
    installChromeFake({ manifest_version: 3, name: 'HermesTube', version: '0.2.0' })
    expect(await readFolderPath(markerFetch(MARKER), memoryStore())).toBeNull()
    expect(await readFolderPath(markerFetch(undefined), memoryStore())).toBeNull()
    expect(await readFolderPath(markerFetch({ ...MARKER, created_by: 'other', path: LOCAL }), memoryStore())).toBeNull()
  })

  it('only a plain path is shown', () => {
    expect(cleanFolderPath(LOCAL)).toBe(LOCAL)
    expect(cleanFolderPath('C:\\Users\\ana\\HermesTube Extension')).toBe('C:\\Users\\ana\\HermesTube Extension')
    for (const bad of [null, 42, '', '   ', 'a\nb', 'x'.repeat(2000), 'relative/HermesTube Extension']) {
      expect(cleanFolderPath(bad)).toBeNull()
    }
  })
})

describe('the update page', () => {
  it('a folder Hermes wrote: names its path, no Downloads, and the picker opens where Chrome would', async () => {
    const opts = await page(LOCAL)
    const text = q('update-page')?.textContent ?? ''
    expect(text).toContain(LOCAL)
    expect(text).not.toContain('Downloads')
    expect(q('update-go')?.textContent).toBe(t('popup', 'update_pick_here'))
    expect(pickerOptions(LOCAL)).toEqual({ mode: 'readwrite', id: PICKER_ID })
    await act(async () => q('update-go')!.click())
    await settle()
    expect(opts).toEqual([{ mode: 'readwrite', id: PICKER_ID }])
  })

  it('a downloaded folder: Downloads, as before', async () => {
    const opts = await page(null)
    expect(q('update-page')?.textContent).toContain('Downloads')
    expect(q('update-go')?.textContent).toBe(t('popup', 'update_pick'))
    await act(async () => q('update-go')!.click())
    await settle()
    expect(opts).toEqual([{ mode: 'readwrite', id: PICKER_ID, startIn: 'downloads' }])
  })

  it('the texts for a folder Hermes wrote name the path, never Downloads, and keep the Chrome labels', () => {
    for (const lang of ['en', 'pt-BR'] as const) {
      const c = catalog(lang, 'popup')
      expect(c.update_pick_hint_here).toContain('{path}')
      expect(c.update_pick_hint_here).not.toContain('Downloads')
      expect(c.update_pick_here).not.toContain('Downloads')
      expect(c.update_pick_hint_here).toContain(lang === 'en' ? 'Select' : 'Selecionar')
      expect(c.update_pick_hint_here).toContain(lang === 'en' ? 'Save changes' : 'Salvar alterações')
    }
  })

  it('Chrome asks on every update, and the intro says so', () => {
    expect(catalog('en', 'popup').update_intro).not.toMatch(/\bonce\b/)
    expect(catalog('en', 'popup').update_intro).toMatch(/every update/)
    expect(catalog('pt-BR', 'popup').update_intro).not.toMatch(/uma vez/)
    expect(catalog('pt-BR', 'popup').update_intro).toMatch(/a cada atualização/)
  })
})
