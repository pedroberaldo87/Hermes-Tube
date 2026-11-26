// Background feature modules, in registration order. A new module = a new line here.
import { history } from '../background/history'
import { library } from '../background/library'
import { pairing } from '../background/pairing'
import { prefs } from '../background/prefs'
import { queue } from '../background/queue'
import { sync } from '../background/sync'
import { uninstall } from '../background/uninstall'
import { update } from '../background/update'
import type { BackgroundModule } from './background'

export const BACKGROUND_MODULES: readonly BackgroundModule[] = [pairing, uninstall, sync, history, queue, prefs, library, update]
