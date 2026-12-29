import { band, type UsageRecord } from './types'

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

interface ClaudeUsage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number }
  output_tokens_details?: { thinking_tokens?: number }
  speed?: string
  iterations?: unknown
}

const promptOf = (u: ClaudeUsage) => num(u.input_tokens) + num(u.cache_read_input_tokens) + num(u.cache_creation_input_tokens)

function toRecord(u: ClaudeUsage, base: { key: string; ts: number; model: string; project: string; req?: string }): UsageRecord {
  const total = num(u.cache_creation_input_tokens)
  const long = num(u.cache_creation?.ephemeral_1h_input_tokens)
  const split = num(u.cache_creation?.ephemeral_5m_input_tokens)
  // Older logs only have the total. Those writes were all 5 minute writes.
  const short = split || Math.max(0, total - long)
  const input = num(u.input_tokens)
  const cacheRead = num(u.cache_read_input_tokens)
  // One reply can take several passes. The totals add them up, but the long prompt price goes by the size of each prompt.
  const passes = Array.isArray(u.iterations) ? u.iterations.filter((x: any) => x?.type === 'message').map(promptOf) : []
  return {
    ...base,
    provider: 'claude',
    input,
    output: num(u.output_tokens),
    cacheRead,
    cacheWriteShort: short,
    cacheWriteLong: long,
    reasoning: num(u.output_tokens_details?.thinking_tokens),
    ctx: band(passes.length ? Math.max(...passes) : input + cacheRead + short + long),
    fast: u.speed === 'fast',
  }
}

/** Claude Code writes one JSON object per line; usage sits on assistant messages. */
export function parseClaudeLine(line: string, where: { file: string; line: number; bad?: () => void }): UsageRecord[] {
  if (!line.includes('"usage"') || !line.includes('"assistant"')) return []
  let row: any
  try {
    row = JSON.parse(line)
  } catch {
    return []
  }
  // Sub-agent progress rows nest the message one level down.
  const holder = row?.type === 'assistant' ? row : row?.data?.message?.type === 'assistant' ? row.data.message : null
  const msg = holder?.message
  if (!msg?.usage || typeof msg.model !== 'string' || msg.model === '<synthetic>') return []
  const ts = Date.parse(holder.timestamp ?? row.timestamp ?? '')
  if (!Number.isFinite(ts)) { where.bad?.(); return [] }
  const id = typeof msg.id === 'string' ? msg.id : null
  const req = typeof holder.requestId === 'string' ? holder.requestId : typeof row.requestId === 'string' ? row.requestId : undefined
  const key = id ? `claude:${id}` : `claude:${where.file}:${where.line}`
  const cwd = typeof row.cwd === 'string' ? row.cwd : 'unknown'
  const main = toRecord(msg.usage, { key, ts, model: msg.model, project: cwd, req })
  const out = [main]
  // A second model consulted mid-reply is billed on its own and is not in the top-level numbers.
  if (Array.isArray(msg.usage.iterations)) {
    msg.usage.iterations.forEach((it: any, i: number) => {
      if (it?.type === 'advisor_message' && typeof it.model === 'string') {
        out.push(toRecord(it, { key: `${key}:advisor${i}`, ts, model: it.model, project: cwd, req }))
      }
    })
  }
  return out.filter((r) => r.input + r.output + r.cacheRead + r.cacheWriteShort + r.cacheWriteLong > 0)
}

export function parseClaudeText(text: string, file: string): UsageRecord[] {
  const out: UsageRecord[] = []
  let n = 0
  for (const line of text.split('\n')) out.push(...parseClaudeLine(line, { file, line: n++ }))
  return out
}
