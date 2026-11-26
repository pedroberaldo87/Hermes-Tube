// The extension updates its own folder (contract/ext-protocol.md §3 "Updating in place"), only after the person asked.
//
// 1. `checkFolder`: the folder the person picked, dropped onto the update page, or the one kept from last time is this
//    extension's (a dropped one is checked before Chrome is asked anything): its
//    `manifest.json` has the running `name` and `version`, and the folder's marker (`<id>-folder.json`, made by Hermes)
//    is there. Nothing is written into another folder.
// 2. `checkPackage`: everything Hermes sent (`GET /ext/package`) is checked before anything is written — plain relative
//    paths only, no duplicates, the new manifest has the running `name` and a newer `version`, it asks for nothing the running one
//    does not have (`permissionGrowth`: permissions, host and optional host permissions, each content script's reach
//    and world, web-accessible resources, external connections, and any change of CSP, sandbox or key; plan B21,
//    V03-F5; an unpacked reload gets no Chrome prompt, so this check is the only stop), and every file matches its
//    `sha256`.
// 3. `writeUpdate`: every file except the manifest and the marker; then the files the old marker lists that the new
//    build no longer ships (regular files only, only from that list); then the marker; then `manifest.json`, last.
// The caller then reloads the extension (`chrome.runtime.reload()`). Nothing here reads or writes `chrome.storage`:
// the pairing stays where it is.
//
// The File System Access API reaches only inside the folder the person granted; the handle is typed narrowly
// (`DirHandle`) so tests can pass an in-memory folder.
import type { ExtPackageFiles } from '../../../shared/api-types'
import { PLUGIN_ID } from '../../../shared/ids'
import { type PermissionSets, permissionGrowth, permissionSetsOf } from './permission-growth'
import { FOLDER_MARKER_FILE } from './package-files'

export interface FileHandleLike {
  kind: 'file'
  getFile(): Promise<{ text(): Promise<string> }>
  createWritable(): Promise<{ write(data: BufferSource | Blob | string): Promise<void>; close(): Promise<void>; abort?(): Promise<void> }>
}

export interface DirHandle {
  kind: 'directory'
  name: string
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike>
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle>
  removeEntry(name: string): Promise<void>
  queryPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
}

export type UpdateProblem =
  | 'wrong_folder'
  | 'not_newer'
  | 'bad_package'
  | 'hash_mismatch'
  | 'download_failed'
  | 'permission_denied'
  | 'write_failed'
  /** the new manifest asks for more than the running one (plan B21) */
  | 'permissions_grow'

export class UpdateError extends Error {
  constructor(
    readonly problem: UpdateProblem,
    message: string = problem,
    readonly detail?: string
  ) {
    super(message)
  }
}

export const MARKER_KIND = 'chrome-extension-folder'
export const MANIFEST = 'manifest.json'
export const MAX_PATH = 200
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i

/** The parts of a plain relative path (`assets/popup.js` → `['assets', 'popup.js']`), or `null`. */
export function pathParts(path: unknown): string[] | null {
  if (typeof path !== 'string' || !path || path.length > MAX_PATH) return null
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return null
  const parts = path.split('/')
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return null
    if ([...part].some((c) => c.charCodeAt(0) < 32 || c === '\u007f' || '<>"|?*'.includes(c))) return null
    if (part.endsWith('.') || part.endsWith(' ') || WINDOWS_DEVICE.test(part)) return null
  }
  return parts
}

export function versionKey(version: string): number[] {
  const parts = String(version ?? '')
    .split('.')
    .map((p) => (/^\d+$/.test(p) ? Number(p) : 0))
  return [...parts, 0, 0, 0, 0].slice(0, 4)
}

