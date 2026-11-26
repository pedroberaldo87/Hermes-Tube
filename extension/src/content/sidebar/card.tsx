// content/sidebar — pure views of the "this channel" card (top of the bar, on a channel or video page) and of the short
// notice with Undo that follows every change. No state of their own: library-ui.ts holds it and re-renders. Server
// text enters as a text child, never HTML.
import type { JSX } from 'preact'
import type { ExtChannelView, Playlist } from '../../../../shared/api-types'
import { LaterIcon, PlaylistAddIcon, PlusIcon, StarIcon } from './icons'
import type { FolderChoice } from './library-model'
import type { Tr } from './view'

/** Value of the "New folder…" choice in the folder picker (never a folder id: ids have no `_` prefix). */
export const NEW_FOLDER = '__new'
const INDENT = '\u00a0\u00a0\u00a0'

export interface NoticeState {
  text: string
  /** history entry the Undo button undoes (`null` = no Undo) */
  changeId: number | null
  kind: 'info' | 'error'
}

export interface NoticeProps {
  t: Tr
  /** `null` = no notice now (the place and the live regions stay) */
  notice: NoticeState | null
  /** the place keeps its height even without a notice (the card or the edit tree is shown below the header) */
  reserved: boolean
  on: {
    undo(e: MouseEvent): void
    /** pointer or focus on the notice: it stays until they leave */
    enter(e: Event): void
    leave(e: Event): void
  }
}

/**
 * The notice with Undo. It always sits in the same place (`notice-slot`), which never changes its height when a
 * notice comes or goes: the notice floats in it (and over what is below when it needs more room), so nothing under it
 * moves. Its two live regions are always in the page and only their text changes (a region inserted with its text
 * already in it is often not read): `status` for what happened, `alert` for a refusal or a failure.
 */
