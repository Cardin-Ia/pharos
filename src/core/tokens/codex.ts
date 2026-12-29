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
const plus = (a: CodexUsage, b: CodexUsage): CodexUsage => ({
  input_tokens: num(a.input_tokens) + num(b.input_tokens),
  cached_input_tokens: num(a.cached_input_tokens) + num(b.cached_input_tokens),
  output_tokens: num(a.output_tokens) + num(b.output_tokens),
  total_tokens: num(a.total_tokens) + (num(b.total_tokens) || num(b.input_tokens) + num(b.output_tokens)),
})
const usageSig = (u: CodexUsage) => [u.input_tokens, u.cached_input_tokens, u.output_tokens].map(num).join('/')

const NONE: CodexUsage = {}
const some = (u: CodexUsage) => num(u.input_tokens) + num(u.output_tokens) > 0
const FIELDS = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens'] as const
const fits = (a: CodexUsage, into: CodexUsage) => FIELDS.every((f) => num(a[f]) <= num(into[f]))

/** History is written out again in one go when a fork starts. A pause this long means the fork is doing its own work. */
const PAUSE = 500
/** Leftover responses looked at for each count. Real files leave one or two. */
const LOOK = 2000
const placeOf = (u: CodexUsage) => `${num(u.total_tokens)}:${num(u.input_tokens)}:${num(u.cached_input_tokens)}:${num(u.output_tokens)}`