/** `a` newer than `b`. */
export function isNewer(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  const x = versionKey(a)
  const y = versionKey(b)
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

async function readText(dir: DirHandle, path: string): Promise<string | null> {
  const parts = pathParts(path)
  if (!parts) return null
  try {
    let cur = dir
    for (const p of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(p)
    const fh = await cur.getFileHandle(parts[parts.length - 1])
    return await (await fh.getFile()).text()
  } catch {
    return null
  }
}

/** The running extension: its name, version and permission sets (a missing set counts as empty: nothing may grow). */
export interface Running extends PermissionSets {
  name: string
  version: string
  /** the running manifest's `host_permissions` */
  hostPermissions?: readonly string[]
}

/** `Running` from `chrome.runtime.getManifest()`. */
export function runningFromManifest(manifest: chrome.runtime.Manifest): Running {
  return { name: manifest.name, version: manifest.version, ...permissionSetsOf(manifest as unknown as Record<string, unknown>) }
}

/** The files the folder's marker lists (only plain relative paths), when the folder is this extension's. */
export async function checkFolder(dir: DirHandle, running: Running): Promise<string[]> {
  let manifest: { name?: unknown; version?: unknown } | null = null
  let marker: { created_by?: unknown; kind?: unknown; files?: unknown } | null = null
  try {
    manifest = JSON.parse((await readText(dir, MANIFEST)) ?? 'null')
    marker = JSON.parse((await readText(dir, FOLDER_MARKER_FILE)) ?? 'null')
  } catch {
    throw new UpdateError('wrong_folder', 'unreadable manifest or marker')
  }
  if (!manifest || manifest.name !== running.name || manifest.version !== running.version) {
    throw new UpdateError('wrong_folder', 'the folder holds another extension or another version')
  }
  if (!marker || marker.created_by !== PLUGIN_ID || marker.kind !== MARKER_KIND) {
    throw new UpdateError('wrong_folder', 'the folder has no marker made by Hermes')
  }
  const files = Array.isArray(marker.files) ? marker.files : []
  return files.filter((f): f is string => pathParts(f) !== null)
}

export interface CheckedFile {
  path: string
  bytes: Uint8Array
}

function fromBase64(data: string): Uint8Array {
  const bin = atob(data)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Every file of the package, checked (paths, duplicates, manifest, marker, hashes). Throws `UpdateError`. */
export async function checkPackage(pkg: ExtPackageFiles | null | undefined, running: Running): Promise<{ version: string; files: CheckedFile[] }> {
  if (!pkg || !Array.isArray(pkg.files) || typeof pkg.version !== 'string') throw new UpdateError('bad_package', 'no file list')
  if (pkg.name !== running.name) throw new UpdateError('bad_package', 'another extension')
  if (pkg.marker !== FOLDER_MARKER_FILE) throw new UpdateError('bad_package', 'unexpected marker')
  if (!isNewer(pkg.version, running.version)) throw new UpdateError('not_newer', 'not a newer version')
  const seen = new Set<string>()
  const files: CheckedFile[] = []
  for (const f of pkg.files) {
    if (!f || pathParts(f.path) === null || seen.has(f.path.toLowerCase())) throw new UpdateError('bad_package', 'a path that is not plain', String(f?.path))
    seen.add(f.path.toLowerCase())
    if (typeof f.data !== 'string' || typeof f.sha256 !== 'string') throw new UpdateError('bad_package', 'a file without data')
    let bytes: Uint8Array
    try {
      bytes = fromBase64(f.data)
    } catch {
      throw new UpdateError('bad_package', 'undecodable data', f.path)
    }
    if (bytes.length !== f.size || (await sha256Hex(bytes)) !== f.sha256.toLowerCase()) {
      throw new UpdateError('hash_mismatch', 'a file does not match its hash', f.path)
    }
    files.push({ path: f.path, bytes })
  }
  const manifest = files.find((f) => f.path === MANIFEST)
  if (!manifest || !files.some((f) => f.path === FOLDER_MARKER_FILE)) throw new UpdateError('bad_package', 'no manifest or marker')
  let parsed: { name?: unknown; version?: unknown; host_permissions?: unknown; [key: string]: unknown } | null = null
  try {
    parsed = JSON.parse(new TextDecoder().decode(manifest.bytes))
  } catch {
    throw new UpdateError('bad_package', 'unreadable manifest')
  }
  if (!parsed || parsed.name !== running.name || parsed.version !== pkg.version) throw new UpdateError('bad_package', 'the manifest does not match')
  // never more than the running extension has: Chrome does not ask again when an unpacked extension reloads
  const grown = permissionGrowth(running, parsed)
  if (grown.length) {
    throw new UpdateError('permissions_grow', `the new manifest asks for more than this extension has: ${grown.join(', ')}`, grown.join(', '))
  }
  return { version: pkg.version, files }
}

async function parentOf(dir: DirHandle, parts: string[], create: boolean): Promise<DirHandle> {
  let cur = dir
  for (const p of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(p, { create })
  return cur
}

async function writeOne(dir: DirHandle, file: CheckedFile): Promise<void> {
  const parts = pathParts(file.path)
  if (!parts) throw new UpdateError('bad_package', 'a path that is not plain', file.path)
  const parent = await parentOf(dir, parts, true)
  const handle = await parent.getFileHandle(parts[parts.length - 1], { create: true })
  const w = await handle.createWritable()
  try {
    await w.write(file.bytes as unknown as BufferSource)
    await w.close()
  } catch (e) {
    await w.abort?.().catch(() => undefined)
    throw e
  }
}

/** The order the files are written in: everything else, then the marker, then the manifest. */
export function writeOrder(files: readonly CheckedFile[]): CheckedFile[] {
  const rank = (p: string) => (p === MANIFEST ? 2 : p === FOLDER_MARKER_FILE ? 1 : 0)
  return [...files].sort((a, b) => rank(a.path) - rank(b.path))
}

/**
 * Writes the checked files into the folder (the manifest last) and removes the old marker's files the new build no
 * longer ships. Returns the paths removed. A failure throws `UpdateError('write_failed')`: the folder may then hold a
 * mix of both versions under the old manifest.
 */
export async function writeUpdate(dir: DirHandle, files: readonly CheckedFile[], oldFiles: readonly string[]): Promise<string[]> {
  const ordered = writeOrder(files)
  const keep = new Set(files.map((f) => f.path))
  const removed: string[] = []
  try {
    for (const f of ordered.filter((x) => x.path !== MANIFEST && x.path !== FOLDER_MARKER_FILE)) await writeOne(dir, f)
    for (const old of oldFiles) {
      const parts = pathParts(old)
      if (!parts || keep.has(old) || old === MANIFEST || old === FOLDER_MARKER_FILE) continue
      try {
        const parent = await parentOf(dir, parts, false)
        const name = parts[parts.length - 1]
        await parent.getFileHandle(name) // a file, never a folder
        await parent.removeEntry(name)
        removed.push(old)
      } catch {
        // already gone (or a folder in the way): left alone
      }
    }
    for (const f of ordered.filter((x) => x.path === FOLDER_MARKER_FILE || x.path === MANIFEST)) await writeOne(dir, f)
  } catch (e) {
    if (e instanceof UpdateError) throw e
    throw new UpdateError('write_failed', 'a file could not be written', e instanceof Error ? e.message : String(e))
  }
  return removed
}

/** Read and write permission on the folder: kept (`granted`) or asked now (Chrome's "Save changes?"). */
export async function ensureWrite(dir: DirHandle, ask: boolean): Promise<boolean> {
  try {
    if ((await dir.queryPermission?.({ mode: 'readwrite' })) === 'granted') return true
    if (!ask || !dir.requestPermission) return false
    return (await dir.requestPermission({ mode: 'readwrite' })) === 'granted'
  } catch {
    return false
  }
}

// ------------------------------------------------------------------ the whole update

export type UpdatePhase = 'folder' | 'checking' | 'writing' | 'done'

export interface UpdateDeps {
  /** this extension's manifest (`chrome.runtime.getManifest()`) */
  running: Running
  handles: HandleStore
  /** `showDirectoryPicker({ mode: 'readwrite', id, startIn: 'downloads' })` */
  pick: () => Promise<DirHandle>
  /** `update.fetch` (`GET /ext/package` through the service worker) */
  fetchPackage: () => Promise<{ ok: true; data: ExtPackageFiles } | { ok: false; error: { code: string } }>
  /** `chrome.runtime.reload()` */
  reload: () => void
  onPhase?: (phase: UpdatePhase) => void
}

export interface UpdateRun {
  /** inside the person's click: may open the picker and Chrome's "Save changes?" */
  fromClick: boolean
  /** pick the folder again even when one is kept (the kept one was not this extension's) */
  repick?: boolean
  /**
   * a folder the person dropped onto the update page (`DataTransferItem.getAsFileSystemHandle()`): checked first, with
   * the read access the drop gives, then kept; Chrome's "Save changes?" is asked right away when the browser allows it,
   * otherwise the next click asks it
   */
  dropped?: DirHandle
}

/**
 * The update, start to end. Returns `null` when it cannot go on without a click (no folder kept, or the permission
 * not granted yet) — nothing was written. Throws `UpdateError` on any refusal; before `writing`, nothing in the folder
 * changed.
 */
export async function performUpdate(deps: UpdateDeps, run: UpdateRun): Promise<{ version: string; removed: string[] } | null> {
  deps.onPhase?.('folder')
  if (run.dropped) {
    const dropped = run.dropped
    // the same check as a picked folder, before Chrome is asked anything
    await checkFolder(dropped, deps.running)
    await deps.handles.put(dropped).catch(() => undefined)
    if (!(await ensureWrite(dropped, true))) return null
    return finishUpdate(deps, dropped)
  }
  let dir = run.repick ? null : await deps.handles.get()
  if (dir) {
    if (!(await ensureWrite(dir, run.fromClick))) {
      if (!run.fromClick) return null
      throw new UpdateError('permission_denied')
    }
  } else {
    if (!run.fromClick) return null
    try {
      dir = await deps.pick()
    } catch (e) {
      // closed the picker: nothing to do
      if (e instanceof DOMException && e.name === 'AbortError') return null
      throw new UpdateError('permission_denied', 'no folder', e instanceof Error ? e.message : String(e))
    }
    if (!(await ensureWrite(dir, true))) throw new UpdateError('permission_denied')
  }
  return finishUpdate(deps, dir)
}

/** The folder is reachable and writable: check it, download and check everything, write, reload. */
async function finishUpdate(deps: UpdateDeps, dir: DirHandle): Promise<{ version: string; removed: string[] }> {
  const oldFiles = await checkFolder(dir, deps.running)
  await deps.handles.put(dir).catch(() => undefined)
  deps.onPhase?.('checking')
  let res: Awaited<ReturnType<UpdateDeps['fetchPackage']>>
  try {
    res = await deps.fetchPackage()
  } catch {
    throw new UpdateError('download_failed')
  }
  if (!res.ok) throw new UpdateError('download_failed', res.error.code)
  const checked = await checkPackage(res.data, deps.running)
  deps.onPhase?.('writing')
  const removed = await writeUpdate(dir, checked.files, oldFiles)
  deps.onPhase?.('done')
  deps.reload()
  return { version: checked.version, removed }
}

// ------------------------------------------------------------------ the folder handle, kept between updates

/** Where the handle of the extension folder is kept (the extension's own IndexedDB; the same origin as its pages). */
export const HANDLE_DB = `${PLUGIN_ID}-update`
const HANDLE_STORE = 'handles'
const HANDLE_KEY = 'folder'

export interface HandleStore {
  get(): Promise<DirHandle | null>
  put(handle: DirHandle): Promise<void>
}

export function indexedDbHandleStore(idb?: IDBFactory): HandleStore {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = (idb ?? indexedDB).open(HANDLE_DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(HANDLE_STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return {
    async get() {
      try {
        const db = await open()
        return await new Promise<DirHandle | null>((resolve) => {
          const req = db.transaction(HANDLE_STORE).objectStore(HANDLE_STORE).get(HANDLE_KEY)
          req.onsuccess = () => resolve((req.result as DirHandle | undefined) ?? null)
          req.onerror = () => resolve(null)
        })
      } catch {
        return null
      }
    },
    async put(handle) {
      const db = await open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE, 'readwrite')
        tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    }
  }
}