export function NoticeView({ t, notice, reserved, on }: NoticeProps): JSX.Element {
  const error = notice?.kind === 'error'
  return (
    <div class="notice-slot" data-part="notice-slot" data-reserved={reserved ? 'true' : undefined}>
      <div
        class="notice"
        data-part="notice"
        data-kind={notice?.kind}
        data-empty={notice ? undefined : 'true'}
        onPointerEnter={on.enter}
        onPointerLeave={on.leave}
        onFocusIn={on.enter}
        onFocusOut={on.leave}
      >
        <span class="notice-text" data-part="notice-text">
          <span role="status" aria-live="polite" aria-atomic="true">
            {notice && !error ? notice.text : ''}
          </span>
          <span role="alert" aria-live="assertive" aria-atomic="true">
            {notice && error ? notice.text : ''}
          </span>
        </span>
        {notice && notice.changeId !== null ? (
          <button type="button" class="notice-undo" data-part="notice-undo" onClick={on.undo}>
            {t('undo')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export function FolderOptions({ t, choices, withNew }: { t: Tr; choices: FolderChoice[]; withNew: boolean }): JSX.Element {
  return (
    <>
      <option value="">{t('no_folder')}</option>
      {choices.map((c) => (
        <option key={c.id} value={c.id}>
          {INDENT.repeat(Math.max(0, c.level - 1)) + c.name}
        </option>
      ))}
      {withNew ? <option value={NEW_FOLDER}>{t('new_folder')}</option> : null}
    </>
  )
}

export interface CardProps {
  t: Tr
  kind: 'channel' | 'video'
  /** the page's handle, shown while the channel is unknown */
  handle: string | null
  status: 'ready' | 'error'
  view: ExtChannelView | null
  /** one sentence when the card cannot act (Hermes closed, not paired) */
  note: string | null
  following: boolean
  choices: FolderChoice[]
  creating: { name: string; saving: boolean } | null
  later: 'idle' | 'saving' | 'done'
  playlists: { open: boolean; status: 'loading' | 'ready' | 'error'; items: Playlist[]; member: ReadonlySet<string>; adding: ReadonlySet<string> }
  on: {
    follow(e: MouseEvent): void
    star(e: MouseEvent): void
    folder(e: Event): void
    newName(e: Event): void
    newKey(e: KeyboardEvent): void
    create(e: MouseEvent): void
    cancel(e: MouseEvent): void
    later(e: MouseEvent): void
    playlists(e: MouseEvent): void
    pick(e: MouseEvent): void
  }
}

/** A channel the card can only offer to follow: unknown, or known as `ex`/`ignored` (not in the library). */
export function needsFollow(view: ExtChannelView | null): boolean {
  if (!view?.known || !view.channel) return true
  return view.channel.relation !== 'subscribed' && view.channel.relation !== 'followed'
}

function VideoActions({ p }: { p: CardProps }): JSX.Element {
  const pl = p.playlists
  return (
    <>
      <div class="card-actions">
        {/* a plain button: it saves, it does not toggle (a second click only says it is already there) */}
        <button type="button" class="chip" data-part="later" data-done={p.later === 'done' ? 'true' : undefined} disabled={p.later === 'saving'} onClick={p.on.later}>
          <LaterIcon />
          <span>{p.t('watch_later')}</span>
        </button>
        <button type="button" class="chip" data-part="playlist" aria-expanded={pl.open ? 'true' : 'false'} aria-controls="tube-card-playlists" onClick={p.on.playlists}>
          <PlaylistAddIcon />
          <span>{p.t('add_playlist')}</span>
        </button>
      </div>
      {pl.open ? (
        <div class="card-playlists" id="tube-card-playlists" data-part="playlists" role="group" aria-label={p.t('playlists_label')}>
          {pl.status === 'loading' ? <p class="card-hint">{p.t('playlists_loading')}</p> : null}
          {pl.status === 'error' ? (
            <p class="card-hint" role="alert">
              {p.t('playlists_error')}
            </p>
          ) : null}
          {pl.status === 'ready' && !pl.items.length ? (
            <p class="card-hint" data-part="playlists-empty">
              {p.t('playlists_empty')}
            </p>
          ) : null}
          {pl.status === 'ready'
            ? pl.items.map((item) => {
                const inIt = pl.member.has(item.id)
                return (
                  <button
                    type="button"
                    class="pl-item"
                    key={item.id}
                    data-playlist={item.id}
                    aria-label={inIt ? p.t('playlist_member', { name: item.name }) : undefined}
                    disabled={pl.adding.has(item.id)}
                    onClick={p.on.pick}
                  >
                    <span class="pl-name">{item.name}</span>
                    {inIt ? <span class="pl-check" aria-hidden="true">✓</span> : null}
                  </button>
                )
              })
            : null}
        </div>
      ) : null}
    </>
  )
}

export function CardView(p: CardProps): JSX.Element {
  const { t, view } = p
  const ch = view?.known ? view.channel : null
  const follow = p.status === 'ready' && needsFollow(view)
  const title = ch?.title || p.handle || t('card_label')
  const sub = p.status !== 'ready' ? null : follow ? t('card_unknown') : ch?.relation === 'subscribed' ? t('rel_subscribed') : t('rel_followed')
  return (
    <section class="card" data-part="card" aria-label={t('card_label')}>
      <div class="card-head">
        <span class="card-title" data-part="card-title">
          {title}
        </span>
        {p.status === 'ready' && !follow && ch ? (
          <button
            type="button"
            class="icon-btn star"
            data-part="card-star"
            aria-pressed={ch.favorite ? 'true' : 'false'}
            aria-label={t('star_label', { name: ch.title || ch.id })}
            title={t('star_label', { name: ch.title || ch.id })}
            onClick={p.on.star}
          >
            <StarIcon />
          </button>
        ) : null}
      </div>
      {p.note ? (
        <p class="card-hint" data-part="card-note" role="status">
          {p.note}
        </p>
      ) : (
        <>
          {sub ? <p class="card-sub">{sub}</p> : null}
          {follow ? (
            <>
              <button type="button" class="chip primary" data-part="follow" disabled={p.following} onClick={p.on.follow}>
                <PlusIcon />
                <span>{p.following ? t('following') : t('follow')}</span>
              </button>
              <p class="card-hint">{t('follow_hint')}</p>
            </>
          ) : ch ? (
            <div class="card-field">
              <label class="card-label" for="tube-card-folder">
                {t('folder_label')}
              </label>
              <select
                id="tube-card-folder"
                class="card-select"
                data-part="card-folder"
                aria-label={t('folder_label')}
                value={p.creating ? NEW_FOLDER : (ch.folder_id ?? '')}
                disabled={p.creating?.saving === true}
                onChange={p.on.folder}
              >
                <FolderOptions t={t} choices={p.choices} withNew />
              </select>
              {p.creating ? (
                <div class="new-folder" data-part="new-folder">
                  <input
                    type="text"
                    class="new-folder-name"
                    data-part="new-folder-name"
                    aria-label={t('new_folder_name')}
                    placeholder={t('new_folder_name')}
                    maxLength={200}
                    value={p.creating.name}
                    disabled={p.creating.saving}
                    onInput={p.on.newName}
                    onKeyDown={p.on.newKey}
                  />
                  <button type="button" class="chip primary" data-part="new-folder-create" disabled={p.creating.saving} onClick={p.on.create}>
                    {p.creating.saving ? t('saving') : t('create')}
                  </button>
                  <button type="button" class="chip" data-part="new-folder-cancel" disabled={p.creating.saving} onClick={p.on.cancel}>
                    {t('cancel')}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {p.kind === 'video' && p.status === 'ready' ? <VideoActions p={p} /> : null}
        </>
      )}
    </section>
  )
}
