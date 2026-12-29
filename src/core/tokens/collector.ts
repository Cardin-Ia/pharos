import type { UsageBucket, UsageRecord } from './types'

export function localDay(ts: number): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/**
 * Keeps one record per API response. The same response shows up several times in the logs
 * (once per content block, again when a session is resumed or forked), so records are keyed
 * by response id. When copies differ, the one with the most output is the finished one.
 */
export class UsageCollector {
  private byKey = new Map<string, UsageRecord>()
  duplicates = 0

  add(r: UsageRecord) {
    const prev = this.byKey.get(r.key)
    if (prev) {
      this.duplicates++
      if (r.output > prev.output) this.byKey.set(r.key, { ...r, ts: prev.ts })
      return
    }
    this.byKey.set(r.key, r)
  }

  addAll(rs: Iterable<UsageRecord>) {
    for (const r of rs) this.add(r)
  }

  get size() {
    return this.byKey.size
  }

  buckets(): UsageBucket[] {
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