/**
 * Codex rollouts. Two kinds of usage rows exist, and one file can hold both:
 *  - `token_usage_record`: one per response, with a response id and, since late 2026, the turn and the running total.
 *  - `event_msg` / `token_count`: older. Repeats itself, and carries the running total and usually the last request.
 * A request is known by its response id. A count is known by the turn it happened in and the running total it reached,
 * which stay the same wherever the row is copied to. A response that says both therefore names its own count.
 * Files from before turns had ids are paired by size instead, within one turn, and forks of those by when they began.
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
  private turn = ''
  private prevTotal: CodexUsage | null = null
  private prevInfo = ''
  private out: UsageRecord[] = []
  /** Responses no running total has covered yet, oldest first. */
  private open: { sig: string; place: string; u: CodexUsage; r: UsageRecord }[] = []
  /** Counts of this turn whose response may still be to come. `whole` is one request, otherwise it can be several. */
  private held: { sig: string; u: CodexUsage; r: UsageRecord; whole: boolean }[] = []

  constructor(private file: string) {}

  /** Takes one row. Everything found comes out of `end`, because later rows can still say more about earlier ones. */
  line(text: string, n: number) {
    if (this.burst) this.pace(text)
    if (!/"(session_meta|turn_context|task_started|token_usage_record|token_count)"/.test(text)) return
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
    const begins = row.type === 'turn_context' || (row.type === 'event_msg' && p.type === 'task_started')
    if (begins) {
      const id = typeof p.turn_id === 'string' ? p.turn_id : ''
      if (id !== this.turn || !id) this.held = []
      this.turn = id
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

  /** Rollout files are named after their session, which helps when its first row is missing. */
  private get home() { return this.session || /([0-9a-f]{8}-[0-9a-f-]{27})\.jsonl/i.exec(this.file)?.[1] || this.file }
  private at(place: string, turn = this.turn) { return turn ? `codex:t:${turn}:${place}` : `codex:c:${this.home}:${place}` }

  /** This response is what that count was about, so the count is not a request of its own. */
  private pair(r: UsageRecord, key: string, place: string) {
    r.also = [...(r.also ?? []), key]
    if (key.startsWith('codex:c:') && this.lineage.length) r.from = { session: this.session, lineage: this.lineage, sig: place, started: this.started }
  }

  private response(p: any, ts: number, n: number) {
    const u = p.usage as CodexUsage | undefined
    if (!u || !some(u)) return
    if (!Number.isFinite(ts)) { this.bad++; return }
    const sig = usageSig(u)
    const key = typeof p.response_id === 'string' && p.response_id ? `codex:r:${p.response_id}` : `codex:${this.file}:${n}`
    const r = this.record(u, key, ts, typeof p.model === 'string' ? p.model : this.model)
    this.out.push(r)
    const total = p.thread_token_usage as CodexUsage | undefined
    const place = total && num(total.total_tokens) ? placeOf(total) : ''
    if (place) {
      this.pair(r, this.at(place, typeof p.turn_id === 'string' ? p.turn_id : this.turn), place)
      const i = this.held.findIndex((x) => x.r.key === r.also![0])
      if (i >= 0) this.held.splice(i, 1)[0]!.r.key = ''
      else this.open.push({ sig, place, u, r })
      return
    }
    const same = this.held.findIndex((x) => x.sig === sig)
    // A bare running total can stand for several requests, so each one that turns up takes its share out of it.
    const i = same >= 0 ? same : this.held.findIndex((x) => !x.whole && fits(u, x.u))
    if (i < 0) { this.open.push({ sig, place, u, r }); return }
    const h = this.held[i]!
    if (h.sig === sig) {
      const key = h.r.key
      this.held.splice(i, 1)
      h.r.key = ''
      this.pair(r, key, key.split(':').slice(3).join(':'))
      return
    }
    h.u = minus(h.u, u)
    h.sig = usageSig(h.u)
    Object.assign(h.r, this.record(h.u, h.r.key, h.r.ts, h.r.model))
  }

  private count(info: any, ts: number, n: number) {
    const total = info.total_token_usage as CodexUsage | undefined
    const last = info.last_token_usage as CodexUsage | undefined
    // Checked first, so a garbled row cannot make the good copy after it look like a repeat.
    if (!Number.isFinite(ts)) { if ((last && some(last)) || (total && some(total))) this.bad++; return }
    const same = JSON.stringify(info)
    const before = this.prevTotal
    const repeat = same === this.prevInfo || (!!total && !!before && num(total.total_tokens) === num(before.total_tokens) && num(total.total_tokens) > 0)
    this.prevInfo = same
    if (total) this.prevTotal = total
    if (repeat) return
    const place = total ? placeOf(total) : ''
    const key = place ? this.at(place) : `codex:${this.file}:${n}`

    // What the running total grew by since the last one, less the responses already counted in between.
    let rest = total ? minus(total, before ?? NONE) : NONE
    let paired = false
    if (last && some(last)) {
      const near = this.open.slice(0, LOOK)
      const exact = near.findIndex((x) => x.place && x.place === place)
      const i = exact >= 0 ? exact : near.findIndex((x) => x.sig === usageSig(last))
      if (i >= 0) { this.pair(this.open.splice(i, 1)[0]!.r, key, place); paired = true }
      rest = minus(rest, last)
    }
    let newest: UsageRecord | null = null
    // Where the running total stood after each response. Another copy may have written that down as a count.
    let stood = before ?? (this.lineage.length ? null : NONE)
    for (let i = 0, looked = 0; i < this.open.length && looked < LOOK && some(rest); looked++) {
      const x = this.open[i]!
      if (!fits(x.u, rest)) { i++; continue }
      rest = minus(rest, x.u)
      newest = x.r
      if (stood) { stood = plus(stood, x.u); this.pair(x.r, this.at(placeOf(stood)), placeOf(stood)) }
      this.open.splice(i, 1)
    }
    const u = last ?? rest
    if (paired || !some(u)) {
      if (!last && newest) this.pair(newest, key, place)
      return
    }
    const r = this.record(u, key, ts, typeof info.model === 'string' ? info.model : this.model)
    r.count = true
    if (place && !this.turn && this.lineage.length) r.fork = { session: this.session, lineage: this.lineage, sig: place, started: this.started, burst: this.burst > 0 || ts < this.started }
    this.out.push(r)
    this.held.push({ sig: usageSig(u), u, r, whole: !!last })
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
