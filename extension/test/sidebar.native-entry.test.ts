// YouTube's own entries stay where YouTube put them. The HermesTube section is added next to them (right above the
// Subscriptions section, or right after the first section when YouTube lists Subscriptions far down the guide) and
// the mini-guide icon goes after Subscriptions: no native entry, "Subscriptions" included, is removed, hidden,
// restyled or reordered, on mount nor after YouTube redraws the guide.
import { afterEach, describe, expect, it } from 'vitest'
import type { ExtState } from '../../shared/api-types'
import { createSidebarModule } from '../src/content/sidebar/index'
import type { ContentContext } from '../src/lib/content'
import { t } from '../src/lib/i18n'
import { EXT_STATE_EXAMPLE } from './contract-examples'

const entry = (href: string, title: string, avatar = false) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"${avatar ? ' hidden=""' : ''}></yt-icon><yt-img-shadow${avatar ? '' : ' hidden=""'}></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`
const section = (id: string, title: string | null, items: string) =>
  `<ytd-guide-section-renderer data-test="${id}"><h3${title ? '' : ' hidden=""'}><yt-formatted-string id="guide-section-title">${title ?? ''}</yt-formatted-string></h3><div id="items">${items}</div></ytd-guide-section-renderer>`
const mini = (href: string, title: string) => `<ytd-mini-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><span class="title">${title}</span></a></ytd-mini-guide-entry-renderer>`
const page = (sections: string) =>
  `<ytd-app guide-persistent-and-visible=""><tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">${sections}</div></ytd-guide-renderer></div></tp-yt-app-drawer>` +
  `<ytd-mini-guide-renderer mini-guide-visible=""><div id="items">${mini('/', 'Início') + mini('/shorts/', 'Shorts') + mini('/feed/subscriptions', 'Inscrições') + mini('/feed/you', 'Você')}</div></ytd-mini-guide-renderer></ytd-app>`

const LAYOUTS: Record<string, string> = {
  // the usual signed-in guide: "Subscriptions" in the first section, then the section with the channels
  'Subscriptions near the top': page(
    section('home', null, entry('/', 'Início') + entry('/shorts/', 'Shorts') + entry('/feed/subscriptions', 'Inscrições')) +
      section('you', null, entry('/feed/you', 'Você') + entry('/feed/history', 'Histórico')) +
      section('subs', 'Inscrições', entry('/@veritasium', 'Veritasium', true) + entry('/@kurzgesagt', 'Kurzgesagt', true) + entry('/feed/channels', 'Todas as inscrições')) +
      section('explore', 'Explorar', entry('/feed/storefront', 'Filmes'))
  ),
  // seen on a real signed-in account: "Subscriptions" moved by YouTube into its own section, far down the guide
  'Subscriptions far down the guide': page(
    section('home', null, entry('/', 'Início') + entry('/shorts/', 'Shorts')) +
      section('you', null, entry('/feed/you', 'Você') + entry('/feed/history', 'Histórico')) +
      section('more', 'Mais do YouTube', entry('/premium', 'YouTube Premium')) +
      section('explore', 'Explorar', entry('/feed/storefront', 'Filmes')) +
      section('subs', 'Inscrições', entry('/feed/subscriptions', 'Inscrições') + entry('/@NousResearch', 'Nous Research', true))
  )
}

const state: ExtState = {
  ...EXT_STATE_EXAMPLE,
  new_total: 5,
  tabs: [
    { tab_id: 'all-new', name: 'Tudo novo', count: 5, icon: null },
    { tab_id: 'favorites', name: 'Favoritos', count: 2, icon: null }
  ],
  folders: [
    { folder_id: 'f1', name: 'Science', count: 2, parent_id: null },
    { folder_id: 'f2', name: 'Tech', count: 3, parent_id: null },
    { folder_id: 'f3', name: 'AI', count: 0, parent_id: null }
  ]
}

const ctx = (): ContentContext => ({
  url: new URL('https://www.youtube.com/'),
  state,
  send: (async () => ({ ok: true, data: null })) as unknown as ContentContext['send'],
  t,
  onState: () => () => undefined
})

const NATIVE = 'ytd-guide-section-renderer, ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, h3'
/** Every native element of the guide with what makes it visible and where it is. */
const snapshot = () =>
  [...document.querySelectorAll(NATIVE)].map((el) => ({
    el,
    tag: el.tagName,
    title: el.getAttribute('title') ?? el.querySelector('[title]')?.getAttribute('title') ?? el.getAttribute('data-test') ?? '',
    hidden: el.getAttribute('hidden'),
    style: el.getAttribute('style'),
    connected: el.isConnected
  }))
const subscriptionsEntries = () => [...document.querySelectorAll('a[href="/feed/subscriptions"]')].filter((a) => a.isConnected)

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('native "Subscriptions" stays', () => {
  for (const [name, html] of Object.entries(LAYOUTS)) {
    it(`${name}: no native entry removed, hidden, restyled or reordered; the section is only added next to them`, async () => {
      document.body.innerHTML = html
      const before = snapshot()
      const subsBefore = subscriptionsEntries().length
      expect(subsBefore).toBe(2) // guide + mini-guide
      const mod = createSidebarModule()
      await mod.start(ctx())
      await settle()
      expect(document.querySelectorAll('tube-guide-section')).toHaveLength(1)
      expect(document.querySelectorAll('tube-guide-mini')).toHaveLength(1)
      expect(snapshot()).toEqual(before)
      expect(subscriptionsEntries()).toHaveLength(subsBefore)

      // YouTube redraws the guide: the section comes back, the native entries are still all there
      const subs = document.querySelector('[data-test="subs"]')!
      subs.replaceWith(subs.cloneNode(true))
      await settle()
      expect(document.querySelectorAll('tube-guide-section')).toHaveLength(1)
      expect(subscriptionsEntries()).toHaveLength(subsBefore)
      expect(snapshot().map(({ tag, title, hidden, style }) => ({ tag, title, hidden, style }))).toEqual(
        before.map(({ tag, title, hidden, style }) => ({ tag, title, hidden, style }))
      )
      mod.stop()
    })
  }
})
