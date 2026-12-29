import type { GrokSession } from './grok'
import type { UsageBucket, UsageRecord } from './types'

export function localDay(ts: number): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const tokensOf = (r: UsageRecord) => r.input + r.output + r.cacheRead + r.cacheWriteShort + r.cacheWriteLong

const text = (r: UsageRecord) => `${[r.cacheRead, r.cacheWriteShort, r.cacheWriteLong, r.input, r.reasoning].map((n) => String(n).padStart(16, '0')).join()}\u0000${r.model}\u0000${r.project}\u0000${r.req ?? ''}\u0000${r.fast}`
/** The finished copy has the most output, then the most of everything else. The date is when the reply first showed up. */
function better(a: UsageRecord, b: UsageRecord): UsageRecord {
  if (a.provider === 'gemini' && a.legacy !== b.legacy) {
    const current = a.legacy ? b : a
    const old = a.legacy ? a : b
    return current.project === 'unknown' ? { ...current, project: old.project } : current
  }
  if (a.provider === 'grok') {
    // Prefer complete charges. If copies disagree, keep the higher one once for budgeting.
    if (a.billed !== b.billed) return (a.billed ?? -1) > (b.billed ?? -1) ? a : b
    if (a.ctx !== b.ctx) return a.ctx ? a : b
  }
  const gap = b.output - a.output || tokensOf(b) - tokensOf(a) || (text(b) < text(a) ? 1 : -1)
  const first = b.ts < a.ts || (b.ts === a.ts && b.project < a.project) ? b : a
  const also = [...new Set([...(a.also ?? []), ...(b.also ?? [])])]
  const from = a.from ?? b.from
  // What a count could not tie to a response. The copy of the file that explained the most of it knows best.
  const less = !!a.count && !!b.count
  return { ...(gap > 0 !== less ? b : a), ts: first.ts, project: first.project, ...(also.length && { also }), ...(from && { from }) }
}
const samePrompt = (a: UsageRecord, b: UsageRecord) => a.input === b.input && a.cacheRead === b.cacheRead && a.cacheWriteShort === b.cacheWriteShort && a.cacheWriteLong === b.cacheWriteLong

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
  private grokSessions = new Map<string, GrokSession>()
  private grokIds = new Set<string>()
  private grokTurns = new Map<string, number>()
  private removedGemini = new Set<string>()
  private rows = 0
  private done: UsageRecord[] | null = null

  addGrokSession(session: GrokSession) {
    if (!this.grokSessions.get(session.id)?.child) this.grokSessions.set(session.id, session)
    this.done = null
  }

  get unverifiedGrokSessions() {
    return [...this.grokIds].filter((id) => !this.grokSessions.has(id)).length
  }

  add(r: UsageRecord) {
    this.rows++
    this.done = null
    if (r.fork) {
      const k = `${r.fork.session}\u0000${r.fork.sig}`
      const prev = this.forks.get(k)
      this.forks.set(k, prev ? { ...better(prev, r), fork: { ...r.fork, burst: r.fork.burst || prev.fork!.burst } } : r)
      return
    }
    if (r.grokSession !== undefined) {
      // Keep the full signature once. Appending each model to it would copy the whole turn per model.
      let turn = this.grokTurns.get(r.key)
      if (turn === undefined) {
        turn = this.grokTurns.size
        this.grokTurns.set(r.key, turn)
      }
      // A child summary may arrive after both the child and its parent.
      this.grokIds.add(r.grokSession)
      r = { ...r, key: `grok:${turn}:${r.model}`, model: r.model || 'unknown' }
    }
    let g = this.replies.get(r.key)
    if (!g) this.replies.set(r.key, (g = new Map()))
    const id = r.grokSession ?? r.req ?? ''
    const prev = g.get(id)
    g.set(id, prev ? better(prev, r) : r)
  }

  addAll(rs: Iterable<UsageRecord>, removedGemini?: Iterable<string>) {
    if (removedGemini) for (const key of removedGemini) {
      this.removedGemini.add(key)
      this.done = null
    }
    for (const r of rs) this.add(r)
  }

  private settle(): UsageRecord[] {
    if (this.done) return this.done
    const out = new Map<string, UsageRecord>()
    for (const [key, g] of this.replies) {
      if (key.startsWith('grok:')) {
        let best: UsageRecord | undefined
        for (const [id, r] of g) {
          const session = this.grokSessions.get(id)
          if (session?.child) continue
          const record = session?.cwd ? { ...r, project: session.cwd } : r
          best = best ? better(best, record) : record
        }
        if (best) out.set(key, best)
        continue
      }
      const named = [...g.values()].filter((r) => r.req).sort((a, b) => a.output - b.output || (a.req! < b.req! ? -1 : 1))
      const stray = g.get('')
      if (stray?.legacy && this.removedGemini.has(key)) continue
      if (stray && named.length) {
        // The request id got lost in this copy. Copies of a reply share its prompt and can only be shorter, so it belongs to
        // the shortest reply with that prompt that holds it, or else the longest. With no such prompt it adds nothing.
        const own = named.filter((r) => samePrompt(r, stray))
        const it = own.find((r) => r.output >= stray.output) ?? own.at(-1)
        if (it) named[named.indexOf(it)] = { ...better(it, stray), req: it.req }
      } else if (stray) named.push(stray)
      named.forEach((r, i) => out.set(i ? `${key}:${r.req}` : key, r))
    }
    /** When a session wrote down this running total, whether as a count or next to a response. */
    const when = new Map<string, number>()
    const seen = (k: string, ts: number) => when.set(k, Math.min(ts, when.get(k) ?? Infinity))
    const given = new Set<string>()
    for (const [at, r] of out) {
      seen(r.key, r.ts)
      for (const k of r.also ?? []) { seen(k, r.ts); given.add(k) }
      // The count may have been written just before midnight, and its response just after.
      const ts = Math.min(r.ts, ...(r.also ?? []).map((k) => out.get(k)?.ts ?? Infinity))
      if (ts < r.ts) out.set(at, { ...r, ts })
    }
    const parents = new Map([...out.values(), ...this.forks.values()].flatMap((r) => { const f = r.fork ?? r.from; return f ? [[f.session, f.lineage] as const] : [] }))
    /** Every session this one goes back to, nearest first. */
    const above = (session: string, lineage: string[]) => {
      const line = [...lineage]
      for (const id of line) for (const up of parents.get(id) ?? []) if (up !== session && !line.includes(up)) line.push(up)
      return line
    }
    // A fork can carry a copy of the response for something its parent only counted.
    for (const { from } of out.values()) for (const id of from ? above(from.session, from.lineage) : []) {
      const k = `codex:c:${id}:${from!.sig}`
      if ((when.get(k) ?? this.forks.get(`${id}\u0000${from!.sig}`)?.ts ?? Infinity) <= from!.started + SLACK) given.add(k)
    }
    // A session can only be forked once it exists, so going by start time settles every parent before its forks.
    for (const { fork, ...r } of [...this.forks.values()].sort((a, b) => a.fork!.started - b.fork!.started || a.ts - b.ts || (a.fork!.session < b.fork!.session ? -1 : 1))) {
      const { session, sig, started, burst } = fork!
      const line = above(session, fork!.lineage)
      if (given.has(`codex:c:${session}:${sig}`)) continue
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
      const k = [day, r.provider, r.model, r.project, r.ctx, r.fast ? 1 : 0, r.billed !== undefined].join('\u0000')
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
      b.requests += r.calls ?? 1
      if (r.billed !== undefined) b.billed = (b.billed ?? 0) + r.billed
    }
    return [...out.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
  }
}
