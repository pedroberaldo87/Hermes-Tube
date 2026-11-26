// lib/self-update: the extension rewriting its own folder after the person asked. An in-memory folder stands in for
// the File System Access handle; it records every write and removal in order.
import { describe, expect, it } from 'vitest'
import type { ExtPackageFiles } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { FOLDER_MARKER_FILE } from '../src/lib/package-files'
import {
  type DirHandle,
  type FileHandleLike,
  type HandleStore,
  type UpdateDeps,
  UpdateError,
  checkFolder,
  checkPackage,
  isNewer,
  pathParts,
  performUpdate,
  writeOrder,
  writeUpdate
} from '../src/lib/self-update'
import { chromeFake } from './setup-chrome'

const NAME = 'HermesTube'
const RUNNING = { name: NAME, version: '0.2.0' }

type Ops = string[]

class MemFile implements FileHandleLike {
  readonly kind = 'file' as const
  constructor(
    readonly path: string,
    readonly files: Map<string, Uint8Array>,
    readonly ops: Ops,
    readonly failOn: Set<string>
  ) {}
  async getFile() {
    const bytes = this.files.get(this.path) ?? new Uint8Array()
    return { text: async () => new TextDecoder().decode(bytes) }
  }
  async createWritable() {
    let buf: Uint8Array | null = null
    return {
      write: async (data: BufferSource | Blob | string) => {
        if (this.failOn.has(this.path)) throw new Error(`disk full: ${this.path}`)
        buf = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data as ArrayBuffer)
      },
      close: async () => {
        if (!buf) return
        this.files.set(this.path, buf)
        this.ops.push(`write ${this.path}`)
      },
      abort: async () => undefined
    }
  }
}

class MemDir implements DirHandle {
  readonly kind = 'directory' as const
  permission: PermissionState = 'granted'
  asked = 0
  answer: PermissionState = 'granted'
  constructor(
    readonly name: string,
    readonly prefix: string,
    readonly files: Map<string, Uint8Array>,
    readonly dirs: Set<string>,
    readonly ops: Ops,
    readonly failOn: Set<string> = new Set()
  ) {}
  private full(name: string) {
    return this.prefix ? `${this.prefix}/${name}` : name
  }
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    const p = this.full(name)
    if (this.dirs.has(p)) throw new DOMException('a folder', 'TypeMismatchError')
    if (!this.files.has(p) && !opts?.create) throw new DOMException('missing', 'NotFoundError')
    return new MemFile(p, this.files, this.ops, this.failOn)
  }
  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle> {
    const p = this.full(name)
    if (this.files.has(p)) throw new DOMException('a file', 'TypeMismatchError')
    if (!this.dirs.has(p)) {
      if (!opts?.create) throw new DOMException('missing', 'NotFoundError')
      this.dirs.add(p)
    }
    const d = new MemDir(name, p, this.files, this.dirs, this.ops, this.failOn)
    return d
  }
  async removeEntry(name: string) {
    const p = this.full(name)
    if (!this.files.delete(p)) throw new DOMException('missing', 'NotFoundError')
    this.ops.push(`remove ${p}`)
  }
  async queryPermission() {
    return this.permission
  }
  async requestPermission() {
    this.asked++
    this.permission = this.answer
    return this.answer
  }
}

const enc = (s: string) => new TextEncoder().encode(s)
const manifest = (version: string, name = NAME) => JSON.stringify({ manifest_version: 3, name, version })
const marker = (files: string[]) => JSON.stringify({ created_by: PLUGIN_ID, kind: 'chrome-extension-folder', version: 1, files })

