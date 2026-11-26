// The extension's update page (`popup/index.html?update=1`, a tab: a popup closes when the folder picker opens).
// The person asked for it ("Update" in the popup or the bar); nothing here runs without that:
//   - `go=1` (the popup already got Chrome's "Save changes?" inside its click): runs at once when the kept folder still
//     has the permission; otherwise waits for the button;
//   - the button: the kept folder (Chrome asks "Save changes?") or, the first time, the folder picker, opened in
//     Downloads (where the downloaded folder usually is; the picker's `id` remembers the place after that). When
//     Hermes wrote the folder on its own computer, its marker names the real path (lib/folder-path.ts): the page
//     shows that path instead of Downloads, and the picker opens where Chrome would (`startIn` takes only a few
//     well-known folders, and the home folder is not one of them);
//   - or the folder dropped onto the page (`DataTransferItem.getAsFileSystemHandle()`): no system window at all. It goes
//     through the same check as a picked folder before Chrome is asked anything.
// Everything is checked before anything is written (lib/self-update.ts); then the extension reloads itself.
// The page speaks the same language as the popup at the same moment (`useLanguage`, the one rule).
import { useEffect, useRef, useState } from 'preact/hooks'
import { readFolderPath } from '../lib/folder-path'
import { sendRequest } from '../lib/messaging'
import {
  type DirHandle,
  type HandleStore,
  type UpdateDeps,
  type UpdatePhase,
  UpdateError,
  type UpdateProblem,
  indexedDbHandleStore,
  performUpdate,
  runningFromManifest
} from '../lib/self-update'
import { p } from './text'
import { useLanguage } from './use-language'

/** The picker remembers where it was last opened, for this id. */
export const PICKER_ID = 'tube-extension-folder'
/** Where the picker opens the first time: the downloaded folder is usually there. */
export const PICKER_START = 'downloads'

interface PickerOptions {
  mode: 'readwrite'
  id?: string
  startIn?: string
}

declare global {
  interface Window {
    showDirectoryPicker?: (opts: PickerOptions) => Promise<DirHandle>
  }
}

/** The picker's options: Downloads for a downloaded folder; Chrome's own start for a folder at a known path. */
export function pickerOptions(folderPath: string | null): PickerOptions {
  return folderPath ? { mode: 'readwrite', id: PICKER_ID } : { mode: 'readwrite', id: PICKER_ID, startIn: PICKER_START }
}

export interface UpdatePageProps {
  /** tests inject these */
  deps?: Partial<UpdateDeps>
  go?: boolean
  /** Where the folder is, when Hermes wrote it (tests inject it; default: the folder's marker). */
  folderPath?: () => Promise<string | null>
}

type PageProblem = UpdateProblem | 'unsupported' | 'not_a_folder'

const PROBLEM_KEY: Record<PageProblem, string> = {
  wrong_folder: 'update_wrong_folder',
  not_newer: 'update_not_newer',
  bad_package: 'update_bad_package',
  hash_mismatch: 'update_bad_package',
  download_failed: 'update_download_failed',
  permission_denied: 'update_denied',
  write_failed: 'update_write_failed',
  permissions_grow: 'update_permissions_grow',
  unsupported: 'update_unsupported',
  not_a_folder: 'update_not_a_folder'
}

export function defaultDeps(folderPath: () => string | null = () => null): UpdateDeps {
  const manifest = chrome.runtime.getManifest()
  return {
    running: runningFromManifest(manifest),
    handles: indexedDbHandleStore(),
    pick: () => {
      if (!window.showDirectoryPicker) throw new UpdateError('permission_denied', 'unsupported')
      return window.showDirectoryPicker(pickerOptions(folderPath()))
    },
    fetchPackage: () => sendRequest('update.fetch', {}),
    reload: () => chrome.runtime.reload()
  }
}

interface DropItem {
  kind?: string
  getAsFileSystemHandle?: () => Promise<{ kind?: string } | null>
}

/** The handles of a drop, asked for while the event lasts (the items are gone once it returns). */
function droppedHandles(e: DragEvent): Promise<{ kind?: string } | null>[] {
  const items = [...((e.dataTransfer?.items ?? []) as unknown as DropItem[])]
  return items.filter((i) => i?.kind === 'file' && typeof i.getAsFileSystemHandle === 'function').map((i) => i.getAsFileSystemHandle!().catch(() => null))
}

