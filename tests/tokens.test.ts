import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { parseClaudeText } from '../src/core/tokens/claude'
import { parseCodexText } from '../src/core/tokens/codex'
import { UsageCollector } from '../src/core/tokens/collector'
import { importLogs } from '../src/core/tokens/importer'
import { cleanPrice, costOf, DEFAULT_PRICES, indexPrices, mergePrices, normalizeModel } from '../src/core/tokens/pricing'
import { LogReader, rowProvider } from '../src/core/tokens/reader'
import { budgetStart, budgetStep, filterBuckets, futureTokens, groupBy, rangeStart, series, totals, unknownModels, worth } from '../src/core/tokens/report'
import { band, type UsageBucket, type UsageRecord } from '../src/core/tokens/types'
import { parseXaiUsage, xaiUsageRequest } from '../src/core/tokens/xai'

const home = fileURLToPath(new URL('./fixtures/home/', import.meta.url))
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
    expect(unknownModels(b, prices)).toEqual([{ provider: 'claude', id: 'claude-nova-9' }])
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
    const who = (text: string) => { const r = new LogReader('x'); r.push(text); r.end(); return r.provider }
    expect(who(read(files.find((f) => f.includes('.claude'))!))).toBe('claude')
    expect(who(read(files.find((f) => f.endsWith('.zst'))!))).toBe('codex')
    // Spacing does not matter, and neither does a stray line at the top.
    expect(who('not json\n{ "type" : "session_meta", "payload" : { "id" : "s" } }\n')).toBe('codex')
    expect(who('{"hello":"world"}\n')).toBeNull()
  })
  it('fills quiet days with zeros and passes budget steps once', () => {
    const s = series([], 'day', 7, prices, new Date(2026, 11, 7))
    expect(s).toHaveLength(7)
    expect(s[6]!.key).toBe('2026-12-07')
    expect([10, 50, 79, 80, 140].map((c) => budgetStep(c, 100))).toEqual([0, 50, 50, 80, 100])
    expect(budgetStep(5, 0)).toBe(0)
  })
})

