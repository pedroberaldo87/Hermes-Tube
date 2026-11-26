// Content feature modules (youtube.com), in start order. A new module = a new line here.
import { scraper } from '../content/scraper'
import { sidebar } from '../content/sidebar/index'
import { tracker } from '../content/tracker'
import { unsubscribe } from '../content/unsubscribe'
import type { ContentModule } from './content'

export const CONTENT_MODULES: readonly ContentModule[] = [sidebar, scraper, tracker, unsubscribe]