export function UpdatePage({ deps, go = false, folderPath = () => readFolderPath() }: UpdatePageProps) {
  useLanguage()
  const [path, setPath] = useState<string | null>(null)
  const pathRef = useRef<string | null>(null)
  pathRef.current = path
  const all = useRef<UpdateDeps>({ ...defaultDeps(() => pathRef.current), ...deps })
  const [phase, setPhase] = useState<UpdatePhase | null>(null)
  const [problem, setProblem] = useState<PageProblem | null>(null)
  const [kept, setKept] = useState<DirHandle | null>(null)
  const [dropReady, setDropReady] = useState(false)
  const busy = phase !== null && phase !== 'done' && problem === null

  async function run(fromClick: boolean, repick = false, dropped?: DirHandle): Promise<void> {
    setProblem(null)
    setDropReady(false)
    try {
      const done = await performUpdate({ ...all.current, onPhase: setPhase }, { fromClick, repick, dropped })
      if (!done) {
        setPhase(null)
        // a dropped folder passed the check and is kept; Chrome's "Save changes?" needs the button's click
        if (dropped) {
          setKept(dropped)
          setDropReady(true)
        }
      }
    } catch (e) {
      setPhase(null)
      if (e instanceof UpdateError) setProblem(e.message === 'unsupported' ? 'unsupported' : e.problem)
      else setProblem('write_failed')
    }
  }

  async function onDrop(e: DragEvent): Promise<void> {
    e.preventDefault()
    if (busy || phase === 'done') return
    const handles = await Promise.all(droppedHandles(e))
    const dir = handles.find((h): h is DirHandle => h?.kind === 'directory')
    if (!dir) {
      // the .zip (or another file) instead of the folder
      setDropReady(false)
      setProblem('not_a_folder')
      return
    }
    await run(true, false, dir)
  }

  // The whole tab takes the drop, not just the column: a folder let go anywhere else would make Chrome open it as a
  // file listing and leave this page.
  const dropRef = useRef(onDrop)
  dropRef.current = onDrop
  useEffect(() => {
    const over = (e: DragEvent): void => {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const drop = (e: DragEvent): void => void dropRef.current(e)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])

  useEffect(() => {
    void folderPath().then(setPath, () => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const store: HandleStore = all.current.handles
    void store.get().then((h) => {
      setKept(h)
      if (go && h) void run(false)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // the tab's title follows the language too
  useEffect(() => {
    document.title = p('update_title')
  })

  const message =
    phase === 'checking' || phase === 'folder'
      ? p('update_checking')
      : phase === 'writing'
        ? p('update_writing')
        : phase === 'done'
          ? p('update_done')
          : dropReady
            ? p('update_dropped')
            : null
  const repick = problem === 'wrong_folder' || problem === 'not_a_folder' || !kept

  return (
    <main
      class="popup update-page"
      data-testid="update-page"
      data-phase={phase ?? ''}
      data-problem={problem ?? ''}
    >
      <div class="pane">
        <h1 class="title">{p('update_title')}</h1>
        <p class="muted">{p('update_intro')}</p>
        {repick && (
          <p class="muted" data-testid="update-pick-hint">
            {path ? p('update_pick_hint_here', { path }) : p('update_pick_hint')}
          </p>
        )}
        {repick && (
          <p class="muted" data-testid="update-drop">
            {p('update_drop')}
          </p>
        )}
        {message && (
          <p class="status" role="status" data-testid="update-status">
            {message}
          </p>
        )}
        {problem && (
          <p class="error" role="alert" data-testid="update-problem">
            {p(PROBLEM_KEY[problem])}
          </p>
        )}
        {phase !== 'done' && problem !== 'not_newer' && problem !== 'unsupported' && (
          <button type="button" class="btn btn-primary" data-testid="update-go" disabled={busy} onClick={() => void run(true, repick && problem !== null)}>
            {repick ? p(path ? 'update_pick_here' : 'update_pick') : problem ? p('update_retry') : p('update_go')}
          </button>
        )}
      </div>
    </main>
  )
}
