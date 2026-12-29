import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdCompressSync } from 'node:zlib'
import { buildSync } from 'esbuild'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLogs, logRoots } from '../electron/logs'
import { createScanner, readLog } from '../electron/logs-scan'
import { DEFAULT_PRICES, indexPrices } from '../src/core/tokens/pricing'
import { totals } from '../src/core/tokens/report'

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url))
const prices = indexPrices(DEFAULT_PRICES)
const timestamp = '2026-12-20T12:00:00'
const claude = (id: string, n: number) => JSON.stringify({
  type: 'assistant', timestamp, message: { id, model: 'claude-opus-5-6', usage: { input_tokens: n } },
}) + '\n'

let home: string
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'pharos-logs-')) })
afterEach(() => { rmSync(home, { recursive: true, force: true }) })
const roots = () => logRoots({ HOME: home }, 'darwin')
function put(name: string, data: string | Buffer) {
  const path = join(home, name)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data)
  return path
}

describe('desktop log worker', () => {
  it('matches all four hand calculations, including archived, compressed, migrated and folded copies', async () => {
    cpSync(join(fixtures, 'home'), home, { recursive: true })
    cpSync(join(fixtures, 'extra/gemini'), join(home, '.gemini'), { recursive: true })
    cpSync(join(fixtures, 'extra/grok'), join(home, '.grok'), { recursive: true })
    const workerPath = join(home, 'logs-worker.cjs')
    buildSync({ entryPoints: ['electron/logs-worker.ts'], outfile: workerPath, bundle: true, platform: 'node', format: 'cjs', target: 'node22' })
    const logs = createLogs({ env: { HOME: home }, platform: 'darwin', workerPath })
    try {
      const pending = logs.tokens()
      expect(logs.tokens()).toBe(pending)
      const first = await pending
      if (!first.ok) throw new Error(first.error)
      const { buckets, files, roots, errors, duplicates } = first.data
      const t = totals(buckets, prices)
      expect(t).toMatchObject({
        tokens: 1_012_750, requests: 17, input: 263_100, output: 10_650, cacheRead: 709_000,
        cacheWrite: 30_000, unpricedTokens: 150, billed: 0.123,
      })
      expect(t.cost).toBeCloseTo(1.17565, 10)
      for (const [provider, count, cost] of [
        ['claude', 142650, 0.10925], ['codex', 329300, 0.30755], ['gemini', 227000, 0.3279], ['grok', 313800, 0.43095],
      ] as const) {
        const part = totals(buckets.filter((b) => b.provider === provider), prices)
        expect(part.tokens).toBe(count)
        expect(part.cost).toBeCloseTo(cost, 10)
      }
      expect(duplicates).toBeGreaterThan(0)
      expect(roots.map((r) => [r.provider, r.found, r.files])).toEqual([
        ['claude', true, 3], ['claude', false, 0], ['codex', true, 2], ['codex', true, 1],
        ['gemini', true, 3], ['grok', true, 3],
      ])
      expect(files).toBe(12)
      expect(errors).toEqual([expect.stringMatching(/Could not read 1 entry/), 'Skipped 1 damaged log row.', expect.stringMatching(/2 Grok sessions/)])
      expect(await logs.tokens()).toMatchObject({ ok: true, data: { buckets, files, roots, errors, duplicates } })
      put('.config/claude/projects/new.jsonl', claude('fresh', 5))
      const next = await logs.tokens()
      if (!next.ok) throw new Error(next.error)
      expect(totals(next.data.buckets, prices).tokens).toBe(1_012_755)
    } finally { logs.stop() }
  })

  it('settles callers on worker failure and shutdown and allows a fresh start', async () => {
    const workerPath = join(home, 'missing.cjs')
    const logs = createLogs({ env: { HOME: home }, platform: 'linux', workerPath })
    try {
      expect(await logs.tokens()).toEqual({ ok: false, error: expect.any(String) })
      put('missing.cjs', "require('node:worker_threads').parentPort.on('message', () => {})")
      const pending = logs.tokens()
      logs.stop()
      expect(await pending).toMatchObject({ ok: false })
      rmSync(workerPath)
      expect(await logs.tokens()).toMatchObject({ ok: false })
    } finally { logs.stop() }
  })
})

