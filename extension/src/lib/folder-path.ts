// Where this extension's folder is, when Hermes wrote it on its own computer ("Set up the extension"): the folder's
// marker (plugin/core/extension_setup.py) then carries `path`, the folder as the person sees it on that system. It is
// read from the extension's own package (`chrome.runtime.getURL`, no network, no permission). A folder downloaded as a
// .zip has no path: Hermes cannot know where a download ends up.
// An in-place update writes the marker of the download, without the path, so the last path read is kept in this
// extension's own `localStorage`. That storage belongs to this extension id, and an unpacked extension's id comes from
// its folder's path: another folder is another extension, with nothing kept.
import { PLUGIN_ID } from '../../../shared/ids'
import { FOLDER_MARKER_FILE } from './package-files'
import { MARKER_KIND } from './self-update'

/** `localStorage` key of the last path read from the marker. */
export const FOLDER_PATH_KEY = 'tube-folder-path'

const MAX_PATH = 1024
/** A control character (a path shown on screen never has one). */
const CONTROL = new RegExp('[\\u0000-\\u001f\\u007f]')
/** `/…` (macOS, Linux), `C:\…` or `\\server\…` (Windows, WSL as Windows sees it). */
const ABSOLUTE = /^(\/|[A-Za-z]:\\|\\\\)/

/** A path fit to show: a non-empty absolute path, without control characters, of a sane length; else `null`. */
export function cleanFolderPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const path = raw.trim()
  if (!path || path.length > MAX_PATH || CONTROL.test(path) || !ABSOLUTE.test(path)) return null
  return path
}

type PathStore = Pick<Storage, 'getItem' | 'setItem'>

function pageStorage(): PathStore | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** The folder's path from its marker (Hermes's marker only), else the one read before, else `null`. Never throws. */
export async function readFolderPath(
  fetchImpl: typeof fetch = (i, init) => globalThis.fetch(i, init),
  store: PathStore | null = pageStorage()
): Promise<string | null> {
  try {
    const res = await fetchImpl(chrome.runtime.getURL(FOLDER_MARKER_FILE), { cache: 'no-store' })
    if (res.ok) {
      const marker = (await res.json()) as { created_by?: unknown; kind?: unknown; path?: unknown } | null
      const path = marker && marker.created_by === PLUGIN_ID && marker.kind === MARKER_KIND ? cleanFolderPath(marker.path) : null
      if (path) {
        try {
          store?.setItem(FOLDER_PATH_KEY, path)
        } catch {
          // storage full or off: the path still shows this time
        }
        return path
      }
    }
  } catch {
    // no marker in the package (a folder built by hand): what was read before, if anything
  }
  try {
    return cleanFolderPath(store?.getItem(FOLDER_PATH_KEY))
  } catch {
    return null
  }
}
