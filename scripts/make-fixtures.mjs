// Writes the sample logs used by the token tests. The expected totals are worked out by hand in docs/token-check.md.
import { writeFileSync } from 'node:fs'
import { zstdCompressSync } from 'node:zlib'

const home = new URL('../tests/fixtures/home/', import.meta.url)
const put = (p, data) => writeFileSync(new URL(p, home), data)
const lines = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n'

const claude = (id, model, usage, over = {}) => ({
  parentUuid: null, isSidechain: false, type: 'assistant', uuid: `u-${id}-${Math.abs(usage.output_tokens)}`,
  timestamp: '2026-12-01T15:00:00.000Z', cwd: '/Users/me/harbor', sessionId: '11111111-aaaa', version: '2.1.358',
  requestId: `req_${id}`,
  message: { id: `msg_${id}`, type: 'message', role: 'assistant', model, content: [{ type: 'text', text: '...' }], usage },
  ...over,
})
const A = (output) => ({
  input_tokens: 1000, output_tokens: output, cache_read_input_tokens: 20000, cache_creation_input_tokens: 6000,
  cache_creation: { ephemeral_5m_input_tokens: 4000, ephemeral_1h_input_tokens: 2000 }, speed: 'standard',
})
const user = { type: 'user', uuid: 'u-0', timestamp: '2026-12-01T14:59:00.000Z', cwd: '/Users/me/harbor', sessionId: '11111111-aaaa', message: { role: 'user', content: 'hello' } }

put('.claude/projects/-Users-me-harbor/11111111-aaaa.jsonl', lines([
  user,
  claude('A', 'claude-opus-5-6', A(120)),
  claude('A', 'claude-opus-5-6', A(500)),
  claude('A', 'claude-opus-5-6', A(500)),
  claude('X', '<synthetic>', { input_tokens: 0, output_tokens: 0 }),
  claude('D', 'claude-nova-9', { input_tokens: 100, output_tokens: 50 }),
]))
put('.claude/projects/-Users-me-harbor/11111111-aaaa/subagents/agent-b.jsonl', lines([
  claude('B', 'claude-haiku-5-5', { input_tokens: 50000, output_tokens: 1000, cache_read_input_tokens: 60000, cache_creation_input_tokens: 0 }, { isSidechain: true, timestamp: '2026-12-02T15:00:00.000Z' }),
]))
// A resumed session copies the earlier reply into the new file.
put('.claude/projects/-Users-me-harbor/22222222-bbbb.jsonl', lines([
  claude('A', 'claude-opus-5-6', A(500), { sessionId: '22222222-bbbb' }),
  claude('E', 'claude-sonnet-4-5-20250929', { input_tokens: 2000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 1000 }, { sessionId: '22222222-bbbb', cwd: '/Users/me/atlas', timestamp: '2026-12-02T16:00:00.000Z' }),
]))

const t = (i, c, o, extra = {}) => ({ input_tokens: i, cached_input_tokens: c, output_tokens: o, reasoning_output_tokens: 0, total_tokens: i + o, ...extra })
const count = (ts, last, total) => ({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: last, model_context_window: 272000 }, rate_limits: null } })
const e1 = count('2026-12-02T10:01:00.000Z', t(10000, 4000, 800), t(10000, 4000, 800))
const e2 = count('2026-12-02T10:02:00.000Z', t(12000, 10000, 200), t(22000, 14000, 1000))
const legacy = lines([
  { timestamp: '2026-12-02T10:00:00.000Z', type: 'session_meta', payload: { id: 'thread-1', session_id: 'thread-1', timestamp: '2026-12-02T10:00:00.000Z', cwd: '/Users/me/atlas', originator: 'codex_cli_rs', cli_version: '0.120.0' } },
  { timestamp: '2026-12-02T10:00:01.000Z', type: 'turn_context', payload: { cwd: '/Users/me/atlas', model: 'gpt-5.3-codex', approval_policy: 'on-request' } },
  { timestamp: '2026-12-02T10:00:02.000Z', type: 'event_msg', payload: { type: 'token_count', info: null, rate_limits: {} } },
  e1, { ...e1, timestamp: '2026-12-02T10:01:01.000Z' }, e2, { ...e2, timestamp: '2026-12-02T10:02:01.000Z' },
])
put('.codex/sessions/2026/12/02/rollout-2026-12-02T10-00-00-thread-1.jsonl', legacy)
// The same session, archived. It must not count twice.
put('.codex/archived_sessions/rollout-2026-12-02T10-00-00-thread-1.jsonl', legacy)

const rec = (ts, id, usage) => ({ timestamp: ts, type: 'token_usage_record', payload: { thread_id: 'thread-2', turn_id: 't', session_id: 'thread-2', root_turn_id: 't', response_id: id, model: 'gpt-6.2-sol', usage, turn_token_usage: usage, thread_token_usage: usage } })
const u1 = t(5000, 1000, 300, { cache_write_input_tokens: 2000 })
const u2 = t(300000, 250000, 1000)
put('.codex/sessions/2026/12/02/rollout-2026-12-02T11-00-00-thread-2.jsonl.zst', zstdCompressSync(Buffer.from(lines([
  { timestamp: '2026-12-02T11:00:00.000Z', type: 'session_meta', payload: { id: 'thread-2', session_id: 'thread-2', timestamp: '2026-12-02T11:00:00.000Z', cwd: '/Users/me/harbor', originator: 'codex-tui', cli_version: '0.160.0' } },
  { timestamp: '2026-12-02T11:00:01.000Z', type: 'turn_context', payload: { cwd: '/Users/me/harbor', model: 'gpt-6.2-sol' } },
  rec('2026-12-02T11:01:00.000Z', 'resp_1', u1), count('2026-12-02T11:01:00.100Z', u1, u1),
  rec('2026-12-02T11:02:00.000Z', 'resp_2', u2), count('2026-12-02T11:02:00.100Z', u2, t(305000, 251000, 1300)),
]))))
console.log('fixtures written')