const T0 = Date.UTC(2026, 11, 20, 12)
const iso = (s: number) => new Date(T0 + s * 1000).toISOString()
const jl = (...rows: object[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
const meta = (id: string, s: number, from?: string) => ({ type: 'session_meta', timestamp: iso(s), payload: { id, cwd: '/p', ...(from && { forked_from_id: from }) } })
const turn = { type: 'turn_context', timestamp: iso(0), payload: { model: 'gpt-6.2-sol', cwd: '/p' } }
const usage = (n: number) => ({ input_tokens: n, cached_input_tokens: 0, output_tokens: 0, total_tokens: n })
const rec = (id: string, n: number, s: number) => ({ type: 'token_usage_record', timestamp: iso(s), payload: { response_id: id, model: 'gpt-6.2-sol', usage: usage(n) } })
const cnt = (n: number, total: number, s: number) => ({ type: 'event_msg', timestamp: iso(s), payload: { type: 'token_count', info: { last_token_usage: usage(n), total_token_usage: usage(total) } } })
const sum = (...files: string[]) => { const c = new UsageCollector(); files.forEach((f, i) => c.addAll(parseCodexText(f, `f${i}`))); const t = totals(c.buckets(), prices); return [t.input, t.requests] }

describe('Codex files that hold both kinds of usage row', () => {
  it('counts a request once, whichever row came first', () => {
    expect(sum(jl(meta('s', 0), turn, rec('r1', 100, 5), cnt(100, 100, 5.4)))).toEqual([100, 1])
    expect(sum(jl(meta('s', 0), turn, cnt(100, 100, 5), rec('r1', 100, 5.4)))).toEqual([100, 1])
  })
  it('keeps a request only the older row recorded', () => {
    expect(sum(jl(meta('s', 0), turn, cnt(40, 40, 5), rec('r1', 100, 9), cnt(100, 140, 9.3)))).toEqual([140, 2])
    expect(sum(jl(meta('s', 0), turn, rec('r1', 100, 5), cnt(100, 100, 5.2), cnt(40, 140, 9)))).toEqual([140, 2])
  })
  it('keeps two requests of the same size apart', () => {
    expect(sum(jl(meta('s', 0), turn, rec('r1', 100, 5), cnt(100, 100, 5.2), rec('r2', 100, 8), cnt(100, 200, 8.2)))).toEqual([200, 2])
  })
})

describe('forked and copied sessions', () => {
  const parent = jl(meta('a', 0), turn, cnt(100, 100, 5))
  const fork = (id: string, extra: number, at: number) => jl(meta(id, at, 'a'), meta('a', at), turn, cnt(100, 100, at + 0.1), cnt(extra, 100 + extra, at + 60))
  it('two forks of one parent keep their own work and share the rest', () => {
    const all = [parent, fork('b', 25, 100), fork('c', 25, 200)]
    expect(sum(...all)).toEqual([150, 3])
    expect(sum(...all.reverse())).toEqual([150, 3])
  })
  it('still counts the shared part once when the parent file is gone', () => {
    expect(sum(fork('b', 25, 100), fork('c', 25, 200))).toEqual([150, 3])
  })
  const reply = (id: string, req: string | undefined, input: number, output: number, s = 0) => JSON.stringify({ type: 'assistant', timestamp: iso(s), cwd: '/p', sessionId: 's', ...(req && { requestId: req }), message: { id, model: 'claude-opus-5-6', usage: { input_tokens: input, output_tokens: output } } })
  const claude = (...rows: string[]) => { const c = new UsageCollector(); rows.forEach((r, i) => c.addAll(parseClaudeText(r, `f${i}`))); const t = totals(c.buckets(), prices); return [t.tokens, t.requests] }
  it('a Claude reply copied without its request id is one reply', () => {
    const [a, b] = [reply('m1', 'req1', 1000, 10), reply('m1', undefined, 1000, 10)]
    expect(claude(a, b)).toEqual([1010, 1])
    expect(claude(b, a)).toEqual([1010, 1])
  })
  it('two requests that happen to share a message id stay two', () => {
    expect(claude(reply('m1', 'req1', 1000, 10), reply('m1', 'req2', 1000, 10))).toEqual([2020, 2])
  })
  it('puts a reply that crosses midnight on the day it began, whatever order files are read in', () => {
    const night = new Date(2026, 11, 20, 23, 59, 58).getTime()
    const r = (ts: number, output: number): UsageRecord => ({ key: 'k', ts, provider: 'claude', model: 'm', project: 'p', input: 10, output, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, ctx: 0, fast: false })
    for (const order of [[r(night, 1), r(night + 5000, 90)], [r(night + 5000, 90), r(night, 1)]]) {
      const c = new UsageCollector(); c.addAll(order)
      expect(c.buckets().map((b) => [b.day, b.output])).toEqual([['2026-12-20', 90]])
    }
  })
})

describe('copies that do not hold the same rows', () => {
  /** The same files in every order they could be read in. */
  const orders = <T,>(x: T[]): T[][] => (x.length < 2 ? [x] : x.flatMap((v, i) => orders([...x.slice(0, i), ...x.slice(i + 1)]).map((r) => [v, ...r])))
  const each = (files: string[], want: number[]) => { for (const o of orders(files)) expect(sum(...o)).toEqual(want) }
  const total = (n: number, s: number) => ({ type: 'event_msg', timestamp: iso(s), payload: { type: 'token_count', info: { total_token_usage: usage(n) } } })
  it('a rollout copied before its response row was written is still one request', () => {
    each([jl(meta('s', 0), turn, cnt(100, 100, 5)), jl(meta('s', 0), turn, cnt(100, 100, 5), rec('r1', 100, 5.2))], [100, 1])
    each([jl(meta('s', 0), turn, cnt(100, 100, 5)), jl(meta('s', 0), turn, rec('r1', 100, 5), cnt(100, 100, 5.2))], [100, 1])
  })
  it('a row with only a running total adds what the rows before it did not', () => {
    each([jl(meta('s', 0), turn, rec('r1', 100, 5), total(125, 9))], [125, 2])
    each([jl(meta('s', 0), turn, rec('r1', 100, 5), total(100, 5.2), total(125, 9))], [125, 2])
    each([jl(meta('s', 0), turn, rec('r1', 100, 5), rec('r2', 40, 6), cnt(100, 100, 6.1), total(140, 6.2), total(150, 9))], [150, 3])
    each([jl(meta('s', 0), turn, rec('r1', 100, 5), cnt(25, 125, 8), total(225, 12))], [225, 3])
  })
  const parent = jl(meta('a', 0), turn, cnt(100, 100, 5))
  const fork = (id: string, at: number, copy: number, own: number) => jl(meta(id, at, 'a'), meta('a', at), cnt(100, 100, at + copy), cnt(25, 125, at + own))
  it('a fork that answers within a second still counts its own work', () => {
    each([parent, fork('b', 100, 0.05, 1), fork('c', 200, 0.05, 1)], [150, 3])
  })
  it('a fork that takes long to copy its history does not count it again', () => {
    each([parent, fork('b', 100, 2.1, 60), fork('c', 200, 9, 60)], [150, 3])
    // With the first file gone, rows that follow each other without a pause are one copy, however long it took.
    const slow = (id: string, at: number) => jl(meta(id, at, 'a'), meta('a', at), ...Array.from({ length: 30 }, (_, i) => ({ type: 'response_item', timestamp: iso(at + i / 10), payload: {} })), cnt(100, 100, at + 3), cnt(25, 125, at + 60))
    each([slow('b', 100), slow('c', 200)], [150, 3])
  })
  it('work the parent did after a fork is not mistaken for the copied part', () => {
    each([jl(meta('a', 0), turn, cnt(100, 100, 5), cnt(25, 125, 500)), fork('b', 100, 0.05, 1)], [150, 3])
  })
  it('a fork of a fork counts every request once', () => {
    const b = jl(meta('b', 100, 'a'), meta('a', 100), cnt(100, 100, 100.1), cnt(25, 125, 160))
    const c = jl(meta('c', 300, 'b'), meta('b', 300), meta('a', 300), cnt(100, 100, 300.1), cnt(25, 125, 300.2), cnt(7, 132, 360))
    each([parent, b, c], [132, 3])
    each([b, c], [132, 3])
  })
  it('two copies of history whose own file is gone are charged to the earlier day', () => {
    const day = 86400
    const files = [fork('b', day, 0.1, 60), fork('c', 2 * day, 0.1, 60)]
    const days = orders(files).map((o) => { const c = new UsageCollector(); o.forEach((f, i) => c.addAll(parseCodexText(f, `f${i}`))); return JSON.stringify(c.buckets().map((b) => [b.day, b.input])) })
    expect(new Set(days).size).toBe(1)
    expect(JSON.parse(days[0]!)[0][1]).toBe(125)
  })
  it('a running total written before its responses is shared out among them', () => {
    each([jl(meta('s', 0), turn, total(125, 5), rec('r1', 100, 5.1), rec('r2', 25, 5.2))], [125, 2])
    each([jl(meta('s', 0), turn, total(125, 5), rec('r1', 100, 5.1))], [125, 2])
  })
  it('two copies that each explain a different part add up to the whole', () => {
    each([jl(meta('s', 0), turn, rec('r1', 100, 5), total(125, 9)), jl(meta('s', 0), turn, total(125, 9))], [125, 2])
    each([jl(meta('s', 0), turn, rec('r1', 100, 5), total(125, 9)), jl(meta('s', 0), turn, total(100, 5), total(125, 9))], [125, 2])
  })
  it('one running total can cover any number of responses', () => {
    each([jl(meta('s', 0), turn, ...Array.from({ length: 300 }, (_, i) => rec(`r${i}`, 10, i / 10)), total(3000, 40))], [3000, 300])
  })
  it('requests of one size in two turns are two requests', () => {
    each([jl(meta('s', 0), turn, cnt(100, 100, 5), turn, rec('r1', 100, 50))], [200, 2])
  })
  it('two files that do not name their session are two sessions', () => {
    each([jl(turn, cnt(100, 100, 5)), jl(turn, cnt(100, 100, 5))], [200, 2])
  })
  it('a fork that kept the response for something its parent only counted adds nothing', () => {
    const child = jl(meta('b', 100, 'a'), meta('a', 100), rec('r1', 100, 100.05), cnt(100, 100, 100.1))
    each([parent, child], [100, 1])
    each([jl(meta('b', 100, 'a'), meta('a', 100), cnt(100, 100, 100.1)), child], [100, 1])
  })
  it('a row with an impossible time does not hide the good copy after it', () => {
    each([jl(meta('s', 0), turn, { ...cnt(100, 100, 5), timestamp: 'soon' }, cnt(100, 100, 5))], [100, 1])
  })
  it('a count just before midnight keeps its day when another copy also has the response', () => {
    const s = (new Date(2026, 11, 20, 23, 59, 59).getTime() - T0) / 1000
    for (const o of orders([jl(meta('s', s - 60), turn, cnt(100, 100, s)), jl(meta('s', s - 60), turn, cnt(100, 100, s), rec('r1', 100, s + 3))])) {
      const c = new UsageCollector(); o.forEach((f, i) => c.addAll(parseCodexText(f, `f${i}`)))
      expect(c.buckets().map((b) => [b.day, b.input])).toEqual([['2026-12-20', 100]])
    }
  })
  /** Rows the way Codex 0.180 writes them, checked against real files: a turn id, and the running total on the response too. */
  const named = (id: string, s: number) => ({ type: 'turn_context', timestamp: iso(s), payload: { turn_id: id, model: 'gpt-6.2-sol', cwd: '/p' } })
  const full = (id: string, t: string, n: number, sum: number, s: number) => ({ type: 'token_usage_record', timestamp: iso(s), payload: { response_id: id, turn_id: t, model: 'gpt-6.2-sol', usage: usage(n), thread_token_usage: usage(sum) } })
  it('with turn ids, copied history counts once and equal new work counts twice, whatever the timing', () => {
    const kid = (id: string, at: number, pause: number, own: number, whole: boolean) => jl(meta(id, at, 'a'), meta('a', at), named('t1', at + pause), ...(whole ? [full('r1', 't1', 100, 100, at + pause)] : []), cnt(100, 100, at + pause), named(`t-${id}`, at + own), full(`r-${id}`, `t-${id}`, 25, 125, at + own), cnt(25, 125, at + own))
    const top = jl(meta('a', 0), named('t1', 1), cnt(100, 100, 5))
    for (const pause of [0.05, 0.6, 30]) for (const gap of [0.1, 0.4, 60]) for (const w of [true, false]) {
      each([top, kid('b', 100, pause, pause + gap, w), kid('c', 200, pause, pause + gap, !w)], [150, 3])
      each([kid('b', 100, pause, pause + gap, w), kid('c', 200, pause, pause + gap, !w)], [150, 3])
    }
  })
  it('a fork that only points at its parent counts its own work', () => {
    const kid = (id: string, at: number) => jl(meta(id, at, 'a'), named(`t-${id}`, at), full(`r-${id}`, `t-${id}`, 25, 125, at + 3), cnt(25, 125, at + 3.1))
    each([jl(meta('a', 0), named('t1', 1), full('r1', 't1', 100, 100, 5), cnt(100, 100, 5.1)), kid('b', 100), kid('c', 200)], [150, 3])
  })
  it('a Claude copy without a request id goes to the reply with the same prompt', () => {
    const r = (req: string | undefined, cached: number) => JSON.stringify({ type: 'assistant', timestamp: iso(0), cwd: '/p', ...(req && { requestId: req }), message: { id: 'm', model: 'claude-opus-5-6', usage: { input_tokens: 10, cache_read_input_tokens: cached, output_tokens: 5 } } })
    for (const o of orders([r('A', 0), r('B', 100), r(undefined, 100)])) {
      const c = new UsageCollector(); o.forEach((x, i) => c.addAll(parseClaudeText(x, `f${i}`)))
      const t = totals(c.buckets(), prices)
      expect([t.input, t.cacheRead, t.requests]).toEqual([20, 100, 2])
    }
  })
  it('copies that disagree give the same answer in any order', () => {
    const r = (input: number, cached: number) => JSON.stringify({ type: 'assistant', timestamp: iso(0), cwd: '/p', requestId: 'A', message: { id: 'm', model: 'claude-opus-5-6', usage: { input_tokens: input, cache_read_input_tokens: cached, output_tokens: 5 } } })
    const got = orders([r(10, 100), r(110, 0)]).map((o) => { const c = new UsageCollector(); o.forEach((x, i) => c.addAll(parseClaudeText(x, `f${i}`))); return JSON.stringify(totals(c.buckets(), prices)) })
    expect(new Set(got).size).toBe(1)
  })
  it('a Claude copy without a request id joins the reply it is a copy of', () => {
    const r = (req: string | undefined, output: number) => JSON.stringify({ type: 'assistant', timestamp: iso(0), cwd: '/p', ...(req && { requestId: req }), message: { id: 'm', model: 'claude-opus-5-6', usage: { input_tokens: 0, output_tokens: output } } })
    for (const o of orders([r('A', 10), r('B', 100), r(undefined, 100)])) {
      const c = new UsageCollector(); o.forEach((x, i) => c.addAll(parseClaudeText(x, `f${i}`)))
      const t = totals(c.buckets(), prices)
      expect([t.output, t.requests]).toEqual([110, 2])
    }
  })
})

describe('money and dates', () => {
  const bucket = (x: Partial<UsageBucket> = {}): UsageBucket => ({ day: '2026-12-29', provider: 'claude', model: 'claude-opus-5-6', project: 'p', ctx: 0, fast: false, input: 0, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, requests: 1, ...x })
  const now = new Date(2026, 11, 29, 12)
  it('leaves days that have not happened out, and says how much that was', () => {
    const b = [bucket({ input: 5 }), bucket({ day: '2026-12-30', input: 7 })]
    expect(totals(filterBuckets(b, rangeStart('all', now), '2026-12-29'), prices).input).toBe(5)
    expect(futureTokens(b, '2026-12-29')).toBe(7)
    for (const unit of ['day', 'week', 'month'] as const) expect(series(b, unit, 2, prices, now).at(-1)!.totals.input, unit).toBe(5)
  })
  it('budget weeks start on Monday and months on the first', () => {
    expect(budgetStart('week', now)).toBe('2026-12-28')
    expect(budgetStart('week', new Date(2027, 0, 3))).toBe('2026-12-28')
    expect(budgetStart('month', now)).toBe('2026-12-01')
  })
  it('fifty ten cent requests use up a five dollar budget exactly', () => {
    const t = totals(Array.from({ length: 50 }, (_, i) => bucket({ project: `p${i}`, input: 25_000 })), prices)
    expect(t.cost).not.toBe(5)
    expect(budgetStep(t.cost, 5)).toBe(100)
    expect(budgetStep(4.9999, 5)).toBe(80)
  })
  it('tells nothing used, no price, partly priced and priced apart', () => {
    const odd = bucket({ model: 'claude-nova-9', input: 10 })
    expect(worth(totals([], prices))).toBe('none')
    expect(worth(totals([odd], prices))).toBe('unknown')
    expect(worth(totals([odd, bucket({ input: 10 })], prices))).toBe('partial')
    expect(worth(totals([bucket({ input: 10 })], prices))).toBe('full')
  })
  it('only takes a price that is complete', () => {
    const ok = { id: 'x-1', provider: 'claude', input: 1, output: 2, cacheRead: 0, cacheWriteShort: 1, cacheWriteLong: 1 }
    expect(cleanPrice(ok)).toMatchObject({ id: 'x-1', output: 2 })
    for (const x of [{ ...ok, output: undefined }, { ...ok, input: -1 }, { ...ok, input: NaN }, { ...ok, input: '1' }, { ...ok, id: ' ' }, { ...ok, provider: 'x' }, { ...ok, longOver: 100_000, long: {} }, { ...ok, long: { ...ok } }, { ...ok, fast: 0 }, null, 5]) expect(cleanPrice(x), JSON.stringify(x)).toBeNull()
  })
  it('prices Codex at the fast tier only when told to, and never where no fast price is listed', () => {
    const fast = indexPrices(DEFAULT_PRICES, true)
    const x = bucket({ provider: 'codex', model: 'gpt-6.2-sol', input: 1e6 })
    expect([costOf(x, prices)!.total, costOf(x, fast)!.total]).toEqual([2, 4])
    expect(costOf({ ...x, model: 'gpt-5.5' }, fast)!.total).toBe(12.5)
    expect(costOf({ ...x, model: 'gpt-5.5', ctx: 2 }, fast)!.total).toBe(10)
    expect(costOf(bucket({ input: 1e6 }), fast)!.total).toBe(4)
  })
})

describe('adding log files by hand', () => {
  const file = (name: string, data: string | Uint8Array) => new File([data as BlobPart], name)
  const raw = (end: string) => { const f = walk(home).find((x) => x.endsWith(end))!; return file(f.split(/[\\/]/).at(-1)!, new Uint8Array(readFileSync(f))) }
  it('gives the same totals as reading the folders, packed files included', async () => {
    const files = walk(home).filter((f) => /\.(jsonl|zst)$/.test(f)).map((f) => file(f, new Uint8Array(readFileSync(f))))
    const r = await importLogs(files)
    expect(r.rejected).toEqual([])
    expect(totals(r.buckets, prices).cost).toBeCloseTo(0.4168, 10)
  })
  it('names the files it could not use and keeps the good ones', async () => {
    const r = await importLogs([raw('.jsonl'), file('notes.jsonl', '{"a":1}\n'), file('torn.jsonl.zst', new Uint8Array([40, 181, 47, 253, 1, 2, 3]))])
    expect(r.files).toBe(1)
    expect(r.replies).toBeGreaterThan(0)
    expect(r.rejected.map((x) => x.name)).toEqual(['notes.jsonl', 'torn.jsonl.zst'])
  })
  it('stops at the size limit instead of unfolding forever', async () => {
    const r = await importLogs([raw('.jsonl')], undefined, 50)
    expect(r.rejected[0]!.why).toMatch(/more than/)
    expect(r.replies).toBe(0)
  })
  it('reads a file with more than a hundred thousand requests', async () => {
    const rows = Array.from({ length: 130_000 }, (_, i) => JSON.stringify(cnt(1, i + 1, i)))
    const r = await importLogs([file('big.jsonl', [JSON.stringify(meta('s', 0)), JSON.stringify(turn), ...rows].join('\n'))])
    expect(r.rejected).toEqual([])
    expect(r.replies).toBe(130_000)
  }, 30_000)
  it('says how many rows had no usable time instead of dropping them quietly', async () => {
    const r = await importLogs([
      file('c.jsonl', `${JSON.stringify({ type: 'assistant', sessionId: 's', timestamp: 'soon', message: { id: 'm', model: 'claude-opus-5-6', usage: { input_tokens: 5, output_tokens: 5 } } })}\n`),
      file('x.jsonl', jl(meta('s', 0), turn, { ...rec('r1', 100, 5), timestamp: 'soon' }, rec('r2', 100, 5))),
    ])
    expect([r.replies, r.broken]).toEqual([1, 2])
  })
  it('counts rows that were cut off', async () => {
    const good = jl(meta('s', 0), turn, rec('r1', 100, 5))
    const r = await importLogs([file('x.jsonl', `${good}{"type":"token_usage_record","payload":{"usa`)])
    expect([r.replies, r.broken]).toEqual([1, 1])
  })
})

const extra = fileURLToPath(new URL('./fixtures/extra/', import.meta.url))
const sample = (path: string) => new File([new Uint8Array(readFileSync(path))], path)
const rowsOf = (text: string, path = 'renamed') => {
  const r = new LogReader(path)
  const rows: UsageRecord[] = []
  for (let i = 0; i < text.length; i += 7) rows.push(...r.push(text.slice(i, i + 7)))
  rows.push(...r.end())
  return { rows, provider: r.provider, broken: r.broken }
}

describe('four providers against the hand calculation', () => {
  it('counts migrated messages, rewinds, a checkpoint and a child even when files arrive backwards', async () => {
    const files = walk(join(extra, 'gemini')).map(sample)
    for (const order of [files, [...files].reverse()]) {
      const r = await importLogs(order)
      expect(r.rejected).toEqual([])
      expect([r.replies, r.broken]).toEqual([3, 1])
      const t = totals(r.buckets, prices)
      expect(t).toMatchObject({ input: 65000, output: 4000, cacheRead: 158000, tokens: 227000, requests: 3 })
      expect(t.cost).toBeCloseTo(0.3279, 10)
      expect(r.buckets.reduce((s, b) => s + b.reasoning, 0)).toBe(900)
      expect(r.buckets.find((b) => b.model.includes('pro'))!.project).toBe('atlas')
      expect(r.buckets.find((b) => b.day === '2026-12-31')!.project).toBe('/Users/me/atlas')
    }
  })

  it('ignores the Grok session totals, the copied turn and the folded child ledger', async () => {
    const files = walk(join(extra, 'grok')).map(sample)
    for (const order of [files, [...files].reverse()]) {
      const r = await importLogs(order)
      expect(r.rejected.map((f) => f.name)).toEqual([files.find((f) => f.name.includes('broken'))!.name])
      expect(r.replies).toBe(3)
      const t = totals(r.buckets, prices)
      expect(t).toMatchObject({ input: 85000, output: 1800, cacheRead: 206000, cacheWrite: 21000, tokens: 313800, requests: 6, billed: 0.123, grokEstimated: true })
      expect(t.cost).toBeCloseTo(0.43095, 10)
      expect(r.buckets.every((b) => b.project === '/Users/me/atlas')).toBe(true)
      const m = r.buckets.filter((b) => b.model === 'grok-4.7')
      expect(m).toHaveLength(2)
      expect(m.find((b) => b.billed)!.reasoning).toBe(300)
      expect(costOf(m.find((b) => !b.billed)!, prices)!.total).toBeCloseTo(0.306, 10)
      expect(groupBy(m, 'model', prices)[0]!.cost).toBeCloseTo(0.429, 10)
    }
  })

  it('adds all four providers and keeps the unpriced tokens visible', async () => {
    const r = await importLogs([...walk(home), ...walk(extra)].map(sample))
    const t = totals(r.buckets, prices)
    expect(t).toMatchObject({ tokens: 1_012_750, requests: 17, unpricedTokens: 150 })
    expect(t.cost).toBeCloseTo(1.17565, 10)
    expect(unknownModels(r.buckets, prices)).toEqual([{ provider: 'claude', id: 'claude-nova-9' }])
    expect(worth(t)).toBe('partial')
  })
})

describe('reading by content', () => {
  const header = { sessionId: 's', projectHash: 'hash', startTime: iso(0) }
  const msg = { id: 'm', type: 'gemini', timestamp: iso(1), model: 'gemini-4-neon', tokens: { input: 200, output: 70 } }
  it('recognises metadata and reads pretty snapshots split within field names', () => {
    expect(rowProvider(JSON.stringify(header))).toBe('gemini')
    expect(rowProvider(JSON.stringify({ sessionId: 's', type: 'user' }))).toBe('claude')
    expect(rowProvider(JSON.stringify(msg))).toBe('gemini')
    for (const f of walk(extra).filter((p) => p.endsWith('.json') && !p.includes('broken'))) {
      const data = read(f)
      const provider = f.includes('gemini') ? 'gemini' : 'grok'
      expect(rowProvider(data)).toBe(provider)
      expect(rowsOf(data, 'something.txt')).toMatchObject({ provider, broken: 0 })
    }
    expect(rowsOf(JSON.stringify({ ...header, messages: [msg] }, null, 4)).rows[0]!.output).toBe(70)
  })

  it('recognises compressed and plain logs after renaming', async () => {
    const packed = walk(home).find((name) => name.endsWith('.zst'))!
    const logs = [new File([new Uint8Array(readFileSync(packed))], 'renamed'), new File([jl(header, msg)], 'plain.zst')]
    const r = await importLogs(logs)
    expect(r.rejected).toEqual([])
    expect(new Set(r.buckets.map((b) => b.provider))).toEqual(new Set(['codex', 'gemini']))
  })

  it.each([null, 'claude'] as const)('keeps the good rows after a damaged first one (provider %s)', (provider) => {
    const reply = (id: string) => JSON.stringify({ type: 'assistant', sessionId: 's', cwd: '/w', timestamp: '2026-12-01T10:00:00Z', requestId: 'r' + id, message: { id, model: 'claude-opus-5-6', usage: { input_tokens: 10, output_tokens: 5 } } })
    const log = new LogReader('a.jsonl', provider)
    const all = new UsageCollector()
    all.addAll(log.push(`{"type":"user","mess\n${reply('a')}\n{"type":"assist\n${reply('b')}\n`))
    all.addAll(log.end())
    expect(all.size).toBe(2)
    expect(log.provider).toBe('claude')
    expect(log.broken).toBeGreaterThan(0)
  })

  it('does not take back a Gemini charge when a later copy has no counts', () => {
    const m = { id: 'm', type: 'gemini', timestamp: '2026-12-01T10:00:00Z', model: 'gemini-3.8-flash' }
    const log = new LogReader('x/chats/session-1.jsonl')
    log.push([{ sessionId: 's', projectHash: 'h' }, { ...m, tokens: { input: 10, output: 5 } }, { ...m, content: 'edited' }].map((x) => JSON.stringify(x)).join('\n'))
    expect(log.end().map((r) => [r.input, r.output])).toEqual([[10, 5]])
  })

  it('uses Grok summaries even when the browser supplies no folder names', async () => {
    const parent = walk(extra).find((f) => f.endsWith(join('parent', 'usage.json')))!
    const usage = new File([read(parent)], 'usage.json')
    const summary = new File([JSON.stringify({ info: { id: 'parent', cwd: '/work' }, session_summary: '' })], 'summary.json')
    expect((await importLogs([usage])).unverifiedGrokSessions).toBe(1)
    for (const files of [[usage, summary], [summary, usage]]) {
      const result = await importLogs(files)
      expect(result.unverifiedGrokSessions).toBe(0)
      expect(result.buckets.map((b) => b.project)).toEqual(['/work', '/work'])
    }
  })

  it('keeps the last Gemini message even if smaller and ignores metadata totals and history edits', () => {
    const data = jl(header, msg, { ...msg, tokens: { input: 100, cached: 80, tool: 10, output: 5, thoughts: 2 } },
      { $patch: { updates: [{ id: 'm', content: '' }], removeIds: ['m'] } },
      { $set: { messages: [], directories: ['/work/project'], tokens: { input: 9000 } } })
    expect(rowsOf(data).rows).toMatchObject([{ input: 30, cacheRead: 80, output: 7, reasoning: 2, project: '/work/project' }])
    expect(rowsOf(jl(header, msg, { ...msg, tokens: null })).rows).toEqual([])
    expect(rowsOf(jl(header, { ...msg, timestamp: 'invalid' })).broken).toBe(1)
    expect(rowsOf(jl(header, msg), 'tmp/' + 'f'.repeat(64) + '/chats/session-x.jsonl').rows[0]!.project).toBe('unknown')
  })

  it('prefers migrated Gemini counts over a larger legacy copy', async () => {
    const a = new File([JSON.stringify({ ...header, messages: [msg] })], 'a')
    const b = new File([jl(header, { ...msg, tokens: { input: 10, output: 1 } })], 'b')
    for (const files of [[a, b], [b, a]]) expect((await importLogs(files)).buckets).toMatchObject([{ input: 10, output: 1 }])
  })

  it('keeps unrelated turns with equal amounts and distinguishes sub-millisecond times', async () => {
    const modelUsage = { a: { inputTokens: 2, modelCalls: 1 }, b: { outputTokens: 5, modelCalls: 1 } }
    const turn = { turnNumber: 1, endedAt: '2026-12-29T12:00:00.123456Z', modelUsage }
    const file = (sessionId: string, patch: object) => new File([JSON.stringify({ sessionId, turns: [{ ...turn, ...patch }] })], 'file')
    const r = await importLogs([file('a', {}), file('b', { modelUsage: { b: modelUsage.b, a: modelUsage.a } }),
      file('c', { endedAt: '2026-12-29T12:00:00.123457Z' }), file('d', { turnNumber: 2 }),
      file('e', { modelUsage: { ...modelUsage, a: { inputTokens: 3, modelCalls: 1 } } })])
    expect(totals(r.buckets, prices)).toMatchObject({ input: 9, output: 20, requests: 8 })
  })

  it('recognises resumed children by summary or parent metadata, without discarding ordinary forks', async () => {
    const session = { sessionId: 's', turns: [{ turnNumber: 1, endedAt: iso(1), modelUsage: { g: { inputTokens: 1, modelCalls: 1 } } }] }
    const file = (data: object) => new File([JSON.stringify(data)], 'x')
    for (const child of [{ info: { id: 's' }, session_kind: 'subagent_resume' }, { subagent_id: 's', child_session_id: 's', parent_session_id: 'p' }]) {
      expect((await importLogs([file(session), file(child)])).buckets).toEqual([])
    }
    expect((await importLogs([file(session), file({ info: { id: 's', cwd: '/work' }, session_kind: 'fork' })])).replies).toBe(1)
  })
})

describe('usage prices', () => {
  const base: UsageBucket = { day: '2026-12-31', provider: 'grok', model: 'grok-4.7', project: 'p', ctx: 0, fast: false, input: 1e6, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, requests: 1 }
  it('preserves old bands and prices the whole request at each provider’s threshold', () => {
    expect([100000, 100001, 272001].map(band)).toEqual([0, 1, 2])
    const rates = (provider: UsageBucket['provider'], model: string) => [199999, 200000, 200001, 272000, 272001].map((n) => costOf({ ...base, provider, model, ctx: band(n) }, prices)!.total)
    expect(rates('grok', 'xai/grok-4.20-0309-reasoning')).toEqual([1.25, 2.5, 2.5, 2.5, 2.5])
    expect(rates('gemini', 'google/gemini-3.1-pro-preview-customtools')).toEqual([2, 2, 4, 4, 4])
    expect(rates('codex', 'gpt-6.2-sol')).toEqual([2, 2, 2, 2, 4])
    expect(rates('claude', 'claude-haiku-5-5')).toEqual([0.5, 0.5, 0.5, 0.5, 0.5])
    expect(normalizeModel('xai/grok-4.20-multi-agent-0309')).toBe('grok-4.20-multi-agent-0309')
  })

  it('uses the bucket day for both Flash models and leaves retired IDs unpriced', () => {
    for (const model of ['gemini-3.6-flash', 'gemini-3.8-flash']) {
      const b = { ...base, model, provider: 'gemini' as const, output: 1e6, cacheRead: 1e6 }
      expect(costOf(b, prices)!.total).toBeCloseTo(4.575)
      expect(costOf({ ...b, day: '2027-01-01' }, prices)!.total).toBeCloseTo(9.15)
    }
    for (const model of ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3-pro-preview']) expect(costOf({ ...base, provider: 'gemini', model }, prices)).toBeNull()
  })

  it('prices incomplete Grok figures normally and accepts a complete cost without a listed rate', () => {
    const model = 'future'
    const usage = { inputTokens: 1000, modelCalls: 1, costUsdTicks: 100 }
    const parse = (u: object) => rowsOf(JSON.stringify({ sessionId: 's', turns: [{ turnNumber: 1, endedAt: iso(0), modelUsage: { [model]: u } }] })).rows[0]!
    for (const change of [{ costIsPartial: true }, { usageIsIncomplete: true }, { costUsdTicks: 0 }, { costUsdTicks: -1 }]) expect(parse({ ...usage, ...change }).billed).toBeUndefined()
    const b = { ...base, model, billed: parse(usage).billed }
    expect(costOf(b, prices)!.total).toBe(1e-8)
    expect(unknownModels([b], prices)).toEqual([])
    expect(groupBy([b], 'model', prices)[0]!.priced).toBe(true)
    expect(unknownModels([b, { ...b, billed: undefined }], prices)).toEqual([{ provider: 'grok', id: 'future' }])
  })

  it('gives custom prices priority over bills and date changes', () => {
    for (const [provider, model] of [['grok', 'grok-4.7'], ['gemini', 'gemini-3.8-flash']] as const) {
      const p = cleanPrice({ ...prices.get(`${provider}:${model}`)!, input: 9 })!
      expect(p.provider).toBe(provider)
      const custom = indexPrices(mergePrices([p]))
      expect(costOf({ ...base, provider: p.provider, model, day: '2027-02-01', billed: 3 }, custom)!.total).toBe(9)
    }
  })
})

describe('xAI daily costs', () => {
  it('builds a UTC management request for a single team', () => {
    const start = new Date('2026-12-01T01:00:00+01:00')
    const end = new Date('2027-01-01T00:00:00Z')
    const r = xaiUsageRequest('a/b', 'example', start, end)
    expect(r.method).toBe('POST')
    expect(r.url).toBe('https://management-api.x.ai/v1/billing/teams/a%2Fb/usage')
    expect(r.headers.Authorization).toBe('Bearer example')
    expect(JSON.parse(r.body)).toEqual({ analyticsRequest: {
      timeRange: { startTime: '2026-12-01 00:00:00', endTime: '2027-01-01 00:00:00', timezone: 'Etc/GMT' },
      timeUnit: 'TIME_UNIT_DAY', values: [{ name: 'usd', aggregation: 'AGGREGATION_SUM' }], groupBy: ['description'], filters: [],
    } })
    expect(() => xaiUsageRequest('', 'example', start, end)).toThrow()
    expect(() => xaiUsageRequest('team', '', start, end)).toThrow()
  })

  it('sums descriptions, warns on truncation and never invents token counts', () => {
    const series = (name: string, values: number[]) => ({ group: [name], groupLabels: ['description'], dataPoints: [{ timestamp: '2026-12-01 00:00:00', values }] })
    const r = parseXaiUsage({ timeSeries: [series('A', [1.2]), series('B', [0.3])], limitReached: true })
    expect(r).toMatchObject({ ok: true, data: { cost: [{ day: '2026-12-01', usd: 1.5 }], buckets: [], limitReached: true }, note: expect.stringMatching(/incomplete/) })
    expect(parseXaiUsage({ timeSeries: [] })).toMatchObject({ ok: true, data: { cost: [], buckets: [] } })
    expect(parseXaiUsage({ timeSeries: [series('A', [])] }).ok).toBe(false)
    expect(parseXaiUsage({}).ok).toBe(false)
  })
})

describe('all four tools together', () => {
  const row = (provider: UsageBucket['provider'], model: string, more: Partial<UsageBucket> = {}): UsageBucket =>
    ({ day: '2026-12-29', provider, model, project: 'p', ctx: 0, fast: false, input: 1000, output: 100, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, requests: 1, ...more })
  it('adds up to the same as each one apart', () => {
    const prices = indexPrices(mergePrices([]))
    const all = [row('claude', 'claude-opus-5-6'), row('codex', 'gpt-6.2-sol'), row('gemini', 'gemini-3.8-flash'), row('grok', 'grok-4.7', { billed: 0.5 })]
    const each = all.map((b) => totals([b], prices))
    const t = totals(all, prices)
    expect(each.every((x) => x.cost > 0)).toBe(true)
    expect(t.cost).toBeCloseTo(each.reduce((a, x) => a + x.cost, 0), 10)
    expect(t.tokens).toBe(4400)
    expect(t.billed).toBe(0.5)
    expect(groupBy(all, 'model', prices).map((g) => g.provider).sort()).toEqual(['claude', 'codex', 'gemini', 'grok'])
  })
})
