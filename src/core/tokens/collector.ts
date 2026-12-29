import type { UsageBucket, UsageRecord } from './types'

export function localDay(ts: number): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const tokensOf = (r: UsageRecord) => r.input + r.output + r.cacheRead + r.cacheWriteShort + r.cacheWriteLong

const text = (r: UsageRecord) => `${r.model}\u0000${r.project}\u0000${r.req ?? ''}\u0000${r.fast}`
/** The finished copy has the most output, then the most of everything else. The date is when the reply first showed up. */
function better(a: UsageRecord, b: UsageRecord): UsageRecord {
  const gap = b.output - a.output || tokensOf(b) - tokensOf(a) || (text(b) < text(a) ? 1 : -1)
  const first = b.ts < a.ts || (b.ts === a.ts && b.project < a.project) ? b : a
  const also = [...new Set([...(a.also ?? []), ...(b.also ?? [])])]
  return { ...(gap > 0 ? b : a), ts: first.ts, project: first.project, ...(also.length && { also }) }
}

/** Clocks in one file and the next can be a little apart. */
const SLACK = 1000

/**
 * Keeps one record per reply. The same reply shows up several times in the logs (once per content block, again when
 * a session is resumed, forked or half copied), so nothing is decided until every file is in. That way the
 * result cannot depend on the order the files are read in.
 */
export class UsageCollector {
  /** By reply, then by request id. Copies without a request id sit under an empty one. */
  private replies = new Map<string, Map<string, UsageRecord>>()
  private forks = new Map<string, UsageRecord>()
  private rows = 0
  private done: UsageRecord[] | null = null

  add(r: UsageRecord) {
    this.rows++
    this.done = null
    if (r.fork) {
      const k = `${r.fork.session}\u0000${r.fork.sig}`
      const prev = this.forks.get(k)
      this.forks.set(k, prev ? { ...better(prev, r), fork: { ...r.fork, burst: r.fork.burst || prev.fork!.burst } } : r)
      return
    }
    let g = this.replies.get(r.key)
    if (!g) this.replies.set(r.key, (g = new Map()))
    const prev = g.get(r.req ?? '')
    g.set(r.req ?? '', prev ? better(prev, r) : r)
  }

  addAll(rs: Iterable<UsageRecord>) {
    for (const r of rs) this.add(r)
  }

  private settle(): UsageRecord[] {
    if (this.done) return this.done
    const out = new Map<string, UsageRecord>()
    for (const [key, g] of this.replies) {
      const named = [...g.values()].filter((r) => r.req).sort((a, b) => a.output - b.output || (a.req! < b.req! ? -1 : 1))
      const stray = g.get('')
      if (stray && named.length) {
        // The request id got lost in this copy. It belongs to the smallest reply that holds all of it, or the largest one there is.
        const i = named.findIndex((r) => r.output >= stray.output && r.input >= stray.input)
        const at = i < 0 ? named.length - 1 : i
        named[at] = { ...better(named[at]!, stray), req: named[at]!.req }
      } else if (stray) named.push(stray)
      named.forEach((r, i) => out.set(i ? `${key}:${r.req}` : key, r))
    }
    /** When a session wrote down this running total, whether as a count or next to a response. */
    const when = new Map<string, number>()
    const seen = (k: string, ts: number) => when.set(k, Math.min(ts, when.get(k) ?? Infinity))
    const given = new Set<string>()
    for (const r of out.values()) {
      seen(r.key, r.ts)
      for (const k of r.also ?? []) { seen(k, r.ts); given.add(k) }
    }
    const parents = new Map([...this.forks.values()].map((r) => [r.fork!.session, r.fork!.lineage]))
    // A session can only be forked once it exists, so going by start time settles every parent before its forks.
    for (const { fork, ...r } of [...this.forks.values()].sort((a, b) => a.fork!.started - b.fork!.started || a.ts - b.ts || (a.fork!.session < b.fork!.session ? -1 : 1))) {
      const { session, sig, started, burst } = fork!
      const line = [...fork!.lineage]
      for (const id of line) for (const up of parents.get(id) ?? []) if (up !== session && !line.includes(up)) line.push(up)
      // An ancestor wrote the same total before this fork began, so this is its history and not new work.
      if (line.some((id) => (when.get(`codex:c:${id}:${sig}`) ?? Infinity) <= started + SLACK)) continue
      // History whose own file is gone still counts once, however many forks carry it.
      const key = `codex:c:${burst ? line.at(-1) : session}:${sig}`
      const prev = out.get(key)
      const next = { ...(prev ? better(prev, r) : r), key }
      out.set(key, next)
      seen(key, next.ts)
    }
    // A count that some other copy of the file could tie to a response is that response.
    for (const k of given) out.delete(k)
    return (this.done = [...out.values()])
  }

  get size() { return this.settle().length }
  /** How many rows turned out to be copies. */
  get duplicates() { return this.rows - this.settle().length }

  buckets(): UsageBucket[] {
    const out = new Map<string, UsageBucket>()
    for (const r of this.settle()) {
      const day = localDay(r.ts)
      const k = [day, r.provider, r.model, r.project, r.ctx, r.fast ? 1 : 0].join('\u0000')
      let b = out.get(k)
      if (!b) {
        b = {
          day, provider: r.provider, model: r.model, project: r.project, ctx: r.ctx, fast: r.fast,
          input: 0, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, requests: 0,
        }
        out.set(k, b)
      }
      b.input += r.input
      b.output += r.output
      b.cacheRead += r.cacheRead
      b.cacheWriteShort += r.cacheWriteShort
      b.cacheWriteLong += r.cacheWriteLong
      b.reasoning += r.reasoning
      b.requests++
    }
    return [...out.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
  }
}
