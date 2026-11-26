// The line the queue writes while it runs (background/queue.ts `messageFor`, shown on the YouTube tab) says the same
// as the popup's card for the same step: "Unsubscribing 2 of 5 · <channel>", never "Cancelling 2 of 5", which reads as
// cancelling the queue itself.
import { describe, expect, it } from 'vitest'
import enPopup from '../src/locales/en/popup.json'
import enQueue from '../src/locales/en/queue.json'
import ptPopup from '../src/locales/pt-BR/popup.json'
import ptQueue from '../src/locales/pt-BR/queue.json'

describe('the queue progress line on the page', () => {
  it('en: the popup text', () => {
    expect(enQueue.progress_unsubscribe).toBe('Unsubscribing {index} of {total} · {channel}')
    expect(enQueue.progress_unsubscribe).toBe(enPopup.queue_running_unsubscribe)
    expect(enQueue.progress_resubscribe).toBe(enPopup.queue_running_resubscribe)
  })

  it('pt-BR: the popup text', () => {
    expect(ptQueue.progress_unsubscribe).toBe('Cancelando a inscrição {index} de {total} · {channel}')
    expect(ptQueue.progress_unsubscribe).toBe(ptPopup.queue_running_unsubscribe)
    expect(ptQueue.progress_resubscribe).toBe(ptPopup.queue_running_resubscribe)
  })
})