/** The folder Hermes made for 0.2.0. */
function folder(over: { manifest?: string; marker?: string | null; extra?: Record<string, string> } = {}) {
  const ops: Ops = []
  const files = new Map<string, Uint8Array>()
  const dirs = new Set<string>(['assets', 'icons'])
  const build: Record<string, string> = {
    'manifest.json': over.manifest ?? manifest('0.2.0'),
    'background.js': '// bg 0.2.0',
    'assets/popup-OLD.js': '// old chunk',
    'icons/icon-16.png': 'png',
    ...(over.extra ?? {})
  }
  for (const [p, d] of Object.entries(build)) files.set(p, enc(d))
  if (over.marker !== null) files.set(FOLDER_MARKER_FILE, enc(over.marker ?? marker(['assets/popup-OLD.js', 'background.js', 'icons/icon-16.png', 'manifest.json'])))
  // not part of any list: the invitation, a file the person put there
  files.set(`${PLUGIN_ID}-invite.json`, enc('{}'))
  files.set('notes.txt', enc('mine'))
  const dir = new MemDir('HermesTube Extension', '', files, dirs, ops)
  return { dir, files, ops, dirs }
}

async function sha(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource)
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

/** What `GET /ext/package` answers for 0.2.1 (the manifest last, as the server sends it). */
async function pkg(over: { version?: string; files?: Record<string, string>; tamper?: string; name?: string } = {}): Promise<ExtPackageFiles> {
  const version = over.version ?? '0.2.1'
  const content: Record<string, string> = over.files ?? {
    'assets/popup-NEW.js': '// new chunk',
    'background.js': `// bg ${version}`,
    'icons/icon-16.png': 'png',
    [FOLDER_MARKER_FILE]: marker(['assets/popup-NEW.js', 'background.js', 'icons/icon-16.png', 'manifest.json']),
    'manifest.json': manifest(version, over.name ?? NAME)
  }
  const files = []
  for (const [path, text] of Object.entries(content)) {
    const bytes = enc(text)
    files.push({ path, size: bytes.length, sha256: await sha(path === over.tamper ? enc(`${text}!`) : bytes), data: b64(bytes) })
  }
  return { name: over.name ?? NAME, version, marker: FOLDER_MARKER_FILE, files }
}

function memStore(dir: DirHandle | null): HandleStore & { puts: number } {
  let kept = dir
  return {
    puts: 0,
    async get() {
      return kept
    },
    async put(h) {
      kept = h
      this.puts++
    }
  }
}

function deps(over: Partial<UpdateDeps> & { pkgData?: ExtPackageFiles } = {}): UpdateDeps & { reloads: number; picks: number } {
  const out = {
    reloads: 0,
    picks: 0,
    running: RUNNING,
    handles: memStore(null),
    pick: async () => {
      throw new DOMException('closed', 'AbortError')
    },
    fetchPackage: async () => ({ ok: true as const, data: over.pkgData! }),
    reload: () => {
      out.reloads++
    },
    ...over
  }
  return out
}

describe('paths Hermes may name', () => {
  it('only plain relative paths', () => {
    expect(pathParts('assets/popup.js')).toEqual(['assets', 'popup.js'])
    for (const bad of ['', '/etc/passwd', '../x', 'a/../../b', 'a\\b', 'C:x', 'a//b', './a', 'a/', 'con.txt', 'nul', 'x ', 'x.', 'a\u0001', 'a?b', 'x'.repeat(201)]) {
      expect(pathParts(bad), bad).toBeNull()
    }
    expect(pathParts(42)).toBeNull()
  })

  it('versions', () => {
    expect(isNewer('0.2.1', '0.2.0')).toBe(true)
    expect(isNewer('0.10.0', '0.9.9')).toBe(true)
    expect(isNewer('0.2.0', '0.2.0')).toBe(false)
    expect(isNewer('0.1.9', '0.2.0')).toBe(false)
    expect(isNewer(null, '0.2.0')).toBe(false)
  })
})

