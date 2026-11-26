// content/sidebar — the bar's actions: the "this channel" card, the edit mode (reorder folders, move channels, stars)
// and the notice with Undo. The controller renders what this returns (`top()`, `editBody()`) inside the bar and calls
// `navigate()` on every YouTube navigation.
//
// Rules every write follows here:
// - It needs a real event from the person (`trusted`): a click, a change of a picker, a drop or a key. Anything the
//   page dispatches does nothing (the controls are drawn back as they were).
// - It goes to the background as one message (actions.ts → `runAction`); this file never talks to Hermes.
// - The bar changes at once (optimistic). If Hermes refuses or is closed, only the field that write changed goes
//   back, and only while the bar still shows what it wrote; an older answer never lands over a newer write of the
//   same field (optimistic.ts). A notice says why in one sentence.
// - When Hermes answers with a `change_id`, a notice offers Undo for a few seconds (`change.undo` with that id). No
//   `change_id`, no Undo (an older Hermes answers "Watch later" and "Add to playlist" without one). The notice stays while the pointer or the focus is on it; after Undo the focus goes back to
//   the control the change came from.
// - An answer that comes back after a navigation does not touch the new page's card, but its notice still shows (with
//   Undo when there is one) and the library the bar keeps is updated.
// - Reads (`channel.get`, `library.get`, `playlists.get`) go through `send` directly and need no click.
// - Nothing here reaches the unsubscribe queue (no queue message is a bar action).
import { h, type ComponentChildren } from 'preact'
import type { ApiError, Envelope, ExtChannelView, ExtLibrary, FolderCount, Playlist, PlaylistsView } from '../../../../shared/api-types'
import type { ExtReply, ExtRequests } from '../../../../shared/ext-messages'
import type { ContentContext } from '../../lib/content'
import type { Language } from '../../lib/i18n'
import { type BarAction, type TrustCheck, runAction } from './actions'
import { CardView, NEW_FOLDER, type NoticeState, NoticeView, needsFollow } from './card'
import { EditView } from './edit'
import {
  type FolderChoice,
  type Lib,
  type LibFolder,
  dropOrder,
  editTree,
  folderChoices,
  libChannel,
  libraryChoices,
  normalizeLibrary,
  parentOf,
  siblingIds,
  stepOrder,
  withChannel,
  withFolder,
  withNewFolder,
  withOrder
} from './library-model'
import { FieldWrites, sameIds } from './optimistic'
import { type PageChannel, pageChannel, samePageChannel } from './page-channel'
import { type ConnState, type Tr, isOff } from './view'

/** How long the notice (with Undo) stays. */
export const NOTICE_MS = 8000
/** A video page whose owner is not drawn yet is looked at again this often, this many times. */
export const CARD_RETRY_MS = 250
export const CARD_RETRIES = 20
/**
 * A card read refused as `unauthorized` is asked once more after this long before the card says to pair again: right
 * after the extension is reloaded, the new service worker can refuse a first request it would answer a moment later.
 */
export const CARD_AUTH_RETRY_MS = 1500
/**
 * The only data a drag carries: a fixed value of an own type. The row being dragged stays in memory; the page (which
 * sees drag events cross the closed Shadow DOM) learns no channel or folder id, and a drop on a page field pastes
 * nothing.
 */
export const DRAG_TYPE = 'application/x-bar-row'
const DRAG_VALUE = 'row'

export interface LibraryUiDeps {
  send: ContentContext['send']
  trusted: TrustCheck
  t: Tr
  lang(): Language
  url(): URL
  doc: Document
  conn(): ConnState
  /** every folder of the last state (the card's picker) */
  folders(): readonly FolderCount[]
  /** the root the bar is drawn in (to put the focus back after a re-render) */
  root(): ShadowRoot | null
  draw(): void
  guard<A extends unknown[]>(fn: (...a: A) => void): (...a: A) => void
  later(p: Promise<unknown>): void
  /** entering edit mode closes the video pane */
  closePanel(): void
  /** a write failed for lack of Hermes: the bar asks the connection state again */
  refreshConn(): void
  noticeMs?: number
  /** how long before a card read refused as `unauthorized` is asked again (ms; tests make it short) */
  cardRetryMs?: number
}

export interface LibraryUi {
  /** the card and the notice's place, for the top of the bar */
  top(): ComponentChildren | null
  editing(): boolean
  /** the edit tree, drawn instead of the navigation tree while editing */
  editBody(): ComponentChildren | null
  onEditToggle(e: MouseEvent): void
  /** the page changed (SPA navigation or start) */
  navigate(): void
  /** a new state reached the tab (the library may have changed in Hermes): the card reads its channel again */
  libraryChanged(): void
  /** the tab came back to the front: a read put off while it was hidden happens now */
  visible(): void
  stop(): void
}

type CardStatus = 'loading' | 'ready' | 'error'

interface PlaylistUi {
  open: boolean
  status: 'loading' | 'ready' | 'error'
  items: Playlist[]
  member: Set<string>
  adding: Set<string>
}

/** A folder created from the card, kept for the picker until the state lists it (or its creation is undone). */
interface CreatedFolder extends FolderChoice {
  changeId: number | null
}

