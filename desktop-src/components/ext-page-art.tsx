// "Where to click" drawings of a Chromium browser's Extensions page, drawn inline (SVG, no image file, nothing served):
//   - `dev`: the page header with the Developer mode switch highlighted at the top right;
//   - `load`: the developer toolbar with Load unpacked highlighted, the folder dragged onto the dashed drop area;
//   - `reload`: the HermesTube card with the Reload button (a circular arrow) highlighted next to its switch.
// Colors come only from the app theme (light and dark); what to click is drawn in the app's accent, under a ring that
// pulses (still with `prefers-reduced-motion`). Labels follow the app language; "Developer mode" and "Load unpacked"
// are the chosen browser's own names (passed in by the caller). SVG text does not wrap, so each label gets its room
// from an estimate of its width: the header label is right-aligned, the boxes around it shrink, and a label still too
// long is squeezed to its room (`textLength`), never cut; the search placeholder alone is cut with an ellipsis.
import type { ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { CLASS_PREFIX, cx } from '../lib/style'
import { useSheet } from './sheet'

export type ArtKind = 'dev' | 'load' | 'reload'

export interface ExtPageArtProps {
  kind: ArtKind
  /** The browser's "Developer mode" label (dev, load). */
  dev?: string
  /** The browser's "Load unpacked" label (load). */
  load?: string
  /** The version on the HermesTube card (reload): the one the plugin ships. */
  version?: string | null
  /** `full`: up to ~480 px (setup steps); `small`: up to ~320 px (the update strip). */
  size?: 'full' | 'small'
}

/** Width of the drawings' coordinate space. */
export const ART_VIEW_W = 480

// average glyph width of the system UI font, in em (slightly generous, so an estimate errs on the roomy side)
const GLYPH_EM = 0.56

interface Fit {
  /** Width the label takes in the drawing. */
  w: number
  /** Set when the label had to be squeezed to `w` (becomes `textLength`). */
  fit?: number
}

const round = (n: number) => Math.round(n * 10) / 10

function fitText(text: string, px: number, max: number): Fit {
  const w = round(text.length * px * GLYPH_EM)
  return w <= max ? { w } : { w: max, fit: max }
}

function clipText(text: string, px: number, max: number): string {
  const room = Math.floor(max / (px * GLYPH_EM))
  return text.length <= room ? text : `${text.slice(0, Math.max(1, room - 1)).trimEnd()}…`
}

/** Header of the `dev` drawing: title, search box, the right-aligned Developer mode label and the ring around it. */
export function devLayout(dev: string, title: string, search: string) {
  const devFit = fitText(dev, 12, 192)
  const ringX = round(438 - devFit.w - 16)
  const searchW = Math.max(80, Math.min(140, round(ringX - 16 - 126)))
  return {
    title: { x: 46, ...fitText(title, 12, 72) },
    search: { x: 126, w: searchW },
    searchText: clipText(search, 11, searchW - 20),
    dev: { x: 438, ...devFit },
    ring: { x: ringX, w: round(472 - ringX) }
  }
}

export interface ArtButton {
  label: string
  x: number
  w: number
  text: Fit
}

/** Toolbar of the `load` drawing: Load unpacked first (ringed), then the others while they fit. */
export function loadLayout(load: string, pack: string, update: string, dev: string) {
  const buttons: ArtButton[] = []
  let x = 16
  for (const [i, label] of [load, pack, update].entries()) {
    const text = fitText(label, 11, i === 0 ? 196 : 160)
    const w = round(text.w + 24)
    if (i > 0 && x + w > 464) break
    buttons.push({ label, x: round(x), w, text })
    x += w + (i === 0 ? 10 : 8)
  }
  return {
    // room kept for the page title (the same as in the `dev` header)
    title: { x: 46, w: 72 },
    dev: { x: 438, ...fitText(dev, 12, 296) },
    buttons,
    ring: { x: 12, w: round(buttons[0].w + 8) }
  }
}

/** Buttons at the bottom of the `reload` card. */
export function reloadLayout(details: string, remove: string) {
  const a = fitText(details, 11, 70)
  const b = fitText(remove, 11, 70)
  const aw = round(a.w + 22)
  return {
    buttons: [
      { label: details, x: 74, w: aw, text: a },
      { label: remove, x: round(74 + aw + 8), w: round(b.w + 22), text: b }
    ] as ArtButton[]
  }
}

/** `textLength` props for a squeezed label. */
const squeeze = (f?: Fit) => (f?.fit ? { textLength: f.fit, lengthAdjust: 'spacingAndGlyphs' as const } : {})

// Shape helpers: the drawings are a few dozen shapes, and the bundle has a size budget (one call per shape instead of
// one JSX element with every attribute spelled out). `c` is the shape's kit class (without the prefix).
type Num = number
const rect = (c: string, x: Num, y: Num, w: Num, h: Num, rx: Num, more?: object) => (
  <rect className={cx(c)} x={x} y={y} width={w} height={h} rx={rx} {...more} />
)
const text = (c: string, x: Num, y: Num, s: string, f?: Fit, more?: object) => (
  <text className={cx(c)} x={x} y={y} {...squeeze(f)} {...more}>
    {s}
  </text>
)
const path = (c: string, d: string, more?: object) => <path className={cx(c)} d={d} {...more} />
const cursor = (x: Num, y: Num) =>
  path('xart-cur', `M${x} ${y}l0 18 5-4.5 3.5 7.5 3-1.4-3.5-7.4 6.5-.4z`, { 'data-part': 'ext-art-cursor' })
const RING = { 'data-part': 'ext-art-ring' }

/** The page header: menu, title, the Developer mode label (right-aligned) and its switch. */
const header = (title: string, titleFit: Fit, dev: string, devFit: Fit, on: boolean) => (
  <>
    <line className={cx('xart-ln')} x1={1} y1={44} x2={479} y2={44} />
    {path('xart-ico', 'M20 18h14M20 24h14M20 30h14')}
    {text('xart-tx', 46, 28, title, titleFit)}
    {text('xart-tx', 438, 28, dev, devFit, { textAnchor: 'end' })}
    {rect(on ? 'xart-on' : 'xart-off', 448, 18, 22, 12, 6)}
    <circle className={cx('xart-knob')} cx={on ? 464 : 454} cy={24} r={7} />
  </>
)

const buttons = (items: readonly ArtButton[], y: Num, h: Num, tx: Num, ty: Num) =>
  items.map((b) => (
    <g key={b.x}>
      {rect('xart-btn', b.x, y, b.w, h, 6)}
      {text('xart-btxt', round(b.x + tx), ty, b.label, b.text)}
    </g>
  ))

export function ExtPageArt({ kind, dev, load, version, size = 'full' }: ExtPageArtProps) {
  useArtStyles()
  const t = useT('onboarding')
  const devText = dev ?? t('pair.setup.browsers.generic.dev')
  const loadText = load ?? t('pair.setup.browsers.generic.load')
  const title = t('pair.setup.art.title')
  const folder = t('pair.setup.art.folder')
  const height = kind === 'dev' ? 150 : 170

  let label: string
  let body: ReactNode
  if (kind === 'dev') {
    const l = devLayout(devText, title, t('pair.setup.art.search'))
    label = t('pair.setup.art.dev_label', { dev: devText })
    body = (
      <>
        {header(title, l.title, devText, l.dev, false)}
        {rect('xart-btn', l.search.x, 12, l.search.w, 22, 11)}
        {text('xart-tm', 140, 27, l.searchText)}
        {rect('xart-ring xart-pulse', l.ring.x, 8, l.ring.w, 30, 15, RING)}
        {cursor(452, 30)}
        {rect('xart-bar', 24, 66, 200, 66, 8, { opacity: 0.35 })}
        {rect('xart-bar', 242, 66, 214, 66, 8, { opacity: 0.35 })}
      </>
    )
  } else if (kind === 'load') {
    const l = loadLayout(loadText, t('pair.setup.art.pack'), t('pair.setup.art.update'), devText)
    label = t('pair.setup.art.load_label', { folder, load: loadText })
    body = (
      <>
        {header(title, fitText(title, 12, l.title.w), devText, l.dev, true)}
        {buttons(l.buttons, 54, 26, 12, 71)}
        {rect('xart-ring', l.ring.x, 50, l.ring.w, 34, 9, RING)}
        {rect('xart-drop xart-pulse', 16, 92, 448, 68, 10, { 'data-part': 'ext-art-drop' })}
        {path('xart-fold', 'M222 102h14l4 5h22a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3h-40a3 3 0 0 1-3-3z')}
        {text('xart-tm xart-strong', 243, 149, folder, fitText(folder, 11, 200), { textAnchor: 'middle' })}
        {cursor(256, 120)}
      </>
    )
  } else {
    const l = reloadLayout(t('pair.setup.art.details'), t('pair.setup.art.remove'))
    label = t('pair.setup.art.reload_label')
    body = (
      <>
        {rect('xart-pg', 60, 14, 300, 142, 10)}
        {rect('xart-app', 76, 30, 36, 36, 8)}
        {path('xart-play', 'M89 40l12 8-12 8z')}
        {text('xart-tx', 124, 44, 'HermesTube')}
        {version ? text('xart-tm', 214, 44, version, fitText(version, 11, 120)) : null}
        {rect('xart-bar', 124, 54, 200, 7, 3.5, { opacity: 0.7 })}
        {rect('xart-bar', 124, 67, 150, 7, 3.5, { opacity: 0.7 })}
        {text('xart-tm', 124, 94, 'ID: jbgf…kjocd')}
        <line className={cx('xart-ln')} x1={60} y1={112} x2={360} y2={112} />
        {buttons(l.buttons, 122, 24, 11, 138)}
        {path('xart-ico', 'M297 128.5a6.5 6.5 0 1 0 2 4.7M297 124.5v4.5h-4.5')}
        <circle className={cx('xart-ring xart-pulse')} {...RING} cx={292} cy={134} r={14} />
        {rect('xart-on', 318, 128, 26, 13, 6.5)}
        <circle className={cx('xart-knob')} cx={337} cy={134.5} r={7.5} />
        {cursor(296, 140)}
      </>
    )
  }

  return (
    <svg
      className={cx('xart')}
      data-part="ext-art"
      data-art={kind}
      data-size={size}
      viewBox={`0 0 ${ART_VIEW_W} ${height}`}
      role="img"
      aria-label={label}
      focusable="false"
    >
      {rect('xart-pg', 1, 1, 478, height - 2, 10)}
      {body}
    </svg>
  )
}

// ------------------------------------------------------------------ stylesheet (mounted while a drawing is on screen)

export const ART_STYLE_ATTR = `data-${CLASS_PREFIX}ext-art`

// one line per rule (the bundle has a size budget); theme variables only
export const ART_CSS = `
.PFX_xart { display: block; width: 100%; max-width: 480px; height: auto; margin-top: var(--PFX_s2); font-family: system-ui, -apple-system, sans-serif; }
.PFX_xart[data-size='small'] { max-width: 320px; }
.PFX_xart-pg { fill: var(--ui-bg-editor); stroke: var(--ui-stroke-secondary); }
.PFX_xart-ln, .PFX_xart-btn { fill: none; stroke: var(--ui-stroke-secondary); }
.PFX_xart-bar, .PFX_xart-off { fill: var(--ui-stroke-secondary); }
.PFX_xart-tx { fill: var(--ui-text-primary); font-size: 12px; font-weight: 500; }
.PFX_xart-tm { fill: var(--ui-text-secondary); font-size: 11px; }
.PFX_xart-strong { fill: var(--ui-text-primary); font-weight: 600; }
.PFX_xart-btxt { fill: var(--ui-accent); font-size: 11px; font-weight: 500; }
.PFX_xart-on { fill: var(--ui-accent); }
.PFX_xart-knob { fill: var(--ui-bg-editor); stroke: var(--ui-stroke-secondary); }
.PFX_xart-ico { fill: none; stroke: var(--ui-text-primary); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.PFX_xart-fold { fill: var(--ui-yellow); stroke: color-mix(in srgb, var(--ui-yellow) 70%, var(--ui-text-primary)); }
.PFX_xart-app { fill: var(--ui-red); }
.PFX_xart-play { fill: var(--ui-bg-editor); }
.PFX_xart-cur { fill: var(--ui-bg-editor); stroke: var(--ui-text-primary); stroke-width: 1.2; stroke-linejoin: round; }
.PFX_xart-ring { fill: none; stroke: var(--ui-accent); stroke-width: 2.5; }
.PFX_xart-drop { fill: none; stroke: var(--ui-accent); stroke-width: 1.6; stroke-dasharray: 6 5; }
.PFX_xart-pulse { animation: PFX_xart-pulse 1.6s ease-in-out infinite; }
@keyframes PFX_xart-pulse { 0%, 100% { opacity: 0.35; stroke-width: 2.5; } 50% { opacity: 1; stroke-width: 4; } }
.PFX_xart-drop.PFX_xart-pulse { animation-name: PFX_xart-fade; }
@keyframes PFX_xart-fade { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .PFX_xart-pulse { animation: none; opacity: 1; }
}
`

/** Mounts the drawings' sheet while any drawing is on screen (one per document). */
const useArtStyles = (): void => useSheet(ART_STYLE_ATTR, ART_CSS)
