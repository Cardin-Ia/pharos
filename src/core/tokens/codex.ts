import { band, type UsageRecord } from './types'

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

interface CodexUsage {
  input_tokens?: number
  cached_input_tokens?: number
  cache_write_input_tokens?: number
  output_tokens?: number
  reasoning_output_tokens?: number
  total_tokens?: number
}

const minus = (a: CodexUsage, b: CodexUsage): CodexUsage => ({
  input_tokens: Math.max(0, num(a.input_tokens) - num(b.input_tokens)),
  cached_input_tokens: Math.max(0, num(a.cached_input_tokens) - num(b.cached_input_tokens)),
  cache_write_input_tokens: Math.max(0, num(a.cache_write_input_tokens) - num(b.cache_write_input_tokens)),
  output_tokens: Math.max(0, num(a.output_tokens) - num(b.output_tokens)),
  reasoning_output_tokens: Math.max(0, num(a.reasoning_output_tokens) - num(b.reasoning_output_tokens)),
})
const usageSig = (u: CodexUsage) => [u.input_tokens, u.cached_input_tokens, u.output_tokens].map(num).join('/')

/** A fork writes its parent's rows out again in one burst as it starts. Nothing real comes back this fast. */
const COPY_BURST = 2000

/**
 * Codex rollouts. Two kinds of usage rows exist, and one file can hold both:
 *  - `token_usage_record`: one per response, with a response id. Preferred.
 *  - `event_msg` / `token_count`: older. Repeats itself, and carries both the last request and a running total.
 * When both describe the same request they carry the same usage, in either order, so they are paired up and
 * the count is dropped. A count with no partner is a request only the old row recorded, and is kept.
 * OpenAI counts cached tokens inside `input_tokens`, so they are subtracted here.
 */
export class CodexParser {
  private session = ''
  private started = 0
  private lineage: string[] = []
  private project = 'unknown'
  private model = ''
  private prevTotal: CodexUsage | null = null
  private prevInfo = ''
  /** Response records whose count row has not turned up yet. */
  private unpaired = new Map<string, number>()
  /** Count rows held back in case their response record is still to come. */
  private held: { sig: string; r: UsageRecord }[] = []

  constructor(private file: string) {}

  line(text: string, n: number): UsageRecord[] {
    if (!/"(session_meta|turn_context|token_usage_record|token_count)"/.test(text)) return []
    let row: any
    try {
      row = JSON.parse(text)
    } catch {
      return []
    }
    const p = row?.payload
    if (!p || typeof p !== 'object') return []

    if (row.type === 'session_meta') {
      const id = String(p.id ?? p.session_id ?? this.file)
      // Forked files repeat their ancestors' meta after their own; the first one is this file's.
      if (!this.session) {
        this.session = id
        this.started = Date.parse(row.timestamp ?? p.timestamp ?? '') || 0
        if (typeof p.forked_from_id === 'string') this.lineage.push(p.forked_from_id)
        if (typeof p.cwd === 'string') this.project = p.cwd
      } else if (id !== this.session && !this.lineage.includes(id)) this.lineage.push(id)
      return []
    }
    if (row.type === 'turn_context') {
      if (typeof p.model === 'string') this.model = p.model
      if (typeof p.cwd === 'string') this.project = p.cwd
      return []
    }

    const ts = Date.parse(row.timestamp ?? '')
    if (!Number.isFinite(ts)) return []

    if (row.type === 'token_usage_record') {
      const u = p.usage as CodexUsage | undefined
      if (!u || num(u.input_tokens) + num(u.output_tokens) === 0) return []
      const sig = usageSig(u)
      const twin = this.held.findIndex((h) => h.sig === sig)
      if (twin >= 0) this.held.splice(twin, 1)
      else this.unpaired.set(sig, (this.unpaired.get(sig) ?? 0) + 1)
      const key = typeof p.response_id === 'string' && p.response_id ? `codex:r:${p.response_id}` : `codex:${this.file}:${n}`
      return [this.record(u, key, ts, typeof p.model === 'string' ? p.model : this.model)]
    }

    if (row.type === 'event_msg' && p.type === 'token_count') {
      const info = p.info
      if (!info || typeof info !== 'object') return []
      const total = info.total_token_usage as CodexUsage | undefined
      const last = info.last_token_usage as CodexUsage | undefined
      const same = JSON.stringify(info)
      const repeat =
        same === this.prevInfo ||
        (!!total && !!this.prevTotal && num(total.total_tokens) === num(this.prevTotal.total_tokens) && num(total.total_tokens) > 0)
      const before = this.prevTotal
      this.prevInfo = same
      if (total) this.prevTotal = total
      if (repeat) return []
      const u = last ?? (total ? (before ? minus(total, before) : total) : undefined)
      if (!u || num(u.input_tokens) + num(u.output_tokens) === 0) return []
      const sig = usageSig(u)
      const waiting = this.unpaired.get(sig) ?? 0
      if (waiting) {
        if (waiting > 1) this.unpaired.set(sig, waiting - 1)
        else this.unpaired.delete(sig)
        return []
      }
      const place = total ? `${num(total.total_tokens)}:${num(total.input_tokens)}:${num(total.cached_input_tokens)}:${num(total.output_tokens)}` : ''
      const r = this.record(u, place ? `codex:c:${this.session}:${place}` : `codex:${this.file}:${n}`, ts, typeof info.model === 'string' ? info.model : this.model)
      if (place && this.lineage.length && ts < this.started + COPY_BURST) r.copied = { session: this.session, lineage: [...this.lineage], sig: place }
      this.held.push({ sig, r })
    }
    return []
  }

  /** Call once after the last line: count rows that never found a partner are real requests. */
  end(): UsageRecord[] {
    return this.held.splice(0).map((h) => h.r)
  }

  private record(u: CodexUsage, key: string, ts: number, model: string): UsageRecord {
    const prompt = num(u.input_tokens)
    const cacheRead = Math.min(num(u.cached_input_tokens), prompt)
    const cacheWriteShort = Math.min(num(u.cache_write_input_tokens), prompt - cacheRead)
    return {
      key, ts, provider: 'codex', model: model || 'unknown', project: this.project,
      input: prompt - cacheRead - cacheWriteShort,
      output: num(u.output_tokens),
      cacheRead,
      cacheWriteShort,
      cacheWriteLong: 0,
      reasoning: num(u.reasoning_output_tokens),
      ctx: band(prompt),
      fast: false,
    }
  }
}

export function parseCodexText(text: string, file: string): UsageRecord[] {
  const p = new CodexParser(file)
  const out: UsageRecord[] = []
  let n = 0
  for (const line of text.split('\n')) out.push(...p.line(line, n++))
  return [...out, ...p.end()]
}
