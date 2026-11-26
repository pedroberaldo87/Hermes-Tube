// content/sidebar — pure view of the bar's edit mode: every folder in tree order, each with its channels behind a
// disclosure, and a "No folder" group. Folders and channels can be dragged (rows are `draggable`); every action also
// has a button: star, move up, move down (folders), "Move to…" (channels). One set of delegated handlers on the list
// (library-ui.ts): `data-edit` names the row (`f:<id>`, `c:<id>`, `none`), `data-act` the control.
import type { JSX } from 'preact'
import type { Language } from '../../lib/i18n'
import { FolderOptions } from './card'
import { DownIcon, FolderIcon, GripIcon, StarIcon, UpIcon } from './icons'
import type { EditFolderNode, EditTree, FolderChoice, LibChannel } from './library-model'
import { type Tr, plural } from './view'

export interface EditProps {
  t: Tr
  lang: Language
  status: 'loading' | 'ready' | 'error'
  tree: EditTree | null
  choices: FolderChoice[]
  /** rows whose channels are shown (`f:<id>`, or `none` for the "No folder" group) */
  open: ReadonlySet<string>
  /** channel whose "Move to…" picker is open */
  moving: string | null
  /** row being dragged (its key) */
  dragging: string | null
  on: {
    click(e: MouseEvent): void
    change(e: Event): void
    keydown(e: KeyboardEvent): void
    dragstart(e: DragEvent): void
    dragover(e: DragEvent): void
    drop(e: DragEvent): void
    dragend(e: DragEvent): void
  }
}

function ChannelRow({ c, p }: { c: LibChannel; p: EditProps }): JSX.Element {
  const key = `c:${c.id}`
  return (
    <li class="edit-item" data-edit={key} draggable={true} data-dragging={p.dragging === key ? 'true' : undefined}>
      <div class="edit-row ch">
        <span class="grip" aria-hidden="true">
          <GripIcon />
        </span>
        <span class="edit-name">{c.title}</span>
        <button type="button" class="icon-btn star" data-act="star" aria-pressed={c.favorite ? 'true' : 'false'} aria-label={p.t('star_label', { name: c.title })} title={p.t('star_label', { name: c.title })}>
          <StarIcon />
        </button>
        {p.moving === c.id ? (
          <select class="move-select" data-act="move-select" aria-label={p.t('move_to_label', { name: c.title })} value={c.folder_id ?? ''}>
            <FolderOptions t={p.t} choices={p.choices} withNew={false} />
          </select>
        ) : (
          <button type="button" class="mini-btn" data-act="move" aria-label={p.t('move_to_label', { name: c.title })}>
            {p.t('move_to')}
          </button>
        )}
      </div>
    </li>
  )
}

function Disclosure({ p, id, name, count }: { p: EditProps; id: string; name: string; count: number }): JSX.Element {
  const label = plural(p.t, p.lang, 'channels', count)
  return (
    <button type="button" class="mini-btn count-btn" data-act="open" aria-expanded={p.open.has(id) ? 'true' : 'false'} aria-label={`${name}, ${label}`} title={label}>
      {String(count)}
    </button>
  )
}

function FolderRow({ n, p }: { n: EditFolderNode; p: EditProps }): JSX.Element {
  const f = n.folder
  const key = `f:${f.id}`
  const open = p.open.has(key)
  return (
    <li class="edit-item" data-edit={key} draggable={true} data-dragging={p.dragging === key ? 'true' : undefined}>
      <div class="edit-row" style={{ '--indent': `${(n.level - 1) * 14}px` }}>
        <span class="grip" aria-hidden="true">
          <GripIcon />
        </span>
        <span class="edit-icon" aria-hidden="true">
          <FolderIcon />
        </span>
        <span class="edit-name">{f.name}</span>
        <Disclosure p={p} id={key} name={f.name} count={n.channels.length} />
        <button type="button" class="icon-btn star" data-act="star" aria-pressed={f.favorite ? 'true' : 'false'} aria-label={p.t('star_label', { name: f.name })} title={p.t('star_label', { name: f.name })}>
          <StarIcon />
        </button>
        <button type="button" class="icon-btn" data-act="up" aria-label={p.t('move_up', { name: f.name })} title={p.t('move_up', { name: f.name })} disabled={n.index === 0}>
          <UpIcon />
        </button>
        <button type="button" class="icon-btn" data-act="down" aria-label={p.t('move_down', { name: f.name })} title={p.t('move_down', { name: f.name })} disabled={n.index >= n.siblings - 1}>
          <DownIcon />
        </button>
      </div>
      {open && n.channels.length ? (
        <ul class="edit-sub chans" style={{ '--indent': `${n.level * 14}px` }}>
          {n.channels.map((c) => (
            <ChannelRow key={c.id} c={c} p={p} />
          ))}
        </ul>
      ) : null}
      {n.children.length ? (
        <ul class="edit-sub">
          {n.children.map((c) => (
            <FolderRow key={c.folder.id} n={c} p={p} />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function EditView(p: EditProps): JSX.Element {
  const tree = p.tree
  return (
    <div class="edit" data-part="edit-body">
      <p class="edit-hint">{p.t('edit_hint')}</p>
      {p.status !== 'ready' || !tree ? (
        <p class="note" data-part="edit-status" role={p.status === 'error' ? 'alert' : 'status'}>
          {p.t(p.status === 'error' ? 'edit_error' : 'edit_loading')}
        </p>
      ) : (
        <ul
          class="edit-tree"
          data-part="edit-tree"
          aria-label={p.t('edit_title')}
          onClick={p.on.click}
          onChange={p.on.change}
          onKeyDown={p.on.keydown}
          onDragStart={p.on.dragstart}
          onDragOver={p.on.dragover}
          onDrop={p.on.drop}
          onDragEnd={p.on.dragend}
        >
          {tree.roots.map((n) => (
            <FolderRow key={n.folder.id} n={n} p={p} />
          ))}
          <li class="edit-item" data-edit="none">
            <div class="edit-row">
              <span class="grip" aria-hidden="true" />
              <span class="edit-icon" aria-hidden="true">
                <FolderIcon />
              </span>
              <span class="edit-name">{p.t('no_folder')}</span>
              <Disclosure p={p} id="none" name={p.t('no_folder')} count={tree.unfiled.length} />
            </div>
            {p.open.has('none') && tree.unfiled.length ? (
              <ul class="edit-sub chans" style={{ '--indent': '14px' }}>
                {tree.unfiled.map((c) => (
                  <ChannelRow key={c.id} c={c} p={p} />
                ))}
              </ul>
            ) : null}
          </li>
        </ul>
      )}
    </div>
  )
}