describe('the folder must be this extension', () => {
  it('the folder Hermes made, with the running name and version: its marker list', async () => {
    const { dir } = folder()
    expect((await checkFolder(dir, RUNNING)).sort()).toEqual(['assets/popup-OLD.js', 'background.js', 'icons/icon-16.png', 'manifest.json'])
  })

  it.each([
    ['another extension', { manifest: manifest('0.2.0', 'Other') }],
    ['another version (a second copy of the folder)', { manifest: manifest('0.1.0') }],
    ['no marker (a folder Hermes did not make)', { marker: null }],
    ['a marker from someone else', { marker: JSON.stringify({ created_by: 'other', kind: 'chrome-extension-folder', files: [] }) }],
    ['an unreadable manifest', { manifest: '{nope' }]
  ])('%s → refused, nothing written', async (_name, over) => {
    const f = folder(over)
    const before = new Map(f.files)
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg() })
    await expect(performUpdate(d, { fromClick: true })).rejects.toMatchObject({ problem: 'wrong_folder' })
    expect(f.ops).toEqual([])
    expect(f.files).toEqual(before)
    expect(d.reloads).toBe(0)
  })
})

describe('everything is checked before the disk', () => {
  it('one file with a wrong hash → nothing written, no reload', async () => {
    const f = folder()
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg({ tamper: 'background.js' }) })
    await expect(performUpdate(d, { fromClick: true })).rejects.toMatchObject({ problem: 'hash_mismatch' })
    expect(f.ops).toEqual([])
    expect(d.reloads).toBe(0)
  })

  it.each([
    ['a path outside the folder', { files: { '../evil.js': 'x', [FOLDER_MARKER_FILE]: marker([]), 'manifest.json': manifest('0.2.1') } }],
    ['an absolute path', { files: { '/tmp/evil.js': 'x', [FOLDER_MARKER_FILE]: marker([]), 'manifest.json': manifest('0.2.1') } }],
    ['no manifest', { files: { 'a.js': 'x', [FOLDER_MARKER_FILE]: marker([]) } }],
    ['no marker', { files: { 'a.js': 'x', 'manifest.json': manifest('0.2.1') } }],
    ['a manifest of another extension', { files: { [FOLDER_MARKER_FILE]: marker([]), 'manifest.json': manifest('0.2.1', 'Other') } }],
    ['a manifest that does not say the version', { files: { [FOLDER_MARKER_FILE]: marker([]), 'manifest.json': manifest('0.2.5') } }]
  ])('%s → refused, nothing written', async (_n, over) => {
    const f = folder()
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg(over) })
    await expect(performUpdate(d, { fromClick: true })).rejects.toMatchObject({ problem: 'bad_package' })
    expect(f.ops).toEqual([])
  })

  it('a duplicate path (any case) is refused', async () => {
    const p = await pkg()
    p.files.splice(0, 0, { ...p.files[1], path: 'BACKGROUND.js' })
    await expect(checkPackage(p, RUNNING)).rejects.toMatchObject({ problem: 'bad_package' })
  })

  it('not newer → nothing to do', async () => {
    await expect(checkPackage(await pkg({ version: '0.2.0' }), RUNNING)).rejects.toMatchObject({ problem: 'not_newer' })
  })

  it('Hermes did not send the files → download_failed, nothing written', async () => {
    const f = folder()
    const d = deps({ handles: memStore(f.dir), fetchPackage: async () => ({ ok: false, error: { code: 'ext_endpoint_down' } }) })
    await expect(performUpdate(d, { fromClick: true })).rejects.toMatchObject({ problem: 'download_failed' })
    expect(f.ops).toEqual([])
  })
})

