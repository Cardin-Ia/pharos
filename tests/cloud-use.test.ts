import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cloudId, CLOUD_REQUEST, CLOUD_SCRIPT, withCloud } from '../src/core/tokens/cloud'
import { importLogs, tokensOf } from '../src/core/tokens/importer'

const dir = mkdtempSync(join(tmpdir(), 'cloud-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const reply = (id: string, more: object = {}) => JSON.stringify({ type: 'assistant', timestamp: '2026-12-29T10:00:00Z', cwd: '/home/secret-project', requestId: `r-${id}`, message: { id, model: 'claude-opus-5-6', content: [{ type: 'text', text: 'secret words' }], usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 40, cache_creation: { ephemeral_1h_input_tokens: 40, ephemeral_5m_input_tokens: 0 }, note: 'secret note', ...more } } })

describe('the usage file of a cloud session', () => {
  const home = join(dir, 'config'), logs = join(home, 'projects', 'secret-folder', 'abc-1', 'subagents'), out = join(dir, 'out')
  mkdirSync(logs, { recursive: true }); mkdirSync(out)
  const main = join(home, 'projects', 'secret-folder', 'abc-1.jsonl')
  writeFileSync(main, [JSON.stringify({ type: 'user', timestamp: '2026-12-29T09:59:00Z', message: { content: 'secret question' } }), reply('m1'), reply('m1'), reply('m2'), '{cut off'].join('\n'))
  writeFileSync(join(logs, 'agent-1.jsonl'), reply('m3'))
  const run = () => { execFileSync(process.execPath, ['-'], { input: CLOUD_SCRIPT, cwd: out, env: { ...process.env, CLAUDE_CONFIG_DIR: home } }); return readFileSync(join(out, readdirSync(out)[0]!), 'utf8') }

  it('takes only this session, not the others on the same machine', () => {
    const other = join(home, 'projects', 'secret-folder', 'zzz-9.jsonl')
    writeFileSync(other, [JSON.stringify({ type: 'user', timestamp: '2025-01-01T00:00:00Z' }), reply('other')].join('\n'))
    const before = process.env.CLAUDE_CODE_SESSION_ID
    try {
      process.env.CLAUDE_CODE_SESSION_ID = 'abc-1'
      const text = run()
      expect(cloudId(text.split('\n')[0]!)).toBe('abc-1'); expect(text).not.toContain('other'); expect(text).toContain('m3')
    } finally { if (before === undefined) delete process.env.CLAUDE_CODE_SESSION_ID; else process.env.CLAUDE_CODE_SESSION_ID = before; rmSync(other) }
  })
  it('counts what the log itself counts, and holds nothing else', async () => {
    const text = run()
    expect(cloudId(text.split('\n')[0]!)).toBe('abc-1')
    expect(text).not.toMatch(/secret/)
    const a = await importLogs([new File([text], 'usage.jsonl')])
    const b = await importLogs([new File([readFileSync(main)], 'a.jsonl'), new File([readFileSync(join(logs, 'agent-1.jsonl'))], 'b.jsonl')])
    const sum = (r: typeof a) => r.buckets.reduce((n, x) => n + tokensOf(x), 0)
    expect(a.replies).toBe(3); expect(sum(a)).toBe(3 * 155); expect(sum(a)).toBe(sum(b))
    expect(withCloud(b.buckets, [{ id: 'abc-1', at: 1, replies: 3, buckets: a.buckets }])!.reduce((n, x) => n + tokensOf(x), 0)).toBe(6 * 155)
  })
  it('is told apart from a normal log', () => {
    expect(cloudId(reply('m1'))).toBeNull(); expect(cloudId('nonsense')).toBeNull(); expect(cloudId('{"pharos":"usage","session":"../x"}')).toBeNull()
    expect(withCloud(null, [])).toBeNull(); expect(withCloud(undefined, undefined)).toBeNull()
    expect(CLOUD_REQUEST).toContain("<<'PHAROS'")
  })
})
