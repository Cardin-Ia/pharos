import type { UsageBucket } from './types'

/** What one cloud session used, out of the file it made. */
export interface CloudUse { id: string; at: number; replies: number; buckets: UsageBucket[] }

/** The first line of a usage file. It tells the file apart from a normal log and says which session it is, so a newer one takes its place. */
export function cloudId(first: string): string | null {
  try {
    const j = JSON.parse(first)
    return j?.pharos === 'usage' && typeof j.session === 'string' && /^[\w-]{1,80}$/.test(j.session) ? j.session : null
  } catch { return null }
}

/** This computer's use and that of the cloud sessions, as one list. */
export function withCloud(base: UsageBucket[] | null | undefined, cloud: CloudUse[] | undefined): UsageBucket[] | null {
  if (!cloud?.length) return base ?? null
  return [...(base ?? []), ...cloud.flatMap((c) => c.buckets)]
}

/** Runs inside the cloud session. Only numbers, model names, times and ids leave it: no words, file names or project names. */
export const CLOUD_SCRIPT = `const fs = require('fs'), path = require('path'), os = require('os')
const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects')
const files = fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).map((f) => path.join(root, String(f))).filter((f) => f.endsWith('.jsonl')) : []
const numbers = (u) => {
  const o = {}
  for (const k of ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens', 'thinking_tokens']) if (typeof u[k] === 'number') o[k] = u[k]
  for (const k of ['cache_creation', 'output_tokens_details']) if (u[k] && typeof u[k] === 'object') o[k] = numbers(u[k])
  for (const k of ['speed', 'type', 'model']) if (typeof u[k] === 'string') o[k] = u[k]
  if (Array.isArray(u.iterations)) o.iterations = u.iterations.filter(Boolean).map(numbers)
  return o
}
const rows = new Set(), born = []
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\\n')
  let first = ''
  for (const line of lines) {
    let j
    try { j = JSON.parse(line) } catch { continue }
    if (!first && j.timestamp && !f.includes('subagents')) { first = j.timestamp; born.push([first, path.basename(f, '.jsonl')]) }
    const a = j.type === 'assistant' ? j : j.data && j.data.message && j.data.message.type === 'assistant' ? j.data.message : null
    const m = a && a.message
    if (!m || !m.usage || typeof m.model !== 'string') continue
    rows.add(JSON.stringify({ type: 'assistant', timestamp: a.timestamp || j.timestamp, cwd: 'Cloud session', requestId: a.requestId || j.requestId, message: { id: m.id, model: m.model, usage: numbers(m.usage) } }))
  }
}
born.sort()
if (!rows.size) { console.error('No usage found in ' + root); process.exit(1) }
const out = path.resolve('pharos-usage-' + born[0][1].slice(0, 8) + '.jsonl')
fs.writeFileSync(out, [JSON.stringify({ pharos: 'usage', session: born[0][1] }), ...rows].join('\\n') + '\\n')
console.log(out + ' holds ' + rows.size + ' rows')
`

/** What to paste into a cloud session. */
export const CLOUD_REQUEST = `Please make my Pharos usage file. Run the script below with Node in this session, then send me the .jsonl file it writes. It copies only token counts, model names, times and ids out of this session's own log, no messages or code. Do not commit the file.

\`\`\`sh
node - <<'PHAROS'
${CLOUD_SCRIPT}PHAROS
\`\`\`
`
