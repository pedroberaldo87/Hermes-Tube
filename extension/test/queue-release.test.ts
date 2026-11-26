// lib/queue-release: what one "Run now" click releases (C-11, C-12). Each id keeps the channel and the action the
// person saw and its own 2-hour deadline from the click that released it; one click releases at most 100 ids and a
// later click never extends the deadline of ids released before.
import { describe, expect, it } from 'vitest'
import {
  QUEUE_RELEASE_KEY,
  RELEASE_TTL_MS,
  WAITING_MAX,
  readRelease,
  releaseQueue,
  unreleased,
  type WaitingItem
} from '../src/lib/queue-release'
import { chromeFake } from './setup-chrome'

const uc = (n: number) => `UC${String(n).padStart(22, 'r')}`
const seen = (from: number, count: number): WaitingItem[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `q_${from + i}`,
    channel_id: uc(from + i),
    channel_title: `Canal ${from + i}`,
    action: 'unsubscribe' as const
  }))
const releasedIds = async (now: number) => ((await readRelease(now))?.items ?? []).map((i) => i.id)

describe('queue release: id, channel and action, with a deadline per id', () => {
  it('stores what the person saw for each id, not just the id', async () => {
    const t0 = Date.now()
    await releaseQueue([{ id: 'q_1', channel_id: uc(1), action: 'resubscribe' }], t0)
    const got = await readRelease(t0)
    expect(got?.items).toEqual([{ id: 'q_1', channel_id: uc(1), action: 'resubscribe', at: t0 }])
  })

  it('two clicks of 100 one hour apart: the first 100 still expire 2 h after the first click', async () => {
    const t0 = Date.now()
    const HOUR = 3600_000
    await releaseQueue(seen(1, 100), t0)
    await releaseQueue(seen(101, 100), t0 + HOUR)
    expect(await releasedIds(t0 + HOUR)).toHaveLength(200)
    const later = await releasedIds(t0 + RELEASE_TTL_MS + 1)
    expect(later).toHaveLength(100)
    expect(later).toEqual(seen(101, 100).map((i) => i.id))
    expect(await releasedIds(t0 + HOUR + RELEASE_TTL_MS + 1)).toEqual([])
  })

  it('a second click on the same item does not renew its deadline', async () => {
    const t0 = Date.now()
    await releaseQueue(seen(1, 1), t0)
    await releaseQueue(seen(1, 1), t0 + 3600_000)
    expect(await releasedIds(t0 + RELEASE_TTL_MS + 1)).toEqual([])
  })

  it('one click releases at most 100 ids', async () => {
    const t0 = Date.now()
    await releaseQueue(seen(1, 150), t0)
    expect(await releasedIds(t0)).toEqual(seen(1, WAITING_MAX).map((i) => i.id))
  })

  it('entries without a known channel or action are dropped', async () => {
    const t0 = Date.now()
    const bad = [
      { id: 'q_1', channel_id: '', action: 'unsubscribe' },
      { id: 'q_2', channel_id: uc(2), action: 'delete' },
      { id: 'q_3', channel_id: uc(3), action: 'unsubscribe' }
    ] as never
    await releaseQueue(bad, t0)
    expect(await releasedIds(t0)).toEqual(['q_3'])
    // and a stored release with only ids (the old shape) releases nothing
    await chromeFake().session.set(QUEUE_RELEASE_KEY, { ids: ['q_9'], at: t0 })
    expect(await readRelease(t0)).toBeNull()
  })

  it('a waiting item whose channel or action changed since the click asks again', async () => {
    const t0 = Date.now()
    await releaseQueue(seen(1, 2), t0)
    const release = await readRelease(t0)
    const waiting = { items: [{ ...seen(1, 1)[0], channel_id: uc(9) }, seen(2, 1)[0], seen(3, 1)[0]], at: t0 }
    expect(unreleased(waiting, release).map((i) => i.id)).toEqual(['q_1', 'q_3'])
  })
})
