// content/sidebar — which channel the current page belongs to, only when that is certain.
//
// - A channel page: `/channel/UC…` gives the id, `/@handle` gives the handle (the server accepts either). Legacy
//   `/c/name` and `/user/name` addresses do not say which channel they are: no answer.
// - A video page (`/watch?v=…`): the owner link YouTube draws for that video, but only once the page really shows that
//   video (`ytd-watch-flexy[video-id]` matches the address; during a SPA switch the old DOM lingers). Without it, the
//   inline player response of the page as it was loaded, only when it describes the same video.
// - Anything else (home, search, Shorts, a video whose owner is not drawn yet): `null`, and the card does not show.
// Reads only addresses and page data the extension already reads elsewhere; never YouTube's buttons.
import { inlineOwnerOf } from '../tracker'

export interface PageChannel {
  /** what the server is asked with: the `UC…` id, or the `@handle` when that is all the page says */
  ref: string
  channelId: string | null
  handle: string | null
  /** the page's video (video pages only) */
  videoId: string | null
  kind: 'channel' | 'video'
}

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/
const HANDLE = /^@[\p{L}\p{N}_.\-·]{1,100}$/u
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

/** `/channel/UC…` or `/@handle` (with any tab after it), as found in an address or a link. */
export function channelFromPath(pathname: string): { channelId: string | null; handle: string | null } | null {
  const parts = pathname.split('/')
  if (parts[1] === 'channel' && parts[2] && CHANNEL_ID.test(parts[2])) return { channelId: parts[2], handle: null }
  const first = parts[1] ? decode(parts[1]) : null
  if (first && HANDLE.test(first)) return { channelId: null, handle: first }
  return null
}

function fromHref(href: string | null, base: URL): { channelId: string | null; handle: string | null } | null {
  if (!href) return null
  try {
    const u = new URL(href, base)
    if (u.hostname !== 'www.youtube.com') return null
    return channelFromPath(u.pathname)
  } catch {
    return null
  }
}

function make(kind: PageChannel['kind'], ch: { channelId: string | null; handle: string | null }, videoId: string | null): PageChannel {
  return { kind, ref: ch.channelId ?? ch.handle!, channelId: ch.channelId, handle: ch.handle, videoId }
}

/** The page's channel when it is certain; otherwise `null`. */
export function pageChannel(url: URL, doc: Document): PageChannel | null {
  if (url.protocol !== 'https:' || url.hostname !== 'www.youtube.com') return null
  if (url.pathname === '/watch') {
    const v = url.searchParams.get('v')
    if (!v || !VIDEO_ID.test(v)) return null
    const flexy = doc.querySelector('ytd-watch-flexy')
    const shown = flexy?.getAttribute('video-id')
    if (flexy && shown) {
      if (shown !== v) return null // the old video is still drawn
      const links = Array.from(flexy.querySelectorAll<HTMLAnchorElement>('ytd-video-owner-renderer a[href]'))
      // the id beats the handle when both are drawn
      for (const a of links) {
        const ch = fromHref(a.getAttribute('href'), url)
        if (ch?.channelId) return make('video', ch, v)
      }
      for (const a of links) {
        const ch = fromHref(a.getAttribute('href'), url)
        if (ch) return make('video', ch, v)
      }
    }
    const owner = inlineOwnerOf(doc, v)
    return owner ? make('video', { channelId: owner, handle: null }, v) : null
  }
  const ch = channelFromPath(url.pathname)
  return ch ? make('channel', ch, null) : null
}

export const samePageChannel = (a: PageChannel | null, b: PageChannel | null): boolean =>
  a === b || (a !== null && b !== null && a.ref === b.ref && a.videoId === b.videoId && a.kind === b.kind)
