// content/sidebar — pure parts of the bar's actions: the library as the edit mode shows it (folders in tree order with
// their channels), the optimistic changes the bar applies before Hermes answers (and their reverse), the sibling order
// after a drag or an arrow key, and the folder choices of the "Move to…" pickers. Everything coming from the server is
// normalized here first (wrong types are dropped, nothing throws).
import type { Channel, ExtLibrary, FolderCount } from '../../../../shared/api-types'
import { buildFolderTree } from './model'

/** What the bar keeps of a channel. */
export interface LibChannel {
  id: string
  title: string
  folder_id: string | null
  favorite: boolean
}

/** What the bar keeps of a folder (`sort` = order among its siblings). */
export interface LibFolder {
  id: string
  name: string
  parent_id: string | null
  favorite: boolean
  sort: number
}

export interface Lib {
  folders: LibFolder[]
  channels: LibChannel[]
}

export interface EditFolderNode {
  folder: LibFolder
  level: number
  channels: LibChannel[]
  children: EditFolderNode[]
  /** position among its siblings */
  index: number
  siblings: number
}

export interface EditTree {
  roots: EditFolderNode[]
  /** channels without a folder (or in a folder the bar does not know) */
  unfiled: LibChannel[]
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

export function normalizeLibrary(raw: ExtLibrary | null | undefined): Lib {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const folders: LibFolder[] = []
  const seen = new Set<string>()
  ;(Array.isArray(r.folders) ? r.folders : []).forEach((f: unknown, i: number) => {
    if (!f || typeof f !== 'object') return
    const o = f as Record<string, unknown>
    const id = str(o.folder_id)
    if (!id || seen.has(id)) return
    seen.add(id)
    folders.push({ id, name: str(o.name) ?? '', parent_id: str(o.parent_id), favorite: o.favorite === true, sort: typeof o.sort === 'number' && Number.isFinite(o.sort) ? o.sort : i })
  })
  const channels: LibChannel[] = []
  const seenC = new Set<string>()
  for (const c of Array.isArray(r.channels) ? r.channels : []) {
    if (!c || typeof c !== 'object') continue
    const o = c as Record<string, unknown>
    const id = str(o.id)
    if (!id || seenC.has(id)) continue
    seenC.add(id)
    channels.push({ id, title: str(o.title) ?? id, folder_id: str(o.folder_id), favorite: o.favorite === true })
  }
  return { folders, channels }
}

/** Siblings of a parent, in their order (`sort`, then the order of the list). */
export function siblingIds(lib: Lib, parentId: string | null): string[] {
  return lib.folders
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => (f.parent_id ?? null) === parentId)
    .sort((a, b) => a.f.sort - b.f.sort || a.i - b.i)
    .map(({ f }) => f.id)
}

/** The parent the bar draws a folder under (missing parent = a root). */
export function parentOf(lib: Lib, folderId: string): string | null {
  const f = lib.folders.find((x) => x.id === folderId)
  if (!f?.parent_id) return null
  return lib.folders.some((x) => x.id === f.parent_id) ? f.parent_id : null
}

export function editTree(lib: Lib): EditTree {
  const known = new Set(lib.folders.map((f) => f.id))
  const byFolder = new Map<string, LibChannel[]>()
  const unfiled: LibChannel[] = []
  for (const c of lib.channels) {
    if (c.folder_id && known.has(c.folder_id)) {
      const list = byFolder.get(c.folder_id) ?? []
      list.push(c)
      byFolder.set(c.folder_id, list)
    } else unfiled.push(c)
  }
  const norm: Lib = { ...lib, folders: lib.folders.map((f) => ({ ...f, parent_id: f.parent_id && known.has(f.parent_id) && f.parent_id !== f.id ? f.parent_id : null })) }
  const visited = new Set<string>()
  const build = (parent: string | null, level: number): EditFolderNode[] => {
    const ids = siblingIds(norm, parent).filter((id) => !visited.has(id))
    for (const id of ids) visited.add(id)
    return ids.map((id, index) => ({
      folder: norm.folders.find((f) => f.id === id)!,
      level,
      channels: byFolder.get(id) ?? [],
      children: build(id, level + 1),
      index,
      siblings: ids.length
    }))
  }
  const roots = build(null, 1)
  // a cycle leaves folders unreached: they become roots
  for (const f of norm.folders) {
    if (visited.has(f.id)) continue
    visited.add(f.id)
    roots.push({ folder: f, level: 1, channels: byFolder.get(f.id) ?? [], children: [], index: roots.length, siblings: roots.length + 1 })
  }
  return { roots, unfiled }
}

// ------------------------------------------------------------------ optimistic changes (each has its reverse)

export function withChannel(lib: Lib, id: string, patch: Partial<Pick<LibChannel, 'folder_id' | 'favorite'>>): Lib {
  return { ...lib, channels: lib.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)) }
}

export function withFolder(lib: Lib, id: string, patch: Partial<Pick<LibFolder, 'favorite'>>): Lib {
  return { ...lib, folders: lib.folders.map((f) => (f.id === id ? { ...f, ...patch } : f)) }
}

/** Puts the siblings in `ids` in that order (others keep theirs). */
export function withOrder(lib: Lib, ids: readonly string[]): Lib {
  const at = new Map(ids.map((id, i) => [id, i]))
  return { ...lib, folders: lib.folders.map((f) => (at.has(f.id) ? { ...f, sort: at.get(f.id)! } : f)) }
}

export function withNewFolder(lib: Lib, folder: LibFolder): Lib {
  return lib.folders.some((f) => f.id === folder.id) ? lib : { ...lib, folders: [...lib.folders, folder] }
}

/** The order after moving `id` one place up (`-1`) or down (`+1`); `null` when it cannot move. */
export function stepOrder(ids: readonly string[], id: string, delta: -1 | 1): string[] | null {
  const i = ids.indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= ids.length) return null
  const out = [...ids]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

/** The order after dropping `dragged` on `target` (it takes the target's place); `null` when nothing changes. */
export function dropOrder(ids: readonly string[], dragged: string, target: string): string[] | null {
  const from = ids.indexOf(dragged)
  const to = ids.indexOf(target)
  if (from < 0 || to < 0 || from === to) return null
  const out = ids.filter((x) => x !== dragged)
  out.splice(to, 0, dragged)
  return out
}

// ------------------------------------------------------------------ pickers

export interface FolderChoice {
  id: string
  name: string
  level: number
}

/** Every folder in tree order, for a "Move to…" picker (from the state the bar already has). */
export function folderChoices(folders: readonly FolderCount[]): FolderChoice[] {
  const out: FolderChoice[] = []
  const walk = (nodes: ReturnType<typeof buildFolderTree>) => {
    for (const n of nodes) {
      out.push({ id: n.id, name: n.name, level: n.level })
      walk(n.children)
    }
  }
  walk(buildFolderTree(folders))
  return out
}

/** The same choices from the library (edit mode), in the order the edit tree draws them. */
export function libraryChoices(lib: Lib): FolderChoice[] {
  const out: FolderChoice[] = []
  const walk = (nodes: EditFolderNode[]) => {
    for (const n of nodes) {
      out.push({ id: n.folder.id, name: n.folder.name, level: n.level })
      walk(n.children)
    }
  }
  walk(editTree(lib).roots)
  return out
}

/** A `Channel` from an answer, as the bar keeps it. */
export const libChannel = (c: Channel): LibChannel => ({ id: c.id, title: c.title || c.id, folder_id: c.folder_id ?? null, favorite: c.favorite === true })
