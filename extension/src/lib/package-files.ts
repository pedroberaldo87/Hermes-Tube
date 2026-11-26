// Files Hermes adds at the root of the extension package, next to the build.
import { PLUGIN_ID } from '../../../shared/ids'

/** The single-use invitation (plugin/core/ext_invite.py `INVITE_NAME`). */
export const INVITE_FILE = `${PLUGIN_ID}-invite.json` as const

/** The marker of the folder Hermes makes (plugin/core/extension_setup.py `MARKER_NAME`). */
export const FOLDER_MARKER_FILE = `${PLUGIN_ID}-folder.json` as const
