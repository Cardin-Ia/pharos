import { parseClaudeLine } from './claude'
import { CodexParser } from './codex'
import type { Provider, UsageRecord } from './types'

const CODEX_ROWS = new Set(['session_meta', 'turn_context', 'token_usage_record', 'event_msg', 'response_item', 'compacted'])

/** Tells the two log families apart by the shape of a row, never by spacing or file name. */
export function rowProvider(line: string): Provider | null {
  let r: any
  try { r = JSON.parse(line) } catch { return null }
  if (!r || typeof r !== 'object') return null
  if (CODEX_ROWS.has(r.type) && r.payload && typeof r.payload === 'object') return 'codex'
  if (typeof r.sessionId === 'string' || (r.type === 'assistant' && r.message?.usage)) return 'claude'
  return null
}

/** Reads one log file piece by piece, so size is never a problem. */
export class LogReader {
  provider: Provider | null
  /** Rows that should have held usage but were cut off or garbled. */
  broken = 0
  private tail = ''
  private n = 0
  private early: string[] = []
  private codex: CodexParser

  constructor(private file: string, provider: Provider | null = null) {
    this.provider = provider
    this.codex = new CodexParser(file)
  }

  push(chunk: string): UsageRecord[] {
    const parts = (this.tail + chunk).split('\n')
    this.tail = parts.pop()!
    return parts.flatMap((l) => this.line(l))
  }

  end(): UsageRecord[] {
    const last = this.tail ? this.line(this.tail) : []
    this.tail = ''
    return [...last, ...this.codex.end()]
  }

  private line(l: string): UsageRecord[] {
    if (!this.provider) {
      this.provider = l.trim() ? rowProvider(l) : null
      this.early.push(l)
      if (!this.provider) return []
      return this.early.splice(0).flatMap((x) => this.read(x))
    }
    return this.read(l)
  }

  private read(l: string): UsageRecord[] {
    const n = this.n++
    const out = this.provider === 'claude' ? parseClaudeLine(l, { file: this.file, line: n }) : this.codex.line(l, n)
    if (!out.length && /"usage"|"token_/.test(l)) try { JSON.parse(l) } catch { this.broken++ }
    return out
  }
}
