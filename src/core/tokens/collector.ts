import type { UsageBucket, UsageRecord } from './types'

export function localDay(ts: number): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const tokensOf = (r: UsageRecord) => r.input + r.output + r.cacheRead + r.cacheWriteShort + r.cacheWriteLong

/** The finished copy has the most output, then the most of everything else. The date is when the reply first showed up. */
function better(a: UsageRecord, b: UsageRecord): UsageRecord {
  const full = b.output !== a.output ? (b.output > a.output ? b : a) : tokensOf(b) > tokensOf(a) ? b : a
  const first = b.ts < a.ts ? b : a
  return { ...full, ts: first.ts, project: first.project, req: a.req ?? b.req }
}

/**
 * Keeps one record per API response. The same response shows up several times in the logs
 * (once per content block, again when a session is resumed or forked), so records are keyed
 * by response id. The result does not depend on the order files are read in.
 */
export class UsageCollector {
  private byKey = new Map<string, UsageRecord>()
  private copies: UsageRecord[] = []
  duplicates = 0

  add(r: UsageRecord) {
    // Copied rows can only be judged once every file has been read.
    if (r.copied) { this.copies.push(r); return }
    const twin = this.byKey.get(r.key)
    const key = twin?.req && r.req && twin.req !== r.req ? `${r.key}:${r.req}` : r.key
    const prev = this.byKey.get(key)
    if (prev) this.duplicates++
    this.byKey.set(key, prev ? better(prev, r) : r)
  }

  /** A row a fork copied is dropped if any ancestor still has it. If the ancestor's file is gone, one copy stays. */
  private settle() {
    if (!this.copies.length) return
    const parents = new Map(this.copies.map((r) => [r.copied!.session, r.copied!.lineage]))
    for (const r of this.copies.splice(0)) {
      const { lineage, sig } = r.copied!
      const line = [...lineage]
      for (const id of line) for (const up of parents.get(id) ?? []) if (!line.includes(up)) line.push(up)
      if (line.some((id) => this.byKey.has(`codex:c:${id}:${sig}`))) { this.duplicates++; continue }
      const key = `codex:c:${line.at(-1)}:${sig}`
      this.add({ ...r, key, copied: undefined })
    }
  }

  addAll(rs: Iterable<UsageRecord>) {
    for (const r of rs) this.add(r)
  }

  get size() {
    this.settle()
    return this.byKey.size
  }

  buckets(): UsageBucket[] {
    this.settle()
    const out = new Map<string, UsageBucket>()
    for (const r of this.byKey.values()) {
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
