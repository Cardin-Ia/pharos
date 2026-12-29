import { band, type UsageRecord } from './types'

const num = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0
const fields = ['input', 'output', 'cached', 'tool', 'thoughts']

function projectName(file: string) {
  const folder = /(?:^|[\\/])([^\\/]+)[\\/]chats[\\/]/.exec(file)?.[1]
  return folder && !/^[a-f0-9]{32,}$/i.test(folder) ? folder : 'unknown'
}

/** Keep usage after a rewind or removal. Only a new copy of the message changes its counts. */
export class GeminiParser {
  bad = 0
  private project: string
  private messages = new Map<string, UsageRecord>()
  /** Explicit corrections in the migrated log also supersede older snapshots. */
  readonly removed = new Set<string>()

  constructor(file: string) {
    this.project = projectName(file)
  }

  row(row: any) {
    // Patches only edit content, tool results and the order of visible messages.
    if (!row || row.$patch || row.$rewindTo) return
    const data = row.$set ?? row
    if (Array.isArray(data.directories)) {
      const dir = data.directories.find((d: unknown) => typeof d === 'string' && d.trim())
      if (dir) this.project = dir
    }
    if (Array.isArray(data.messages)) {
      for (const m of data.messages) this.message(m, !row.$set)
    } else if (!row.$set) this.message(row, false)
  }

  private message(m: any, legacy: boolean) {
    if (m?.type !== 'gemini' || typeof m.id !== 'string' || !m.id) return
    const u = m.tokens
    // A copy that says nothing about counts does not take back what was billed.
    if (u === undefined) return
    const key = 'gemini:' + m.id
    if (u !== null && (typeof u !== 'object' || !fields.some((k) => k in u)
      || fields.some((k) => k in u && (!Number.isSafeInteger(u[k]) || u[k] < 0))
      || num(u.cached) > num(u.input))) {
      this.bad++
      return
    }
    if (u === null || fields.every((k) => !u[k])) {
      this.messages.delete(m.id)
      if (!legacy) this.removed.add(key)
      return
    }
    const ts = typeof m.timestamp === 'string' ? Date.parse(m.timestamp) : NaN
    if (!Number.isFinite(ts)) { this.bad++; return }
    const prompt = num(u.input)
    const cacheRead = Math.min(prompt, num(u.cached))
    const input = prompt - cacheRead + num(u.tool)
    const reasoning = num(u.thoughts)
    const output = num(u.output) + reasoning
    if (!legacy) this.removed.delete(key)
    this.messages.set(m.id, {
      key, provider: 'gemini', ts, legacy, project: this.project,
      model: typeof m.model === 'string' && m.model.trim() ? m.model : 'unknown',
      input, cacheRead, output, reasoning, cacheWriteShort: 0, cacheWriteLong: 0,
      ctx: band(input + cacheRead), fast: false,
    })
  }

  end() {
    const out = [...this.messages.values()]
    for (const r of out) r.project = this.project
    this.messages.clear()
    return out
  }
}
