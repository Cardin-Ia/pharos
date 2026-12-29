import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { parseClaudeText } from '../src/core/tokens/claude'
import { parseCodexText, sniffProvider } from '../src/core/tokens/codex'
import { UsageCollector } from '../src/core/tokens/collector'
import { costOf, DEFAULT_PRICES, indexPrices, normalizeModel } from '../src/core/tokens/pricing'
import { budgetStep, groupBy, series, totals, unknownModels } from '../src/core/tokens/report'

const home = new URL('./fixtures/home/', import.meta.url).pathname
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const read = (f: string) => (f.endsWith('.zst') ? zstdDecompressSync(readFileSync(f)).toString() : readFileSync(f, 'utf8'))
const prices = indexPrices(DEFAULT_PRICES)

function collect(which: 'claude' | 'codex' | 'both') {
  const c = new UsageCollector()
  if (which !== 'codex') for (const f of walk(join(home, '.claude'))) c.addAll(parseClaudeText(read(f), f))
  if (which !== 'claude') for (const f of walk(join(home, '.codex'))) c.addAll(parseCodexText(read(f), f))
  return c
}

// Every number below is worked out by hand in docs/token-check.md.
describe('sample logs against the hand calculation', () => {
  it('Claude totals', () => {
    const c = collect('claude')
    expect(c.size).toBe(4)
    const t = totals(c.buckets(), prices)
    expect(t).toMatchObject({ input: 53_100, output: 2_550, cacheRead: 80_000, cacheWrite: 7_000, requests: 4, unpricedTokens: 150 })
    expect(t.cost).toBeCloseTo(0.10925, 10)
  })
  it('Codex totals, with the archived copy and repeated rows ignored', () => {
    const c = collect('codex')
    expect(c.size).toBe(4)
    const t = totals(c.buckets(), prices)
    expect(t).toMatchObject({ input: 60_000, output: 2_300, cacheRead: 265_000, cacheWrite: 2_000, requests: 4, unpricedTokens: 0 })
    expect(t.cost).toBeCloseTo(0.30755, 10)
  })
  it('grand total', () => {
    expect(totals(collect('both').buckets(), prices).cost).toBeCloseTo(0.4168, 10)
  })
  it('names the unknown model instead of pricing it at zero', () => {
    const b = collect('both').buckets()
    expect(unknownModels(b, prices)).toEqual(['claude-nova-9'])
    expect(groupBy(b, 'model', prices).find((m) => m.name === 'claude-nova-9')!.priced).toBe(false)
  })
  it('splits by project', () => {
    const p = groupBy(collect('both').buckets(), 'project', prices)
    expect(p.map((x) => x.name).sort()).toEqual(['/Users/me/atlas', '/Users/me/harbor'])
    expect(p.find((x) => x.name === '/Users/me/atlas')!.cost).toBeCloseTo(0.02475 + 0.0224 + 0.00805, 10)
  })
})

describe('edge cases', () => {
  it('keeps the finished copy of a streamed reply', () => {
    const b = collect('claude').buckets().find((x) => x.model === 'claude-opus-5-6')!
    expect(b.output).toBe(500)
    expect(b.requests).toBe(1)
  })
  it('understands model name variants', () => {
    expect(normalizeModel('us.anthropic.claude-opus-4-5-20251101-v1:0')).toBe('claude-opus-4-5')
    expect(normalizeModel('claude-opus-5-6[1m]')).toBe('claude-opus-5-6')
    expect(normalizeModel('claude-opus-4-5@20251101')).toBe('claude-opus-4-5')
    expect(normalizeModel('openai/gpt-5.4-2026-03-05')).toBe('gpt-5.4')
  })
  it('doubles the price in fast mode', () => {
    const base = { day: '2026-12-01', provider: 'claude' as const, model: 'claude-opus-5-5', project: 'x', ctx: 0 as const, input: 1e6, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, requests: 1 }
    expect(costOf({ ...base, fast: false }, prices)!.total).toBe(4)
    expect(costOf({ ...base, fast: true }, prices)!.total).toBe(8)
  })
  it('survives broken lines', () => {
    expect(parseClaudeText('{"type":"assistant","usage"\nnot json\n', 'x')).toEqual([])
    expect(parseCodexText('{"type":"token_count"\n\n', 'x')).toEqual([])
  })
  it('recognises which tool wrote a file', () => {
    const files = walk(home)
    expect(sniffProvider(read(files.find((f) => f.includes('.claude'))!))).toBe('claude')
    expect(sniffProvider(read(files.find((f) => f.endsWith('.zst'))!))).toBe('codex')
  })
  it('fills quiet days with zeros and passes budget steps once', () => {
    const s = series([], 'day', 7, prices, new Date(2026, 11, 7))
    expect(s).toHaveLength(7)
    expect(s[6]!.key).toBe('2026-12-07')
    expect([10, 50, 79, 80, 140].map((c) => budgetStep(c, 100))).toEqual([0, 50, 50, 80, 100])
    expect(budgetStep(5, 0)).toBe(0)
  })
})
