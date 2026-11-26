// History stylesheet (dialog `history`). This area does not own desktop-src/styles/, so its few rules live here, with
// the same rules as the kit sheets: only prefixed classes (`PFX_`), only theme variables, responsiveness by container.
// Mounted while the dialog is open (components/sheet.ts).
import { useSheet } from '../../components/sheet'
import { CLASS_PREFIX } from '../../lib/style'

export const HISTORY_STYLE_ATTR = `data-${CLASS_PREFIX}history`

export const HISTORY_CSS = `
.PFX_hlist {
  container-type: inline-size;
  container-name: PFX_hlist;
}

/* narrow window: what changed and who/when get two lines each instead of being cut with "…" */
@container PFX_hlist (max-width: 480px) {
  .PFX_hlist .PFX_srow {
    align-items: start;
  }

  .PFX_hlist .PFX_srow-line {
    height: auto;
    min-height: 22px;
  }

  .PFX_hlist .PFX_srow-subject,
  .PFX_hlist .PFX_srow-main > .PFX_srow-reason {
    display: -webkit-box;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
}
`

/** Mounts the History sheet while the dialog is open. */
export const useHistoryStyles = (): void => useSheet(HISTORY_STYLE_ATTR, HISTORY_CSS)
