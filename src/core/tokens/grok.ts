import { band, type UsageRecord } from './types'

const num = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0
const counts = ['inputTokens', 'outputTokens', 'cachedReadTokens', 'cacheCreationTokens', 'reasoningTokens', 'modelCalls']

// Bound work on a single untrusted turn before sorting or serializing any fields.
function validModel(id: string, usage: any) {
  return id.length <= 256 && usage && typeof usage === 'object' && !Array.isArray(usage)
    && counts.every((k) => usage[k] == null || (Number.isSafeInteger(usage[k]) && usage[k] >= 0))
}

function projectName(file: string) {
  const cwd = file.split(/[\\/]/).at(-3)
  if (!cwd) return 'unknown'
  try { return decodeURIComponent(cwd) } catch { return 'unknown' }
}

export interface GrokSession {
  id: string
  child: boolean
  cwd?: string
}

/** A summary or parent metadata file can identify a child. The usage file alone cannot. */
export function grokSession(row: any): GrokSession | undefined {
  if (typeof row?.info?.id === 'string' && ('session_kind' in row || 'session_summary' in row)) {
    const child = typeof row.session_kind === 'string' && row.session_kind.startsWith('subagent')
    const cwd = typeof row.info.cwd === 'string' ? row.info.cwd : undefined
    return { id: row.info.id, child, cwd }
  }
  if (typeof row?.subagent_id === 'string' && typeof row.child_session_id === 'string' && typeof row.parent_session_id === 'string') {
    return { id: row.child_session_id, child: true }
  }
}

export function grokRecords(row: any, file: string, bad: () => void): UsageRecord[] {
  const out: UsageRecord[] = []
  if (!Array.isArray(row?.turns) || typeof row.sessionId !== 'string') return out
  if (row.sessionId.length > 256) { bad(); return out }
  const project = projectName(file)
  for (const turn of row.turns) {
    const models = turn?.modelUsage
    if (!models || typeof models !== 'object' || Array.isArray(models)) {
      if (turn?.inputTokens || turn?.outputTokens) bad()
      continue
    }
    const ts = typeof turn.endedAt === 'string' && turn.endedAt.length <= 128 ? Date.parse(turn.endedAt) : NaN
    if (!Number.isFinite(ts) || !Number.isSafeInteger(turn.turnNumber)) { bad(); continue }
    // Copies keep the turn number, full timestamp and per-model counts, even in a new workspace.
    const ids = Object.keys(models)
    if (ids.length > 256 || ids.some((id) => !validModel(id, models[id]))) { bad(); continue }
    const signature = ids.sort().map((id) => [id, ...counts.map((k) => models[id][k])])
    const key = 'grok:' + JSON.stringify([turn.turnNumber, turn.endedAt, signature])
    for (const model of ids) {
      const u = models[model]
      const prompt = num(u.inputTokens)
      const output = num(u.outputTokens)
      if (!prompt && !output) continue
      const cacheRead = Math.min(prompt, num(u.cachedReadTokens))
      const cacheWriteShort = Math.min(prompt - cacheRead, num(u.cacheCreationTokens))
      const ticks = num(u.costUsdTicks)
      // A partial turn can still have a complete charge for one of its models.
      const knownUsage = !u.usageIsIncomplete && !turn.usageIsIncomplete
      const complete = knownUsage && !u.costIsPartial && !(ids.length === 1 && turn.costIsPartial)
      out.push({
        key, provider: 'grok', grokSession: row.sessionId, ts, model, project,
        input: prompt - cacheRead - cacheWriteShort, output, cacheRead, cacheWriteShort, cacheWriteLong: 0,
        reasoning: num(u.reasoningTokens), calls: num(u.modelCalls),
        // Only a single call identifies the prompt size, including cache reads and writes.
        ctx: knownUsage && u.modelCalls === 1 ? band(prompt) : 0, fast: false,
        ...(ticks > 0 && complete && { billed: ticks / 1e10 }),
      })
    }
  }
  return out
}