/** A "Watch later" or playlist add that offered Undo: what the card puts back when that Undo succeeds. */
type VideoChange = { kind: 'later'; card: number } | { kind: 'playlist'; list: PlaylistUi; playlistId: string }

/** Where the focus goes back after Undo: the control the change came from (`null` when it is gone). */
type Origin = () => HTMLElement | null

const OFFLINE = new Set(['ext_endpoint_down', 'timeout', 'internal', 'http_error'])

const noPlaylists = (): PlaylistUi => ({ open: false, status: 'loading', items: [], member: new Set(), adding: new Set() })

/** The history entry an answer offers to undo; anything but a positive whole number means no Undo. */
const changeIdOf = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null)

/** Keys pressed while a text is being composed (IME) belong to the composition, not to the field. */
const composing = (e: KeyboardEvent): boolean => e.isComposing === true || e.keyCode === 229

export function createLibraryUi(d: LibraryUiDeps): LibraryUi {
  const noticeMs = d.noticeMs ?? NOTICE_MS
  let stopped = false
  /** writes in flight per field: a channel's star or folder, a folder's star */
  const fieldWrites = new FieldWrites<string | boolean | null>()
  /** folder orders in flight, per parent */
  const orderWrites = new FieldWrites<string[]>(sameIds)

  // ---------------------------------------------------------------- notice

  let notice: NoticeState | null = null
  let noticeOrigin: Origin | null = null
  let noticeTimer: ReturnType<typeof setTimeout> | null = null
  /** the pointer is on the notice (it stays until it leaves) */
  let noticeHover = false

  const noticeEl = (): HTMLElement | null => d.root()?.querySelector<HTMLElement>('[data-part="notice"]') ?? null
  const noticeHasFocus = (): boolean => {
    const active = d.root()?.activeElement ?? null
    return Boolean(active && noticeEl()?.contains(active))
  }

  function clearNoticeTimer(): void {
    if (noticeTimer) clearTimeout(noticeTimer)
    noticeTimer = null
  }

  /** The notice goes away after `noticeMs`, unless the pointer or the focus is on it then (it waits for them to leave). */
  function armNoticeTimer(): void {
    clearNoticeTimer()
    if (!notice) return
    const mine = (noticeTimer = setTimeout(
      d.guard(() => {
        if (noticeTimer !== mine) return
        noticeTimer = null
        if (noticeHover || noticeHasFocus()) return
        notice = null
        noticeOrigin = null
        d.draw()
      }),
      noticeMs
    ))
  }

  function showNotice(text: string, changeId: number | null, kind: NoticeState['kind'] = 'info', origin: Origin | null = null): void {
    notice = { text, changeId, kind }
    noticeOrigin = origin
    armNoticeTimer()
  }

  const onNoticeEnter = d.guard((e: Event) => {
    if (e.type === 'pointerenter') noticeHover = true
    clearNoticeTimer()
  })

  const onNoticeLeave = d.guard((e: Event) => {
    if (e.type === 'pointerleave') noticeHover = false
    // focus moving to another control of the notice is not leaving it
    if (e.type === 'focusout') {
      const next = (e as FocusEvent).relatedTarget as Node | null
      if (next && noticeEl()?.contains(next)) return
    }
    if (!noticeHover) armNoticeTimer()
  })

  /** Puts the focus on the control a change came from (when it is still there), or on the closest one that is. */
  function focusOrigin(origin: Origin | null): void {
    const root = d.root()
    if (!root) return
    const target =
      origin?.() ??
      root.querySelector<HTMLElement>('[data-part="card-star"]') ??
      root.querySelector<HTMLElement>('[data-part="card-folder"]') ??
      root.querySelector<HTMLElement>('[data-part="follow"]') ??
      root.querySelector<HTMLElement>('[data-part="edit"]')
    target?.focus()
  }

  /** After a re-render: the focus was lost (its control is gone), so it goes back to where the change came from. */
  function keepFocus(origin: Origin | null): void {
    const active = d.root()?.activeElement ?? null
    if (!active || !active.isConnected) focusOrigin(origin)
  }

  /** One sentence for a refused or failed write. */
  function errorText(err: ApiError | undefined, what?: 'playlist'): string {
    const code = err?.code
    if (!code || OFFLINE.has(code)) return d.t('err_offline')
    if (code === 'unauthorized') return d.t('err_unauthorized')
    if (code === 'busy') return d.t('err_busy')
    if (code === 'undo_refused') {
      if (err?.reason === 'not_undoable') return d.t('undo_not_undoable')
      if (err?.reason === 'other_actor') return d.t('undo_other_actor')
      return d.t('undo_refused')
    }
    if (code === 'not_found') return d.t(what === 'playlist' ? 'err_video_unknown' : 'err_not_found')
    return d.t('err_refused')
  }

  function failed(res: Envelope<unknown>, what?: 'playlist'): void {
    const err = res.ok ? undefined : res.error
    showNotice(errorText(err, what), null, 'error')
    if (!err || OFFLINE.has(err.code) || err.code === 'unauthorized') d.refreshConn()
  }

  /** writes of the bar still in flight; a card read never lands over one of them */
  let writesInFlight = 0
  /** goes up when a write starts and when it ends: a card read sent before that answers what Hermes had before */
  let writeEpoch = 0

  /** Sends one write after a real event; `null` when the bar stopped meanwhile. */
  async function write<K extends BarAction>(e: Event, type: K, payload: ExtRequests[K]['req']): Promise<ExtReply<K> | null> {
    writesInFlight++
    writeEpoch++
    try {
      const res = await runAction({ send: d.send }, d.trusted, e, type, payload)
      return stopped ? null : res
    } finally {
      writesInFlight--
      writeEpoch++
      // a new state came while the write was in flight: the card reads again now (the caller's answer lands first)
      if (staleCard && writesInFlight === 0 && !stopped) d.later(Promise.resolve().then(() => refreshCard()))
    }
  }

  const onUndo = d.guard((e: MouseEvent) => {
    const id = notice?.changeId
    if (id === null || id === undefined || !d.trusted(e)) return
    const origin = noticeOrigin
    // the button goes away: the focus goes first to the control the change came from
    focusOrigin(origin)
    notice = { ...notice!, changeId: null }
    d.draw()
    keepFocus(origin)
    d.later(
      (async () => {
        const res = await write(e, 'change.undo', { change_id: id })
        if (!res) return
        if (!res.ok) {
          failed(res)
          d.draw()
          return keepFocus(origin)
        }
        // a folder this change created is gone: it leaves the picker (and the library is read again when needed)
        if (created.some((c) => c.changeId === id)) created = created.filter((c) => c.changeId !== id)
        undoneVideoChange(id)
        showNotice(d.t('n_undone'), null, 'info', origin)
        // what the undo restored is the server's word: read again what the bar shows
        reloadCard()
        if (editing) loadLibrary()
        else lib = null
        d.draw()
        keepFocus(origin)
      })()
    )
  })

  // ---------------------------------------------------------------- the card

  let page: PageChannel | null = null
  let cardSeq = 0
  let cardStatus: CardStatus = 'loading'
  let cardError: ApiError | null = null
  let view: ExtChannelView | null = null
  let following = false
  let creating: { name: string; saving: boolean } | null = null
  let later: 'idle' | 'saving' | 'done' = 'idle'
  let playlists: PlaylistUi = noPlaylists()
  /** "Watch later" and playlist adds that offered Undo, by change id */
  const videoChanges = new Map<number, VideoChange>()
  /** folders created from the card, until the next state lists them */
  let created: CreatedFolder[] = []
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let retries = 0
  let retryHref = ''
  /** each card read; only the latest one's answer lands (`cardSeq` stays the page's, writes compare it) */
  let readSeq = 0
  /** the second ask after an `unauthorized` refusal */
  let authRetryTimer: ReturnType<typeof setTimeout> | null = null
  /** the library changed while the card could not read it (tab hidden, a write in flight): read when it can */
  let staleCard = false
  const authRetryMs = d.cardRetryMs ?? CARD_AUTH_RETRY_MS

  function clearAuthRetry(): void {
    if (authRetryTimer) clearTimeout(authRetryTimer)
    authRetryTimer = null
  }

  const cardPart = (name: string): Origin => () => d.root()?.querySelector<HTMLElement>(`[data-part="${name}"]`) ?? null

  /** The Undo of a "Watch later" or a playlist add succeeded: the card no longer says the video is there. */
  function undoneVideoChange(id: number): void {
    const change = videoChanges.get(id)
    if (!change) return
    videoChanges.delete(id)
    if (change.kind === 'later') {
      if (change.card === cardSeq) later = 'idle'
    } else change.list.member.delete(change.playlistId)
  }

  function cardChoices(): FolderChoice[] {
    const base = folderChoices(d.folders())
    const known = new Set(base.map((c) => c.id))
    // the state lists them now: nothing left to keep
    if (created.some((c) => known.has(c.id))) created = created.filter((c) => !known.has(c.id))
    return [...base, ...created.map(({ id, name, level }) => ({ id, name, level }))]
  }

  function folderName(id: string | null): string {
    if (!id) return d.t('no_folder')
    return lib?.folders.find((f) => f.id === id)?.name ?? cardChoices().find((c) => c.id === id)?.name ?? id
  }

  /**
   * Reads the card's channel. `quiet`: a read again of a card already on screen (after an undo, or because the library
   * changed), which keeps what the card shows until the answer comes and only replaces it with a good answer.
   * `retried`: this is the second ask after an `unauthorized` refusal (there is no third).
   */
  function loadCard(quiet = false, retried = false): void {
    if (!page) return
    clearAuthRetry()
    staleCard = false
    const mine = ++readSeq
    const card = cardSeq
    const epoch = writeEpoch
    const ref = page.ref
    if (!view && !quiet) cardStatus = 'loading'
    d.later(
      (async () => {
        const res = (await d.send('channel.get', { id: ref })) as Envelope<ExtChannelView>
        if (stopped || mine !== readSeq || card !== cardSeq) return
        if (res?.ok && res.data && typeof res.data === 'object') {
          // a read again of the card on screen, while a write started or ended since it went out: its answer predates
          // the write, so ask again (or after the write still in flight). A first read (new page) always lands.
          if (quiet && (epoch !== writeEpoch || writesInFlight > 0)) {
            if (writesInFlight > 0) staleCard = true
            else loadCard(true)
            return
          }
          view = res.data
          cardStatus = 'ready'
          cardError = null
        } else {
          const err = res && !res.ok ? res.error : null
          // refused right after the service worker started (extension reloaded): ask once more before saying "pair
          // again"; a refusal that stays (device revoked) shows the message on the second answer
          if (err?.code === 'unauthorized' && !retried) {
            authRetryTimer = setTimeout(
              d.guard(() => {
                authRetryTimer = null
                if (mine === readSeq && card === cardSeq) loadCard(quiet, true)
              }),
              authRetryMs
            )
            return
          }
          // a read again that fails keeps the channel the card shows (the bar says when Hermes is gone)
          if (quiet && view && cardStatus === 'ready') return
          cardStatus = 'error'
          cardError = err
        }
        d.draw()
      })()
    )
  }

  function reloadCard(): void {
    if (page && cardStatus === 'ready') loadCard(true)
  }

  /** The library may have changed in Hermes: the card on screen reads its channel again when it can. */
  function refreshCard(): void {
    if (stopped || !page) return
    if (writesInFlight > 0 || d.doc.visibilityState === 'hidden') {
      staleCard = true
      return
    }
    loadCard(true)
  }

  function resetCard(): void {
    cardSeq++
    readSeq++
    clearAuthRetry()
    staleCard = false
    view = null
    cardStatus = 'loading'
    cardError = null
    following = false
    creating = null
    later = 'idle'
    playlists = noPlaylists()
  }

  function navigate(): void {
    if (stopped) return
    const url = d.url()
    const next = pageChannel(url, d.doc)
    if (url.href !== retryHref) {
      retryHref = url.href
      retries = 0
    }
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
    if (!samePageChannel(next, page)) {
      page = next
      resetCard()
      if (page) loadCard()
      d.draw()
    }
    // a video page whose owner is not drawn yet: look again in a moment (YouTube draws it after the address changes)
    if (!next && url.pathname === '/watch' && retries < CARD_RETRIES) {
      retries++
      retryTimer = setTimeout(
        d.guard(() => {
          retryTimer = null
          navigate()
        }),
        CARD_RETRY_MS
      )
    }
  }

  /** The card's channel, when the card shows a channel in the library. */
  const cardChannel = () => (cardStatus === 'ready' && view?.known && view.channel && !needsFollow(view) ? view.channel : null)

  function setCardChannel(patch: { folder_id?: string | null; favorite?: boolean }): void {
    if (view?.channel) view = { ...view, channel: { ...view.channel, ...patch } }
  }

  const onFollow = d.guard((e: MouseEvent) => {
    if (!page || following || !d.trusted(e)) return
    const mine = cardSeq
    const ref = page.channelId ?? page.handle!
    following = true
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'channel.follow', { url_or_handle: ref })
        if (!res) return
        // the page changed meanwhile: the new card stays as it is, the notice and the library still follow
        const here = mine === cardSeq
        if (here) following = false
        if (!res.ok) {
          failed(res)
          return d.draw()
        }
        const ch = res.data.channel
        if (here) view = { known: true, channel: ch, folder_path: [], new_count: view?.new_count ?? 0 }
        if (lib) lib = { ...lib, channels: [...lib.channels.filter((c) => c.id !== ch.id), libChannel(ch)] }
        showNotice(d.t('n_followed', { name: ch.title || ref }), changeIdOf(res.data.change_id), 'info', here ? cardPart('card-star') : null)
        d.draw()
      })()
    )
  })

  type ChannelPatch = { folder_id?: string | null; favorite?: boolean }
  type ChannelField = keyof ChannelPatch

  /** What the bar shows now for one field of a channel (the card when it shows it, else the edit library). */
  function channelValue(channelId: string, field: ChannelField): string | boolean | null | undefined {
    const card = cardChannel()
    const c = card?.id === channelId ? card : lib?.channels.find((x) => x.id === channelId)
    if (!c) return undefined
    return field === 'folder_id' ? (c.folder_id ?? null) : c.favorite === true
  }

  /** A channel write, applied at once to the card and the edit tree; each field goes back on its own if Hermes says no. */
  function channelWrite(e: Event, channelId: string, patch: ChannelPatch, done: (title: string) => string, origin: Origin): void {
    const fromCard = cardChannel()?.id === channelId ? cardChannel() : null
    const fromLib = lib?.channels.find((c) => c.id === channelId) ?? null
    if (!fromCard && !fromLib) return
    const title = fromCard?.title || fromLib?.title || channelId
    const fields = (Object.keys(patch) as ChannelField[]).filter((f) => f === 'folder_id' || f === 'favorite')
    const key = (f: ChannelField) => `c:${channelId}:${f}`
    const apply = (p: ChannelPatch) => {
      if (cardChannel()?.id === channelId) setCardChannel(p)
      if (lib) lib = withChannel(lib, channelId, p)
    }
    const seqs = fields.map((f) => fieldWrites.begin(key(f), channelValue(channelId, f) ?? null, patch[f] ?? null))
    apply(patch)
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'channel.update', { channel_id: channelId, ...patch })
        if (!res) return
        const back: ChannelPatch = {}
        fields.forEach((f, i) => {
          let out
          if (!res.ok) out = fieldWrites.failed(key(f), seqs[i], channelValue(channelId, f) ?? null)
          else {
            // the server's word for the fields this write touched
            const ch = res.data.channel
            const server = f === 'folder_id' ? (ch?.folder_id ?? patch.folder_id ?? null) : (ch?.favorite ?? patch.favorite ?? null)
            out = fieldWrites.done(key(f), seqs[i], server)
          }
          if (out) (back as Record<string, unknown>)[f] = out.value
        })
        if (Object.keys(back).length) apply(back)
        if (!res.ok) failed(res)
        else showNotice(done(title), changeIdOf(res.data.change_id), 'info', origin)
        d.draw()
      })()
    )
  }

  const movedText = (folderId: string | null) => (title: string) => (folderId ? d.t('n_moved', { name: title, folder: folderName(folderId) }) : d.t('n_unfiled', { name: title }))
  const starText = (on: boolean) => (title: string) => d.t(on ? 'n_starred' : 'n_unstarred', { name: title })

  const onCardStar = d.guard((e: MouseEvent) => {
    const ch = cardChannel()
    if (!ch || !d.trusted(e)) return
    channelWrite(e, ch.id, { favorite: !ch.favorite }, starText(!ch.favorite), cardPart('card-star'))
  })

  const onCardFolder = d.guard((e: Event) => {
    const select = e.currentTarget as HTMLSelectElement | null
    const ch = cardChannel()
    if (!select || !ch || !d.trusted(e)) return d.draw() // not the person's: the picker goes back
    const value = select.value
    if (value === NEW_FOLDER) {
      creating = { name: '', saving: false }
      d.draw()
      d.root()?.querySelector<HTMLElement>('[data-part="new-folder-name"]')?.focus()
      return
    }
    creating = null
    const folderId = value || null
    if (folderId === (ch.folder_id ?? null)) return d.draw()
    channelWrite(e, ch.id, { folder_id: folderId }, movedText(folderId), cardPart('card-folder'))
  })

  const onNewName = d.guard((e: Event) => {
    const input = e.currentTarget as HTMLInputElement | null
    if (creating && input) creating = { ...creating, name: input.value }
  })

  function cancelNew(): void {
    creating = null
    d.draw()
    d.root()?.querySelector<HTMLElement>('[data-part="card-folder"]')?.focus()
  }

  function createFolder(e: Event): void {
    const ch = cardChannel()
    if (!ch || !creating || creating.saving || !d.trusted(e)) return
    const name = creating.name.trim()
    if (!name) {
      d.root()?.querySelector<HTMLElement>('[data-part="new-folder-name"]')?.focus()
      return
    }
    const mine = cardSeq
    creating = { name, saving: true }
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'folder.create', { name, channel_id: ch.id })
        if (!res) return
        // the page changed meanwhile: the new card stays as it is, the notice and the library still follow
        const here = mine === cardSeq
        if (!res.ok) {
          if (here) creating = creating ? { ...creating, saving: false } : null
          failed(res)
          return d.draw()
        }
        const f = res.data.folder
        const changeId = changeIdOf(res.data.change_id)
        created = [...created.filter((c) => c.id !== f.id), { id: f.id, name: f.name, level: 1, changeId }]
        if (here) {
          creating = null
          if (cardChannel()?.id === ch.id) setCardChannel({ folder_id: f.id })
        }
        if (lib) {
          const folder: LibFolder = { id: f.id, name: f.name, parent_id: f.parent_id ?? null, favorite: f.favorite === true, sort: f.sort }
          lib = withChannel(withNewFolder(lib, folder), ch.id, { folder_id: f.id })
        }
        showNotice(d.t('n_created', { folder: f.name, name: ch.title || ch.id }), changeId, 'info', here ? cardPart('card-folder') : null)
        d.draw()
      })()
    )
  }

  const onCreate = d.guard((e: MouseEvent) => createFolder(e))
  const onCancel = d.guard(() => cancelNew())
  const onNewKey = d.guard((e: KeyboardEvent) => {
    // Enter picks the composed text, Escape drops it: neither is for the field, nor for the bar around it (the dock
    // would close on Escape)
    if (composing(e)) return e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      createFolder(e)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelNew()
    }
  })

  const onLater = d.guard((e: MouseEvent) => {
    const v = page?.videoId
    if (!v || later === 'saving' || !d.trusted(e)) return
    // already saved from here: say so, send nothing again
    if (later === 'done') {
      showNotice(d.t('n_later_already'), null)
      return d.draw()
    }
    const mine = cardSeq
    const prev = later
    later = 'saving'
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'videos.state', { video_ids: [v], state: 'later' })
        if (!res) return
        const here = mine === cardSeq
        if (!res.ok) {
          if (here) later = prev
          failed(res)
        } else {
          if (here) later = 'done'
          const changeId = res.data?.changed ? changeIdOf(res.data.change_id) : null
          if (changeId !== null) videoChanges.set(changeId, { kind: 'later', card: mine })
          showNotice(d.t(res.data?.changed ? 'n_later' : 'n_later_already'), changeId, 'info', here ? cardPart('later') : null)
        }
        d.draw()
      })()
    )
  })

  const onPlaylists = d.guard(() => {
    const v = page?.videoId
    if (!v) return
    if (playlists.open) {
      playlists = { ...playlists, open: false }
      return d.draw()
    }
    const mine = cardSeq
    playlists = { ...noPlaylists(), open: true }
    d.draw()
    d.later(
      (async () => {
        const res = (await d.send('playlists.get', { video_id: v })) as Envelope<PlaylistsView>
        if (stopped || mine !== cardSeq || !playlists.open) return
        if (res?.ok && res.data && Array.isArray(res.data.items)) {
          const items = res.data.items.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
          const member = new Set((Array.isArray(res.data.member_of) ? res.data.member_of : []).filter((x): x is string => typeof x === 'string'))
          playlists = { ...playlists, status: 'ready', items, member }
        } else {
          playlists = { ...playlists, status: 'error' }
        }
        d.draw()
      })()
    )
  })

  const onPick = d.guard((e: MouseEvent) => {
    const v = page?.videoId
    const id = (e.currentTarget as Element | null)?.getAttribute('data-playlist')
    if (!v || !id || !d.trusted(e)) return
    const pl = playlists
    const item = pl.items.find((p) => p.id === id)
    if (!item) return
    if (pl.member.has(id)) {
      showNotice(d.t('n_playlist_already', { name: item.name }), null)
      return d.draw()
    }
    pl.member.add(id)
    pl.adding.add(id)
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'playlist.add', { playlist_id: id, video_ids: [v] })
        if (!res) return
        // `pl` is the list this click was on: after a navigation it is no longer drawn, the notice still shows
        pl.adding.delete(id)
        if (!res.ok) {
          pl.member.delete(id)
          failed(res, 'playlist')
        } else {
          const changeId = res.data?.changed ? changeIdOf(res.data.change_id) : null
          if (changeId !== null) videoChanges.set(changeId, { kind: 'playlist', list: pl, playlistId: id })
          const origin: Origin = () => {
            const items = [...(d.root()?.querySelectorAll<HTMLElement>('[data-playlist]') ?? [])]
            return items.find((el) => el.getAttribute('data-playlist') === id) ?? d.root()?.querySelector<HTMLElement>('[data-part="playlist"]') ?? null
          }
          showNotice(d.t(res.data?.changed ? 'n_playlist' : 'n_playlist_already', { name: item.name }), changeId, 'info', origin)
        }
        d.draw()
      })()
    )
  })

  function cardNote(): string | null {
    if (cardStatus !== 'error') return null
    const code = cardError?.code
    if (code === 'unauthorized') return d.t('card_unauthorized')
    if (!code || OFFLINE.has(code)) return d.t('card_offline')
    return d.t('card_error')
  }

  function cardNode(): ComponentChildren | null {
    if (!page || cardStatus === 'loading' || isOff(d.conn())) return null
    return h(CardView, {
      t: d.t,
      kind: page.kind,
      handle: page.handle,
      status: cardStatus === 'ready' ? 'ready' : 'error',
      view,
      note: cardNote(),
      following,
      choices: cardChoices(),
      creating,
      later,
      playlists,
      on: {
        follow: onFollow,
        star: onCardStar,
        folder: onCardFolder,
        newName: onNewName,
        newKey: onNewKey,
        create: onCreate,
        cancel: onCancel,
        later: onLater,
        playlists: onPlaylists,
        pick: onPick
      }
    })
  }

  // ---------------------------------------------------------------- edit mode

  let editing = false
  let lib: Lib | null = null
  let libStatus: 'loading' | 'ready' | 'error' = 'loading'
  let libSeq = 0
  const openRows = new Set<string>()
  let moving: string | null = null
  let dragging: { kind: 'f' | 'c'; id: string } | null = null

  function loadLibrary(): void {
    const mine = ++libSeq
    if (!lib) libStatus = 'loading'
    d.later(
      (async () => {
        const res = (await d.send('library.get', {})) as Envelope<ExtLibrary>
        if (stopped || mine !== libSeq || !editing) return
        if (res?.ok && res.data) {
          lib = normalizeLibrary(res.data)
          libStatus = 'ready'
        } else if (!lib) {
          libStatus = 'error'
        }
        d.draw()
      })()
    )
  }

  const onEditToggle = d.guard(() => {
    editing = !editing
    moving = null
    dragging = null
    if (editing) {
      d.closePanel()
      loadLibrary()
    } else {
      libSeq++
    }
    d.draw()
    d.root()?.querySelector<HTMLElement>('[data-part="edit"]')?.focus()
  })

  /** Row element by key (ids come from the server: text comparison, never a built selector). */
  function rowEl(key: string): HTMLElement | null {
    const root = d.root()
    if (!root) return null
    for (const el of root.querySelectorAll<HTMLElement>('[data-edit]')) if (el.getAttribute('data-edit') === key) return el
    return null
  }

  /** A control of a row (`act` when it is there and enabled, else the row's star). */
  function actEl(key: string, act: string): HTMLElement | null {
    const row = rowEl(key)
    const btn = row?.querySelector<HTMLElement>(`:scope > .edit-row [data-act="${act}"]`)
    if (btn && !btn.hasAttribute('disabled')) return btn
    return row?.querySelector<HTMLElement>(':scope > .edit-row [data-act="star"]') ?? null
  }

  function focusAct(key: string, act: string): void {
    actEl(key, act)?.focus()
  }

  const rowAct = (key: string, act: string): Origin => () => actEl(key, act)

  const parseKey = (key: string | null): { kind: 'f' | 'c'; id: string } | { kind: 'none'; id: null } | null => {
    if (!key) return null
    if (key === 'none') return { kind: 'none', id: null }
    if (key.startsWith('f:')) return { kind: 'f', id: key.slice(2) }
    if (key.startsWith('c:')) return { kind: 'c', id: key.slice(2) }
    return null
  }

  const rowOf = (e: Event) => parseKey((e.target as Element | null)?.closest?.('[data-edit]')?.getAttribute('data-edit') ?? null)

  /** A new order of the folders under `parent`; on a refusal it goes back only while the bar still shows it. */
  function reorder(e: Event, parent: string | null, ids: string[], origin: Origin): void {
    if (!lib) return
    const key = `o:${parent ?? ''}`
    const seq = orderWrites.begin(key, siblingIds(lib, parent), ids)
    lib = withOrder(lib, ids)
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'folders.reorder', { ids })
        if (!res) return
        const now = lib ? siblingIds(lib, parent) : ids
        const out = res.ok ? orderWrites.done(key, seq, ids) : orderWrites.failed(key, seq, now)
        if (out && lib && !sameIds(now, out.value)) lib = withOrder(lib, out.value)
        if (!res.ok) failed(res)
        else showNotice(d.t('n_reordered'), changeIdOf(res.data.change_id), 'info', origin)
        d.draw()
      })()
    )
  }

  function stepFolder(e: Event, id: string, delta: -1 | 1, act: string): void {
    if (!lib || !d.trusted(e)) return
    const parent = parentOf(lib, id)
    const next = stepOrder(siblingIds(lib, parent), id, delta)
    if (!next) return
    reorder(e, parent, next, rowAct(`f:${id}`, act))
    focusAct(`f:${id}`, act)
  }

  function starFolder(e: Event, id: string): void {
    const f = lib?.folders.find((x) => x.id === id)
    if (!f || !d.trusted(e)) return
    const on = !f.favorite
    const key = `f:${id}:favorite`
    const current = () => lib?.folders.find((x) => x.id === id)?.favorite === true
    const seq = fieldWrites.begin(key, f.favorite, on)
    lib = withFolder(lib!, id, { favorite: on })
    d.draw()
    d.later(
      (async () => {
        const res = await write(e, 'folder.update', { folder_id: id, favorite: on })
        if (!res) return
        const out = res.ok ? fieldWrites.done(key, seq, res.data.folder?.favorite ?? on) : fieldWrites.failed(key, seq, current())
        if (out && lib) lib = withFolder(lib, id, { favorite: out.value === true })
        if (!res.ok) failed(res)
        else showNotice(d.t(on ? 'n_starred' : 'n_unstarred', { name: f.name }), changeIdOf(res.data.change_id), 'info', rowAct(`f:${id}`, 'star'))
        d.draw()
      })()
    )
  }

  function moveChannel(e: Event, id: string, folderId: string | null, origin: Origin): void {
    const c = lib?.channels.find((x) => x.id === id)
    if (!c || (c.folder_id ?? null) === folderId) return
    openRows.add(folderId ? `f:${folderId}` : 'none')
    channelWrite(e, id, { folder_id: folderId }, movedText(folderId), origin)
  }

  const onEditClick = d.guard((e: MouseEvent) => {
    const control = (e.target as Element | null)?.closest?.('[data-act]')
    const row = rowOf(e)
    if (!control || !row) return
    const act = control.getAttribute('data-act')
    if (act === 'open') {
      const key = row.kind === 'none' ? 'none' : `${row.kind}:${row.id}`
      if (openRows.has(key)) openRows.delete(key)
      else openRows.add(key)
      return d.draw()
    }
    if (row.kind === 'none') return
    if (act === 'move' && row.kind === 'c') {
      moving = row.id
      d.draw()
      rowEl(`c:${row.id}`)?.querySelector<HTMLElement>('[data-act="move-select"]')?.focus()
      return
    }
    if (!d.trusted(e)) return
    if (act === 'star') {
      if (row.kind === 'f') starFolder(e, row.id)
      else {
        const c = lib?.channels.find((x) => x.id === row.id)
        if (c) channelWrite(e, c.id, { favorite: !c.favorite }, starText(!c.favorite), rowAct(`c:${c.id}`, 'star'))
      }
    } else if ((act === 'up' || act === 'down') && row.kind === 'f') {
      stepFolder(e, row.id, act === 'up' ? -1 : 1, act)
    }
  })

  const onEditChange = d.guard((e: Event) => {
    const select = (e.target as Element | null)?.closest?.('[data-act="move-select"]') as HTMLSelectElement | null
    const row = rowOf(e)
    if (!select || row?.kind !== 'c') return
    if (!d.trusted(e)) return d.draw()
    moving = null
    moveChannel(e, row.id, select.value || null, rowAct(`c:${row.id}`, 'move'))
    focusAct(`c:${row.id}`, 'move')
  })

  const onEditKey = d.guard((e: KeyboardEvent) => {
    const row = rowOf(e)
    if (!row) return
    if (e.key === 'Escape' && moving) {
      e.preventDefault()
      const id = moving
      moving = null
      d.draw()
      focusAct(`c:${id}`, 'move')
      return
    }
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || row.kind !== 'f') return
    e.preventDefault()
    const act = (e.target as Element | null)?.closest?.('[data-act]')?.getAttribute('data-act') ?? 'star'
    stepFolder(e, row.id, e.key === 'ArrowUp' ? -1 : 1, act)
  })

  const onDragStart = d.guard((e: DragEvent) => {
    const row = rowOf(e)
    if (!row || row.kind === 'none' || !d.trusted(e)) {
      dragging = null
      return
    }
    dragging = { kind: row.kind, id: row.id }
    try {
      // a fixed value: which row is dragged stays here (`dragging`), never in the event the page can read
      e.dataTransfer?.setData(DRAG_TYPE, DRAG_VALUE)
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
    } catch {
      /* no data transfer (tests) */
    }
    e.stopPropagation()
  })

  /** Where a drop on `e.target` would land, or `null` when it would do nothing. */
  function dropPlan(e: Event): { kind: 'reorder'; parent: string | null; ids: string[] } | { kind: 'move'; id: string; folder: string | null } | null {
    const target = rowOf(e)
    if (!dragging || !target || !lib) return null
    if (dragging.kind === 'f') {
      if (target.kind !== 'f') return null
      const parent = parentOf(lib, dragging.id)
      if (parentOf(lib, target.id) !== parent) return null // only among siblings
      const next = dropOrder(siblingIds(lib, parent), dragging.id, target.id)
      return next ? { kind: 'reorder', parent, ids: next } : null
    }
    let folder: string | null
    if (target.kind === 'f') folder = target.id
    else if (target.kind === 'none') folder = null
    else folder = lib.channels.find((c) => c.id === target.id)?.folder_id ?? null // a channel row: its folder
    const c = lib.channels.find((x) => x.id === dragging!.id)
    if (!c || (c.folder_id ?? null) === folder) return null
    return { kind: 'move', id: c.id, folder }
  }

  const onDragOver = d.guard((e: DragEvent) => {
    if (!dropPlan(e)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  })

  const onDrop = d.guard((e: DragEvent) => {
    const plan = dropPlan(e)
    const from = dragging
    e.preventDefault()
    dragging = null
    if (!plan || !from || !d.trusted(e)) return d.draw()
    const origin = rowAct(`${from.kind}:${from.id}`, 'star')
    if (plan.kind === 'reorder') reorder(e, plan.parent, plan.ids, origin)
    else moveChannel(e, plan.id, plan.folder, origin)
  })

  const onDragEnd = d.guard(() => {
    if (!dragging) return
    dragging = null
    d.draw()
  })

  function editBody(): ComponentChildren | null {
    if (!editing) return null
    return h(EditView, {
      t: d.t,
      lang: d.lang(),
      status: libStatus,
      tree: lib ? editTree(lib) : null,
      choices: lib ? libraryChoices(lib) : [],
      open: openRows,
      moving,
      dragging: dragging ? `${dragging.kind}:${dragging.id}` : null,
      on: { click: onEditClick, change: onEditChange, keydown: onEditKey, dragstart: onDragStart, dragover: onDragOver, drop: onDrop, dragend: onDragEnd }
    })
  }

  // ---------------------------------------------------------------- the whole

  return {
    top() {
      const card = cardNode()
      // the notice's place is always there (its live regions too); it keeps its height while the card or the edit
      // tree is shown, so a notice coming or going never moves them
      const reserved = Boolean(card) || (editing && !isOff(d.conn()))
      return [card, h(NoticeView, { t: d.t, notice, reserved, on: { undo: onUndo, enter: onNoticeEnter, leave: onNoticeLeave } })]
    },
    editing: () => editing && !isOff(d.conn()),
    editBody: () => (isOff(d.conn()) ? null : editBody()),
    onEditToggle,
    navigate,
    libraryChanged: () => refreshCard(),
    visible() {
      if (staleCard) refreshCard()
    },
    stop() {
      stopped = true
      clearNoticeTimer()
      clearAuthRetry()
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = null
    }
  }
}
