import { parseClaudeLine } from './claude'
import { CodexParser } from './codex'
import { GeminiParser } from './gemini'
import { grokRecords, grokSession, type GrokSession } from './grok'
import type { Provider, UsageRecord } from './types'

const CODEX_ROWS = new Set(['session_meta', 'turn_context', 'token_usage_record', 'event_msg', 'response_item', 'compacted'])

function parse(line: string) {
  try { return JSON.parse(line) } catch { return undefined }
}

function providerOf(r: any): Provider | null {
  if (!r || typeof r !== 'object') return null
  if (CODEX_ROWS.has(r.type) && r.payload && typeof r.payload === 'object') return 'codex'
  if (grokSession(r)) return 'grok'
  if (typeof r.sessionId === 'string') {
    if (Array.isArray(r.turns)) return 'grok'
    if (typeof r.projectHash === 'string' || Array.isArray(r.messages)) return 'gemini'
    if (typeof r.type === 'string' && r.type !== 'gemini') return 'claude'
  }
  if ((r.type === 'gemini' && typeof r.id === 'string') || Array.isArray(r.$set?.messages)) return 'gemini'
  if ((r.type === 'assistant' && r.message?.usage) || r.data?.message?.message?.usage) return 'claude'
  return null
}

export function rowProvider(line: string): Provider | null {
  return providerOf(parse(line))
}

/** JSONL streams one row at a time. A pretty-printed snapshot needs the whole object. */
export class LogReader {
  provider: Provider | null
  session?: GrokSession
  private lost = 0
  private tail = ''
  private n = 0
  private early: string[] = []
  private whole?: string[]
  /** Set once a file has shown that it holds one object per line. */
  private rows = false
  private codex: CodexParser
  private gemini: GeminiParser

  constructor(private file: string, provider: Provider | null = null) {
    this.provider = provider
    this.codex = new CodexParser(file)
    this.gemini = new GeminiParser(file)
  }

  get broken() { return this.lost + this.codex.bad + this.gemini.bad }
  /** Pass these to UsageCollector.addAll after the file has been read successfully. */
  get removedGemini(): ReadonlySet<string> { return this.gemini.removed }

  push(chunk: string): UsageRecord[] {
    const parts = (this.tail + chunk).split('\n')
    this.tail = parts.pop()!
    return parts.flatMap((l) => this.line(l))
  }

  end(): UsageRecord[] {
    let last = this.tail ? this.line(this.tail) : []
    this.tail = ''
    if (this.whole) {
      const lines = this.whole
      const text = lines.join('\n')
      const row = parse(text)
      this.whole = undefined
      if (!row) last = this.perLine(lines)
      else {
        this.provider ??= providerOf(row)
        if (this.provider) last = this.read(text, row)
      }
    }
    return [...last, ...this.codex.end(), ...this.gemini.end()]
  }

  /** The first line was damaged, not the start of one big object. Everything after it still counts. */
  private perLine(lines: string[]): UsageRecord[] {
    this.whole = undefined
    this.rows = true
    this.lost++
    const out = lines.slice(1).flatMap((l) => this.line(l))
    // Without one good row there is no telling whose log this is.
    if (!this.n) this.provider = null
    return out
  }

  private line(l: string): UsageRecord[] {
    if (this.whole) {
      const trimmed = l.trimStart()
      if (!trimmed) return []
      const previous = this.whole.at(-1)!
      this.whole.push(l)
      // A nested object may start at any column, but only after an array opener,
      // separator or property name and colon. Otherwise resume streaming JSONL.
      if (trimmed.startsWith('{') && !['[', ',', ':'].includes(previous.trimEnd().slice(-1))) return this.perLine(this.whole)
      return []
    }
    if (this.provider && this.n) return this.read(l)
    if (!l.trim()) return []
    const row = parse(l)
    if (!this.rows && l.trimStart().startsWith('{') && row === undefined) {
      this.whole = [l]
      return []
    }
    this.provider ??= providerOf(row)
    if (!this.provider) { this.early.push(l); return [] }
    const early = this.early.splice(0).flatMap((x) => this.read(x))
    return early.concat(this.read(l, row))
  }

  private read(l: string, row?: any): UsageRecord[] {
    const n = this.n++
    const bad = () => { this.lost++ }
    if (this.provider === 'gemini' || this.provider === 'grok') {
      if (!row && !l.trim()) return []
      row ??= parse(l)
      if (!row) { bad(); return [] }
      if (this.provider === 'gemini') this.gemini.row(row)
      else {
        this.session = grokSession(row)
        return grokRecords(row, this.file, bad)
      }
      return []
    }
    if (this.provider === 'codex') this.codex.line(l, n)
    const out = this.provider === 'claude' ? parseClaudeLine(l, { file: this.file, line: n, bad }) : []
    if (!out.length && /"usage"|"token_/.test(l) && parse(l) === undefined) bad()
    return out
  }
}
