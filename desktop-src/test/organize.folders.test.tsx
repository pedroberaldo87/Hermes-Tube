// Organize with Hermes: a suggested path like "Tech/AI" creates every missing folder on the way (Tech, then AI
// inside it). The summary and the group say what will really happen: the path and how many folders are created.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, ChannelRow, Folder, Suggestion } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { OrganizeDialog } from '../dialogs/organize'
import { foldersToCreate, groupItems, mergeSuggestions } from '../dialogs/organize/model'
import { setPluginContext } from '../lib/ctx'
import { interpolate } from '../lib/i18n'
import { registerLocales } from './locales'
import enJson from '../locales/en/organize.json'
import ptJson from '../locales/pt-BR/organize.json'
import { flush, render } from './render'
import { createMockCtx, rpcError, sdkMock } from './sdk-mock'

type Tree = { [k: string]: Tree | string }

function pick(tree: Tree, key: string): string {
  let node: Tree | string = tree
  for (const part of key.split('.')) node = (node as Tree)[part]
  if (typeof node !== 'string') throw new Error(`no text for key: ${key}`)
  return node
}

const en = (key: string, vars?: Record<string, string | number>) => interpolate(pick(enJson as unknown as Tree, key), vars)
const pt = (key: string, vars?: Record<string, string | number>) => interpolate(pick(ptJson as unknown as Tree, key), vars)

const NOW_S = 1_762_700_000

function channel(id: string, title: string): Channel {
  return {
    id,
    title,
    relation: 'subscribed',
    source: 'extension',
    added_at: NOW_S,
    handle: null,
    thumb: null,
    url: null,
    folder_id: null,
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: null,
    videos_per_week: null,
    shorts_ratio: null,
    ai_note: null,
    tag_ids: []
  }
}

const NOUS = channel('UCsBjURrPoezykLs9EqgamOA', 'Nous Research')
const VERI = channel('UCHnyfMqiRRG1u-2MsSQLbXA', 'Veritasium')
const KURZ = channel('UCsXVk37bltHxD1rDPwtNM8Q', 'Kurzgesagt')

function sug(id: string, c: Channel, folder: string, newFolder: boolean): Suggestion {
  return {
    id,
    kind: 'organize',
    status: 'pending',
    payload: { channel_id: c.id, channel_title: c.title, folder, new_folder: newFolder, tags: [], confidence: 0.9, why: 'fits' },
    created_at: NOW_S,
    channel_id: c.id,
    model: 'claude-haiku-5-5',
    decided_at: null
  }
}

const folder = (id: string, name: string, parent_id: string | null = null): Folder => ({ id, name, parent_id, color: null, sort: 0 })

function backend(folders: Folder[], suggestions: Suggestion[]) {
  const routes: Record<string, () => unknown> = {
    'GET /channels': () => ({ items: [NOUS, VERI, KURZ].map((c): ChannelRow => ({ channel: c, new_count: 0, watched_90d: null })), total: 3 }),
    'GET /suggestions': () => ({ items: suggestions }),
    'GET /jobs': () => ({ items: [] }),
    'GET /folders': () => ({ items: folders }),
    'GET /changes': () => ({ items: [] })
  }
  sdkMock.restHandler = (path, opts) => {
    const key = `${String(opts?.method ?? 'GET')} ${path.split('?')[0]}`
    const route = routes[key]
    if (!route) return { ok: false, error: { code: 'not_found', message: `no route ${key}` } }
    return Promise.resolve({ ok: true, data: route() })
  }
  sdkMock.requestHandler = (method) => {
    if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
    if (method === rpcMethod('organize.run')) return { ok: true, data: { job: { id: 'job_1', kind: 'organize', status: 'queued', created_at: NOW_S, updated_at: NOW_S, progress: null, result: null, error: null } } }
    throw rpcError(-32601, `unknown method ${method}`)
  }
}

async function open(folders: Folder[], suggestions: Suggestion[]) {
  backend(folders, suggestions)
  const v = render(<OrganizeDialog onClose={vi.fn()} />)
  await flush(15)
  return v
}

const $ = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const groupOf = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLElement>('[data-part="sgroup"]')].find((g) => (g.querySelector('h3')?.textContent ?? '').includes(name)) ?? null