describe('writing', () => {
  it('every file, then the old orphans (only from the old list), then the marker, the manifest last; then reload', async () => {
    const f = folder()
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg() })
    const res = await performUpdate(d, { fromClick: true })
    expect(res).toEqual({ version: '0.2.1', removed: ['assets/popup-OLD.js'] })
    expect(f.ops.at(-1)).toBe('write manifest.json')
    expect(f.ops.at(-2)).toBe(`write ${FOLDER_MARKER_FILE}`)
    expect(f.ops.indexOf('remove assets/popup-OLD.js')).toBeLessThan(f.ops.indexOf(`write ${FOLDER_MARKER_FILE}`))
    expect(f.ops.filter((o) => o.startsWith('remove'))).toEqual(['remove assets/popup-OLD.js'])
    // what no list names stays: the person's file and the invitation
    expect(new TextDecoder().decode(f.files.get('notes.txt'))).toBe('mine')
    expect(f.files.has(`${PLUGIN_ID}-invite.json`)).toBe(true)
    expect(JSON.parse(new TextDecoder().decode(f.files.get('manifest.json')))).toMatchObject({ version: '0.2.1' })
    expect(d.reloads).toBe(1)
  })

  it('an old list naming files outside the folder, folders or links removes nothing of them', async () => {
    const f = folder({ marker: marker(['../outside.js', '/etc/hosts', 'assets', 'notes.txt/..', 'manifest.json', 'background.js']) })
    f.files.set('assets/keep.js', enc('k'))
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg() })
    await performUpdate(d, { fromClick: true })
    expect(f.ops.filter((o) => o.startsWith('remove'))).toEqual([])
    expect(f.dirs.has('assets')).toBe(true)
  })

  it('writeOrder puts the marker and the manifest at the end', () => {
    const files = ['manifest.json', FOLDER_MARKER_FILE, 'a.js', 'b/c.js'].map((path) => ({ path, bytes: new Uint8Array() }))
    expect(writeOrder(files).map((f) => f.path)).toEqual(['a.js', 'b/c.js', FOLDER_MARKER_FILE, 'manifest.json'])
  })

  it('a write failing midway: write_failed, the manifest never written (the old version still loads)', async () => {
    const f = folder()
    f.dir.failOn.add('icons/icon-16.png')
    const checked = await checkPackage(await pkg(), RUNNING)
    await expect(writeUpdate(f.dir, checked.files, ['background.js'])).rejects.toMatchObject({ problem: 'write_failed' })
    expect(f.ops).not.toContain('write manifest.json')
    expect(JSON.parse(new TextDecoder().decode(f.files.get('manifest.json')))).toMatchObject({ version: '0.2.0' })
  })

  it('the pairing stays: chrome.storage is not touched, and the same extension id reloads', async () => {
    const fake = chromeFake()
    await chrome.storage.local.set({ connection: { token: 'tok_keep', device_id: 'dev_1', port: 47615 }, bar_ui: { open: true } })
    const before = JSON.stringify([...fake.storage.entries()])
    const f = folder()
    let reloadedId: string | null = null
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg(), reload: () => (reloadedId = chrome.runtime.id) })
    await performUpdate(d, { fromClick: true })
    expect(JSON.stringify([...fake.storage.entries()])).toBe(before)
    expect(reloadedId).toBe(chrome.runtime.id)
  })
})

describe('the folder and the permission', () => {
  it('without a click and without a kept folder: nothing asked, nothing picked', async () => {
    let picks = 0
    const d = deps({ pick: async () => (picks++, folder().dir), pkgData: await pkg() })
    expect(await performUpdate(d, { fromClick: false })).toBeNull()
    expect(picks).toBe(0)
  })

  it('a kept folder without permission and no click: waits for the button (no prompt)', async () => {
    const f = folder()
    f.dir.permission = 'prompt'
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg() })
    expect(await performUpdate(d, { fromClick: false })).toBeNull()
    expect(f.dir.asked).toBe(0)
    expect(f.ops).toEqual([])
  })

  it('the click asks Chrome once ("Save changes?"); refused → nothing written', async () => {
    const f = folder()
    f.dir.permission = 'prompt'
    f.dir.answer = 'denied'
    const d = deps({ handles: memStore(f.dir), pkgData: await pkg() })
    await expect(performUpdate(d, { fromClick: true })).rejects.toBeInstanceOf(UpdateError)
    expect(f.dir.asked).toBe(1)
    expect(f.ops).toEqual([])
  })

  it('first time: the picker, then the folder is kept for the next update', async () => {
    const f = folder()
    const store = memStore(null)
    const d = deps({ handles: store, pick: async () => f.dir, pkgData: await pkg() })
    await performUpdate(d, { fromClick: true })
    expect(await store.get()).toBe(f.dir)
  })

  it('the picker closed: nothing happens', async () => {
    const d = deps({ pkgData: await pkg() })
    expect(await performUpdate(d, { fromClick: true })).toBeNull()
  })
})
