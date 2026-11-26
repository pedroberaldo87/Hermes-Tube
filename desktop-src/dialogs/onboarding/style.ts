// Welcome dialog stylesheet. This area does not own desktop-src/styles/, so the dialog's own CSS lives here, with
// the SAME rules as the kit sheets: only prefixed classes (`PFX_`, swapped by `resolveCss`), only theme variables,
// container-based responsiveness, motion off with `prefers-reduced-motion`. Mounted once per document (ref-counted)
// in a <style data-<prefix>onboarding>, removed when the last Welcome dialog unmounts.
//
// What it does: the "Connect the browser extension" step fits a 1280×720 window without scrolling —
//   - the dialog body may grow up to the app's own dialog limit (85% of the window minus header and padding),
//     so the kit's 62vh cap and its edge shadow never hide the code or "Waiting for the extension…";
//   - two columns once the dialog is wide enough (setup on the left; code, expiry and the live wait on the right),
//     one compact column otherwise;
//   - smaller code boxes (still easy to read out loud);
//   - "Or do it by hand" is a disclosure, closed unless it is the way forward.
import { useSheet } from '../../components/sheet'
import { CLASS_PREFIX } from '../../lib/style'

export const ONBOARDING_STYLE_ATTR = `data-${CLASS_PREFIX}onboarding`

export const ONBOARDING_CSS = `
/* ------------------------------------------------ the dialog body: up to the app's own dialog limit */

.PFX_obdialog .PFX_dialog-body {
  max-height: min(calc(85vh - 5rem), 760px);
}

/* ------------------------------------------------ pairing step: one column, or two when there is room */

.PFX_obpair {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s4);
  min-width: 0;
}

.PFX_obpair-side,
.PFX_obpair-main {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s3);
  min-width: 0;
}

@container PFX_dialog (min-width: 820px) {
  .PFX_obpair[data-columns='2'] {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    align-items: start;
    column-gap: var(--PFX_s5);
  }

  .PFX_obpair[data-columns='2'] .PFX_obpair-main {
    padding-left: var(--PFX_s5);
    border-left: 1px solid var(--ui-stroke-tertiary);
  }
}

/* the code: smaller boxes, still big enough to read out loud */
.PFX_obpair .PFX_pairing {
  gap: var(--PFX_s2);
}

.PFX_obpair .PFX_code-digit {
  width: 36px;
  height: 44px;
  font-size: 22px;
  border-radius: 7px;
}

/* the code step is current (the extension asks for it): the code stands out */
.PFX_obcode { border-radius: 10px; padding: var(--PFX_s2); margin: calc(-1 * var(--PFX_s2)); transition: box-shadow var(--PFX_dur) var(--PFX_ease), background var(--PFX_dur) var(--PFX_ease); }
.PFX_obcode[data-highlight='true'] { box-shadow: 0 0 0 2px var(--PFX_ring); background: var(--ui-bg-quinary); }

/* "Another computer": its own block under the code (left-aligned, a line above it), never part of the code card */
.PFX_obnet { align-self: stretch; text-align: left; border-top: 1px solid var(--ui-stroke-tertiary); padding-top: var(--PFX_s3); }

/* the three steps of the window connected to another computer's Hermes: one step per line, a little apart */
.PFX_obremote-steps { display: flex; flex-direction: column; gap: var(--PFX_s1); margin: 0; padding: 0; list-style: none; }

/* ------------------------------------------------ "Or do it by hand" (disclosure) */

.PFX_obmanual {
  min-width: 0;
}

.PFX_obmanual > summary {
  display: inline-flex;
  align-items: center;
  gap: var(--PFX_s1);
  color: var(--ui-text-secondary);
  cursor: pointer;
  list-style: none;
  border-radius: 4px;
}

.PFX_obmanual > summary::-webkit-details-marker {
  display: none;
}

.PFX_obmanual > summary:hover {
  color: var(--ui-text-primary);
}

.PFX_obmanual > summary:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: 2px;
}

.PFX_obmanual-caret {
  transition: transform var(--PFX_dur) var(--PFX_ease);
}

.PFX_obmanual[open] .PFX_obmanual-caret {
  transform: rotate(90deg);
}

.PFX_obmanual > ol {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s1);
  margin: var(--PFX_s2) 0 0;
  padding-left: 1.4em;
}

/* ------------------------------------------------ the gesture in progress: text, where to click (~480 px), next/back */

.PFX_obstep { display: flex; flex-direction: column; gap: var(--PFX_s1); min-width: 0; }
.PFX_obstep-row { display: flex; flex-direction: column; align-items: flex-start; gap: var(--PFX_s2); min-width: 0; }
.PFX_obstep-row > .PFX_xart { margin-top: var(--PFX_s1); }
.PFX_obstep-nav { display: flex; flex-wrap: wrap; align-items: center; gap: var(--PFX_s2); }

/* short window (1280×720): still no scrolling, so a smaller drawing with the buttons beside it, and the steps ahead
   keep only their title until they are current (before the browser opens, the current step waits too: it keeps its
   drawing) */
@media (max-height: 880px) {
  .PFX_obstep-row { flex-direction: row; align-items: flex-end; }
  .PFX_obstep-row > .PFX_xart { flex: 0 1 300px; max-width: 300px; min-width: 0; }
  .PFX_obstep-row > .PFX_obstep-nav { flex: none; flex-direction: column; align-items: flex-start; flex-wrap: nowrap; }
  .PFX_steps:has(.PFX_xart) > .PFX_step[data-status='waiting']:not(:has(.PFX_xart)) .PFX_step-detail { display: none; }
  /* the update steps above already say what the browser's "older extension" line says */
  .PFX_obpair-side:has([data-step='reload']) .PFX_srow > .PFX_obdevice-note { display: none; }
}

/* ------------------------------------------------ "Stuck? Hermes can help": one line */

.PFX_obask {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--PFX_s1) var(--PFX_s2);
  min-width: 0;
}

/* read by screen readers, not drawn (the same text is the button's tooltip) */
.PFX_obsr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .PFX_obmanual-caret,
  .PFX_obcode {
    transition: none;
  }
}

/* ------------------------------------------------ "In the browser": a row without the icon column */

/* its own section under "Connected browsers": the same distance as between the dialog's sections */
.PFX_obprefs {
  margin-top: var(--PFX_s4);
}

.PFX_srow.PFX_obprefs-row {
  grid-template-columns: minmax(0, 1fr) auto;
  row-gap: var(--PFX_s2);
}

.PFX_obprefs-note {
  margin: var(--PFX_s2) 0 0;
  color: var(--PFX_fg3);
}

/* ------------------------------------------------ "Connected browsers": the older-extension line */

/* The kit's wrapping reason (srow-reason-wrap), on its own grid line under the name and "Disconnect", across the
   row; without the kit's 3-line cap, so what to do is never cut with "…" (the sentence is kept short instead). */
.PFX_srow > .PFX_srow-reason-wrap.PFX_obdevice-note {
  grid-column: 2 / -1;
  display: block;
  margin-top: 2px;
  overflow: visible;
  text-overflow: clip;
  -webkit-line-clamp: none;
  line-clamp: none;
}

/* narrow dialog: the position choice goes under its label */
@container PFX_dialog (max-width: 460px) {
  .PFX_srow.PFX_obprefs-row[data-part='browser-position'] {
    grid-template-columns: minmax(0, 1fr);
  }
}
`

/** Mounts the Welcome dialog sheet while any Welcome dialog is on screen (components/sheet.ts). */
export const useOnboardingStyles = (): void => useSheet(ONBOARDING_STYLE_ATTR, ONBOARDING_CSS)