describe('read-only discovery', () => {
  it('honours USERPROFILE and all four provider overrides, including both Codex folders', () => {
    const env = { HOME: join(home, 'other'), USERPROFILE: home }
    expect(logRoots(env, 'win32')).toEqual(roots())
    const custom = logRoots({
      ...env, CLAUDE_CONFIG_DIR: join(home, 'a'), CODEX_HOME: join(home, 'b'),
      GEMINI_CLI_HOME: join(home, 'c'), GROK_HOME: join(home, 'd'),
    }, 'win32')
    expect(custom.map((r) => r.path)).toEqual(['a/projects', 'b/sessions', 'b/archived_sessions', 'c/.gemini/tmp', 'd/sessions'].map((r) => join(home, r)))
    put('.claude/projects/ignored.jsonl', claude('default', 1))
    put('a/projects/d/ok.jsonl', claude('override', 2))
    mkdirSync(join(home, 'd/sessions'), { recursive: true })
    const result = createScanner(custom)()
    expect(result.roots.map((r) => r.found)).toEqual([true, false, false, false, true])
    expect(result.buckets).toMatchObject([{ input: 2 }])
    expect(result.errors).toEqual([])
  })

  it('skips links, unrelated files and directories outside the provider patterns', () => {
    const elsewhere = put('other/log.jsonl', claude('outside', 100))
    put('.claude/projects/ok.jsonl', claude('ok', 3))
    symlinkSync(dirname(elsewhere), join(home, '.claude/projects/link'), 'junction')
    if (process.platform !== 'win32') symlinkSync(elsewhere, join(home, '.claude/projects/link.jsonl'))
    for (const name of ['.claude/projects/not.json', '.codex/sessions/log.zst', '.gemini/tmp/x/chats/notes.jsonl',
      '.gemini/tmp/x/chats/main/deeper/wrong.jsonl', '.gemini/tmp/x/other/session-no.json',
      '.grok/sessions/a/b/other.json', '.grok/sessions/a/usage.json']) put(name, 'unrelated')
    const read = vi.fn(readLog)
    expect(createScanner(roots(), read)()).toMatchObject({ files: 1, errors: [], buckets: [{ input: 3 }] })
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('repeated scans', () => {
  it('reuses only unchanged files and replaces counts on append, same-size rewrite, truncation and deletion', () => {
    const active = put('.claude/projects/active.jsonl', claude('reply', 2))
    put('.config/claude/projects/resume.jsonl', claude('reply', 2))
    const read = vi.fn(readLog)
    const scan = createScanner(roots(), read)
    expect(scan()).toMatchObject({ files: 2, duplicates: 1, buckets: [{ input: 2 }] })
    scan()
    expect(read).toHaveBeenCalledTimes(2)
    const old = statSync(active).mtime
    appendFileSync(active, claude('reply', 9) + claude('next', 4))
    utimesSync(active, old, old)
    expect(scan()).toMatchObject({ duplicates: 2, buckets: [{ input: 13 }] })
    expect(read).toHaveBeenCalledTimes(3)
    writeFileSync(active, claude('reply', 7) + claude('next', 4))
    utimesSync(active, old, new Date(+old + 5000))
    expect(scan().buckets).toMatchObject([{ input: 11 }])
    writeFileSync(active, '')
    expect(scan().buckets).toMatchObject([{ input: 2 }])
    rmSync(join(home, '.config'), { recursive: true })
    expect(scan()).toMatchObject({ files: 1, buckets: [], duplicates: 0 })
    expect(read).toHaveBeenCalledTimes(5)
  })

  it('drops failed reads and vanished files, retries errors, and keeps private text out of errors', () => {
    const bad = put('.claude/projects/locked.jsonl', claude('a', 3))
    const gone = put('.claude/projects/gone.jsonl', claude('b', 5))
    put('.claude/projects/good.jsonl', claude('c', 7))
    let fail = false
    const scan = createScanner(roots(), (path, provider, stat) => {
      if (fail && path === bad) throw new Error('private text')
      if (fail && path === gone) rmSync(path)
      return readLog(path, provider, stat)
    })
    expect(scan().buckets).toMatchObject([{ input: 15 }])
    fail = true
    appendFileSync(bad, '\n')
    appendFileSync(gone, '\n')
    const result = scan()
    expect(result).toMatchObject({ files: 1, buckets: [{ input: 7 }], errors: [expect.stringContaining('2 entries')] })
    expect(JSON.stringify(result)).not.toContain('private text')
    fail = false
    expect(scan()).toMatchObject({ files: 2, buckets: [{ input: 10 }], errors: [] })
  })

  it('handles split UTF-8, a torn last line and later Gemini corrections across cached files', () => {
    const base = '.gemini/tmp/atlas/chats/session-one'
    const msg = { type: 'gemini', id: 'a', timestamp, model: 'm', tokens: { input: 8 } }
    put(base + '.json', JSON.stringify({ sessionId: 's', messages: [msg] }))
    const row = JSON.stringify({ ...msg, model: '🌊', tokens: { input: 3 } })
    const current = put(base + '.jsonl', ' '.repeat(65535 - row.indexOf('🌊')) + row + '\n{"type":')
    const scan = createScanner(roots())
    expect(scan()).toMatchObject({ buckets: [{ input: 3, model: '🌊' }], errors: ['Skipped 1 damaged log row.'] })
    appendFileSync(current, '"gemini","id":"a","tokens":null}\n')
    expect(scan()).toMatchObject({ buckets: [], errors: [] })
    put('.claude/projects/new.jsonl', claude('c', 5))
    expect(scan().buckets).toMatchObject([{ provider: 'claude', input: 5 }])
    rmSync(current)
    expect(totals(scan().buckets, prices).tokens).toBe(13)
  })

  it('reconciles Grok subagent metadata and summaries even when only the metadata changes', () => {
    const base = '.grok/sessions/project/'
    const turn = { turnNumber: 1, endedAt: timestamp, modelUsage: { m: { inputTokens: 17 } } }
    put(base + 'child/usage.json', JSON.stringify({ sessionId: 'child', turns: [turn] }))
    const scan = createScanner(roots())
    expect(scan()).toMatchObject({ files: 1, buckets: [{ input: 17 }], errors: [expect.stringContaining('1 Grok session')] })
    const meta = put(base + 'parent/subagents/s/meta.json', JSON.stringify({ child_session_id: 'child', parent_session_id: 'p', subagent_id: 's' }))
    expect(scan()).toMatchObject({ files: 1, buckets: [], errors: [] })
    put(base + 'child/summary.json', JSON.stringify({ info: { id: 'child', cwd: 'work' }, session_kind: 'main', sessionId: 'other', turns: [turn] }))
    expect(scan().buckets).toEqual([])
    rmSync(meta)
    expect(scan()).toMatchObject({ files: 1, buckets: [{ project: 'work', input: 17 }], errors: [] })
  })

  it('discards a torn compressed stream as a whole and reads it again when complete', () => {
    const record = JSON.stringify({ type: 'token_usage_record', timestamp, payload: { response_id: 'a', model: 'm', usage: { input_tokens: 11, output_tokens: 2 } } })
    const frame = zstdCompressSync(Buffer.from(record + '\n'))
    const packed = put('.codex/archived_sessions/session.jsonl.zst', Buffer.concat([frame, frame.subarray(0, 6)]))
    const scan = createScanner(roots())
    expect(scan()).toMatchObject({ files: 0, buckets: [], errors: [expect.any(String)] })
    appendFileSync(packed, frame.subarray(6))
    expect(scan()).toMatchObject({ files: 1, buckets: [{ input: 11, output: 2 }], errors: [] })
  })
})
