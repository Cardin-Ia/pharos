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

const NONE: CodexUsage = {}
const some = (u: CodexUsage) => num(u.input_tokens) + num(u.output_tokens) > 0
const FIELDS = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens'] as const
const fits = (a: CodexUsage, into: CodexUsage) => FIELDS.every((f) => num(a[f]) <= num(into[f]))

/** History is written out again in one go when a fork starts. A pause this long means the fork is doing its own work. */
const PAUSE = 500

/**
 * Codex rollouts. Two kinds of usage rows exist, and one file can hold both:
 *  - `token_usage_record`: one per response, with a response id. Preferred.
 *  - `event_msg` / `token_count`: older. Repeats itself, and carries both the last request and a running total.
 * When both describe the same request they carry the same usage, in either order, so they are paired up and the
 * record remembers the count's key: another copy of this file may have been made before the record was written.
 * A count with no partner is a request only the old row recorded, and is kept.
 * OpenAI counts cached tokens inside `input_tokens`, so they are subtracted here.
 */
export class CodexParser {
  /** Usage rows that could not be used, because their time makes no sense. */
  bad = 0
  private session = ''
  private started = 0
  private lineage: string[] = []
  private burst = 0
  private project = 'unknown'
  private model = ''
  private prevTotal: CodexUsage | null = null
  private prevInfo = ''
  private out: UsageRecord[] = []
  /** Response records whose count row has not turned up yet. */
  private unpaired: { sig: string; u: CodexUsage; r: UsageRecord }[] = []
  /** Count rows whose response record may still be to come. */
  private held = new Map<string, UsageRecord[]>()

  constructor(private file: string) {}

  /** Takes one row. Everything found comes out of `end`, because later rows can still say more about earlier ones. */
  line(text: string, n: number) {
    if (this.burst) this.pace(text)
    if (!/"(session_meta|turn_context|token_usage_record|token_count)"/.test(text)) return
    let row: any
    try { row = JSON.parse(text) } catch { return }
    const p = row?.payload
    if (!p || typeof p !== 'object') return

    if (row.type === 'session_meta') {
      const id = String(p.id ?? p.session_id ?? this.file)
      // Forked files repeat their ancestors' meta after their own; the first one is this file's.
      if (!this.session) {
        this.session = id
        this.started = this.burst = Date.parse(row.timestamp ?? p.timestamp ?? '') || 0
        if (typeof p.forked_from_id === 'string') this.lineage.push(p.forked_from_id)
        if (typeof p.cwd === 'string') this.project = p.cwd
      } else if (id !== this.session && !this.lineage.includes(id)) this.lineage.push(id)
      return
    }
    if (row.type === 'turn_context') {
      if (typeof p.model === 'string') this.model = p.model
      if (typeof p.cwd === 'string') this.project = p.cwd
      return
    }
    const ts = Date.parse(row.timestamp ?? '')
    if (row.type === 'token_usage_record') this.response(p, ts, n)
    else if (row.type === 'event_msg' && p.type === 'token_count' && p.info && typeof p.info === 'object') this.count(p.info, ts, n)
  }

  /** Follows the run of rows at the top of the file until the first pause. */
  private pace(text: string) {
    const t = Date.parse(/"timestamp"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? '')
    if (t > this.burst) this.burst = t - this.burst < PAUSE ? t : 0
  }

  private response(p: any, ts: number, n: number) {
    const u = p.usage as CodexUsage | undefined
    if (!u || !some(u)) return
    if (!Number.isFinite(ts)) { this.bad++; return }
    const sig = usageSig(u)
    const key = typeof p.response_id === 'string' && p.response_id ? `codex:r:${p.response_id}` : `codex:${this.file}:${n}`
    const r = this.record(u, key, ts, typeof p.model === 'string' ? p.model : this.model)
    const twin = this.held.get(sig)?.shift()
    if (twin) { r.also = [twin.key]; twin.key = '' } else if (this.unpaired.push({ sig, u, r }) > 50) this.unpaired.shift()
    this.out.push(r)
  }

  private count(info: any, ts: number, n: number) {
    const total = info.total_token_usage as CodexUsage | undefined
    const last = info.last_token_usage as CodexUsage | undefined
    const same = JSON.stringify(info)
    const before = this.prevTotal
    const repeat = same === this.prevInfo || (!!total && !!before && num(total.total_tokens) === num(before.total_tokens) && num(total.total_tokens) > 0)
    this.prevInfo = same
    if (total) this.prevTotal = total
    if (repeat) return
    const place = total ? `${num(total.total_tokens)}:${num(total.input_tokens)}:${num(total.cached_input_tokens)}:${num(total.output_tokens)}` : ''
    const key = place ? `codex:c:${this.session}:${place}` : `codex:${this.file}:${n}`

    // What the running total grew by since the last one, less the responses already counted in between.
    let rest = total ? minus(total, before ?? NONE) : NONE
    let paired = false
    if (last && some(last)) {
      const i = this.unpaired.findIndex((x) => x.sig === usageSig(last))
      if (i >= 0) { this.unpaired.splice(i, 1)[0]!.r.also = [key]; paired = true }
      rest = minus(rest, last)
    }
    let newest: UsageRecord | null = null
    this.unpaired = this.unpaired.filter((x) => {
      if (!some(rest) || !fits(x.u, rest)) return true
      rest = minus(rest, x.u)
      newest = x.r
      return false
    })
    const u = last ?? rest
    if (paired || !some(u)) {
      if (!last && newest) (newest as UsageRecord).also = [key]
      return
    }
    if (!Number.isFinite(ts)) { this.bad++; return }
    const r = this.record(u, key, ts, typeof info.model === 'string' ? info.model : this.model)
    if (place && this.lineage.length) r.fork = { session: this.session, lineage: this.lineage, sig: place, started: this.started, burst: this.burst > 0 || ts < this.started }
    this.out.push(r)
    const sig = usageSig(u)
    const line = this.held.get(sig)
    if (line) line.push(r)
    else this.held.set(sig, [r])
  }

  /** Call once after the last line. */
  end(): UsageRecord[] {
    // A count row that found its response has given its key away.
    return this.out.splice(0).filter((r) => r.key)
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
  text.split('\n').forEach((line, n) => p.line(line, n))
  return p.end()
}