beforeEach(() => {
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
})

describe('folders a suggestion creates', () => {
  it('model: every missing level of the path, once, in order; existing levels are reused', () => {
    const items = mergeSuggestions([], [sug('s1', NOUS, 'Tech/AI', true), sug('s2', VERI, 'Science', true), sug('s3', KURZ, 'tech/ai', true)], () => false, true)
    const groups = groupItems(items)
    const none = foldersToCreate(groups, [])
    expect(none.byGroup.get(groups[0].key)).toEqual(['Tech', 'Tech/AI'])
    expect(none.all).toEqual(['Tech', 'Tech/AI', 'Science'])
    const withTech = foldersToCreate(groups, ['Tech', 'Music'])
    expect(withTech.byGroup.get(groups[0].key)).toEqual(['Tech/AI'])
    expect(withTech.all).toEqual(['Tech/AI', 'Science'])
  })

  it('"Tech/AI" with no "Tech" yet: the summary counts 2 new folders and the group names both', async () => {
    const v = await open([folder('f_sci', 'Science')], [sug('s1', NOUS, 'Tech/AI', true), sug('s2', VERI, 'Science', false)])
    const summary = $(v.container, '[data-part="organize-summary"]')?.textContent ?? ''
    expect(summary).toContain(en('review.new_folders_other', { count: '2' }))
    const group = groupOf(v.container, 'Tech/AI')!
    expect($(group, '[data-part="organize-new-folder"]')?.textContent).toContain(en('group.new_many', { count: '2', paths: 'Tech, Tech/AI' }))
    expect($(groupOf(v.container, 'Science')!, '[data-part="organize-new-folder"]')).toBeNull()
  })

  it('"Tech/AI" when "Tech" already exists: 1 new folder', async () => {
    const v = await open([folder('f_tech', 'Tech')], [sug('s1', NOUS, 'Tech/AI', true)])
    const summary = $(v.container, '[data-part="organize-summary"]')?.textContent ?? ''
    expect(summary).toContain(en('review.new_folders_one', { count: '1' }))
    expect($(groupOf(v.container, 'Tech/AI')!, '[data-part="organize-new-folder"]')?.textContent).toContain(en('group.new'))
  })

  it('model: an existing folder that differs only in accents, case, width or invisible marks is reused, as the server does', () => {
    const items = mergeSuggestions(
      [],
      [sug('s1', NOUS, 'Tecnologia/IA', true), sug('s2', VERI, 'Música/Rock', true), sug('s3', KURZ, 'Straße/Ｆｉｌｍ/Noir', true)],
      () => false,
      true
    )
    const groups = groupItems(items)
    const out = foldersToCreate(groups, ['tecnología', 'Musica', 'STRASSE', 'Strasse/Fi\u200blm'])
    expect(out.all).toEqual(['Tecnologia/IA', 'Música/Rock', 'Straße/Ｆｉｌｍ/Noir'])
  })

  it('model: marks the server keeps (a Devanagari vowel sign) still tell two names apart', () => {
    const groups = groupItems(mergeSuggestions([], [sug('s1', NOUS, 'कुछ/Rock', true)], () => false, true))
    expect(foldersToCreate(groups, ['कछ']).all).toEqual(['कुछ', 'कुछ/Rock'])
  })

  it('"Tecnologia/IA" when "tecnología" already exists: the summary counts 1 new folder', async () => {
    const v = await open([folder('f_tec', 'tecnología')], [sug('s1', NOUS, 'Tecnologia/IA', true)])
    const summary = $(v.container, '[data-part="organize-summary"]')?.textContent ?? ''
    expect(summary).toContain(en('review.new_folders_one', { count: '1' }))
    expect($(groupOf(v.container, 'Tecnologia/IA')!, '[data-part="organize-new-folder"]')?.textContent).toContain(en('group.new'))
  })

  it('EN = PT-BR for the new text', () => {
    expect(pt('group.new_many', { count: 2, paths: 'Tech, Tech/AI' })).toContain('Tech, Tech/AI')
    expect(en('group.new_many', { count: 2, paths: 'x' })).toContain('2')
  })
})
