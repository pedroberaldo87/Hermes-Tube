// content/sidebar — bookkeeping of optimistic writes, per field of one item (a channel's star, a channel's folder, a
// folder's star, the order of one set of sibling folders). A double click or a repeated key can put several writes of
// the same field in flight at once; this decides what the bar shows when each answer comes back:
//   - a failed write goes back only if the bar still shows what it wrote (a newer write, or a fresh read, wins), and
//     then to the newest write still in flight, or else to the last value Hermes confirmed;
//   - a successful write becomes the confirmed value (unless a newer write already answered), and shows only when no
//     newer write of the same field is still in flight.
// Pure: no DOM, no timers. Fields are named by the caller (`c:<id>:favorite`, `o:<parent>`…).

interface Pending<V> {
  seq: number
  value: V
}

interface Field<V> {
  /** what Hermes said last (or what the bar showed before the first write in flight) */
  base: V
  /** the write whose answer set `base` (0 = none yet) */
  baseSeq: number
  pending: Pending<V>[]
}

/** What to show for a field after an answer: `{ value }`, or `null` = leave the field as the bar shows it. */
export type Outcome<V> = { value: V } | null

export class FieldWrites<V> {
  private seq = 0
  private readonly fields = new Map<string, Field<V>>()

  constructor(private readonly same: (a: V, b: V) => boolean = Object.is) {}

  /** A write of `value` starts while the bar shows `current`; returns its number (for `failed`/`done`). */
  begin(field: string, current: V, value: V): number {
    const seq = ++this.seq
    let f = this.fields.get(field)
    if (!f) {
      f = { base: current, baseSeq: 0, pending: [] }
      this.fields.set(field, f)
    }
    f.pending.push({ seq, value })
    return seq
  }

  /** Write `seq` failed; the bar shows `current` now. */
  failed(field: string, seq: number, current: V): Outcome<V> {
    const f = this.fields.get(field)
    const w = f ? this.take(f, seq) : null
    if (!f || !w) return null
    const out = this.same(current, w.value) ? { value: f.pending.length ? f.pending[f.pending.length - 1].value : f.base } : null
    this.drop(field, f)
    return out
  }

  /** Write `seq` succeeded and Hermes now has `server`. */
  done(field: string, seq: number, server: V): Outcome<V> {
    const f = this.fields.get(field)
    const w = f ? this.take(f, seq) : null
    if (!f || !w) return null
    if (seq > f.baseSeq) {
      f.base = server
      f.baseSeq = seq
    }
    const newer = f.pending.some((p) => p.seq > seq)
    this.drop(field, f)
    return newer ? null : { value: server }
  }

  /** Writes of `field` still in flight. */
  inFlight(field: string): number {
    return this.fields.get(field)?.pending.length ?? 0
  }

  private take(f: Field<V>, seq: number): Pending<V> | null {
    const i = f.pending.findIndex((p) => p.seq === seq)
    return i < 0 ? null : f.pending.splice(i, 1)[0]
  }

  /** Nothing in flight: forget the field (the next write starts from what the bar shows then). */
  private drop(field: string, f: Field<V>): void {
    if (!f.pending.length) this.fields.delete(field)
  }
}

/** Same ids in the same order. */
export const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])
