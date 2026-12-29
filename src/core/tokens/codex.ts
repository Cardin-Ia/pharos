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

/**
 * Codex rollouts. Two generations of usage rows exist:
 *  - `token_usage_record`: one per response, with a response id. Preferred.
 *  - `event_msg` / `token_count`: older. Repeats itself, and carries both the last request and a running total.
 * Once a file has a usable `token_usage_record`, later `token_count` rows describe the same work and are skipped.
 * OpenAI counts cached tokens inside `input_tokens`, so they are subtracted here.
 */
export class CodexParser {
  private session = ''
  private origin = ''
  private project = 'unknown'
  private model = ''
  private useRecords = false
  private prevTotal: CodexUsage | null = null
  private prevInfo = ''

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
      // Forked files repeat the parent's meta after their own; the first one is this file's.
      if (!this.session) {
        this.session = String(p.id ?? p.session_id ?? this.file)
        this.origin = String(p.forked_from_id ?? this.session)
        if (typeof p.cwd === 'string') this.project = p.cwd
      }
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
      this.useRecords = true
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
      if (repeat || this.useRecords) return []
      const u = last ?? (total ? (before ? minus(total, before) : total) : undefined)
      if (!u || num(u.input_tokens) + num(u.output_tokens) === 0) return []
      const key = total
        ? `codex:c:${this.origin}:${num(total.total_tokens)}:${num(total.input_tokens)}:${num(total.cached_input_tokens)}:${num(total.output_tokens)}`
        : `codex:${this.file}:${n}`
      return [this.record(u, key, ts, typeof info.model === 'string' ? info.model : this.model)]
    }
    return []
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
  return out
}

/** Tells the two log families apart by their content, for files picked by hand. */
export function sniffProvider(text: string): 'claude' | 'codex' | null {
  for (const line of text.split('\n', 40)) {
    if (/"type":\s*"(session_meta|turn_context)"/.test(line)) return 'codex'
    if (/"sessionId"/.test(line) && /"(uuid|parentUuid)"/.test(line)) return 'claude'
  }
  return null
}
