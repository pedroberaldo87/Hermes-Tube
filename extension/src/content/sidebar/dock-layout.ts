// content/sidebar — the right-hand dock: every selector it reads from YouTube's page and every measure it uses, in one
// place. The dock is an own element fixed to the right edge, over the page: it never moves, resizes or restyles anything
// of YouTube. All it reads is this: whether the page is a video page (the address), whether something is in full screen
// (the browser's `fullscreenElement` or YouTube's own `fullscreen` flag on the watch page), the masthead's bottom edge
// and the player's box (to keep the collapsed tab off the player and off its controls).
//
// What jsdom cannot show (there is no layout) and a real Chrome must: home, video page, theater mode, full screen,
// a narrow window, light and dark theme. The pure `handleTop` below is what decides where the tab goes; the e2e
// checks the result on the real page.

/** Own element (custom tag: nothing of YouTube's CSS matches it). */
export const DOCK_TAG = 'tube-dock'

export const DOCK = {
  /** open width (px); narrower windows keep `minGap` of the page visible */
  width: 360,
  minGap: 48,
  /** collapsed tab: thin, on the very edge */
  handleW: 24,
  handleH: 72,
  /** distance from the window edges and from the player */
  gap: 8,
  /** above YouTube's page and masthead (2020), below its own pop-ups and dialogs (2200+) */
  z: 2185
} as const

/** YouTube's selectors the dock reads (never writes). */
export const YT = {
  masthead: '#masthead-container',
  /** the player box: `#movie_player` is the HTML5 player (YouTube moves the same element into the miniplayer, so the
   *  miniplayer at the bottom right counts too); `ytd-player` wraps it on older layouts */
  player: '#movie_player, ytd-player#ytd-player',
  /** the watch page element; `fullscreen` and `theater` are its own attributes */
  watch: 'ytd-watch-flexy',
  watchAttrs: ['fullscreen', 'theater']
} as const

/** Pages where the video is the point: the dock starts collapsed there. */
export function isVideoPage(url: URL): boolean {
  const p = url.pathname
  return p === '/watch' || p.startsWith('/shorts/') || p.startsWith('/live/')
}

/** Full screen: the browser's (the player or any element) or YouTube's own flag on the watch page. */
export function isFullscreen(doc: Document): boolean {
  if (doc.fullscreenElement) return true
  const watch = doc.querySelector(YT.watch)
  return Boolean(watch?.hasAttribute('fullscreen'))
}

export interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/** The player's box on screen; `null` when there is none or it has no size (hidden, jsdom). */
export function playerBox(doc: Document): Box | null {
  const el = doc.querySelector(YT.player)
  const r = el?.getBoundingClientRect()
  if (!r || r.width <= 0 || r.height <= 0) return null
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
}

export function mastheadBottom(doc: Document): number {
  const r = doc.querySelector(YT.masthead)?.getBoundingClientRect()
  return r && r.bottom > 0 && r.bottom < 200 ? r.bottom : 56
}

/**
 * Top of the collapsed tab (px from the top of the window). Mid-height on the edge when that does not touch the player;
 * when the player reaches the right edge there (theater mode, narrow window): below the player if there is room, else
 * above it, else in the top corner under the masthead, which is away from the controls at the bottom of the player.
 */
export function handleTop(view: { width: number; height: number }, masthead: number, player: Box | null): number {
  const h = DOCK.handleH
  const min = Math.round(masthead + DOCK.gap)
  const max = Math.max(min, Math.round(view.height - h - DOCK.gap))
  const mid = Math.min(max, Math.max(min, Math.round(view.height / 2 - h / 2)))
  if (!player) return mid
  const reachesEdge = player.right > view.width - DOCK.handleW - DOCK.gap
  const overlaps = (top: number) => reachesEdge && top < player.bottom + DOCK.gap && top + h > player.top - DOCK.gap
  if (!overlaps(mid)) return mid
  const below = Math.round(player.bottom + DOCK.gap)
  if (below <= max) return below
  const above = Math.round(player.top - DOCK.gap - h)
  if (above >= min) return above
  return min
}

/** Open width: `DOCK.width`, leaving at least `minGap` of the page visible in a narrow window. */
export function dockWidth(viewWidth: number): number {
  return Math.max(240, Math.min(DOCK.width, Math.round(viewWidth - DOCK.minGap)))
}
