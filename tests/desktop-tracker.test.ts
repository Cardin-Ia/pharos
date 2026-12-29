import { describe, expect, it } from 'vitest'
import { importLogs } from '../src/core/tokens/importer'
import { cleanPrice, costOf, DEFAULT_PRICES, indexPrices, mergePrices, withoutPrice } from '../src/core/tokens/pricing'
import { LogReader } from '../src/core/tokens/reader'
import { groupBy, totals, unknownModels } from '../src/core/tokens/report'
import type { UsageBucket } from '../src/core/tokens/types'

const timestamp = '2026-12-29T12:00:00.123456Z'
const file = (...rows: object[]) => new File([rows.map((r) => JSON.stringify(r)).join('\n')], 'log')
const turn = (modelUsage: object) => ({ turnNumber: 1, endedAt: timestamp, modelUsage })
const grok = (usage: object, sessionId = 's') => file({ sessionId, turns: [turn({ 'grok-4.7': usage })] })
const prices = indexPrices(DEFAULT_PRICES)
const message = { id: 'm', type: 'gemini', timestamp, tokens: { input: 10, output: 5 } }

function chunks(text: string) {
  const log = new LogReader('log')
  const rows = []
  for (let i = 0; i < text.length; i += 3) rows.push(...log.push(text.slice(i, i + 3)))
  rows.push(...log.end())
  return { rows, broken: log.broken, provider: log.provider }
}

describe('Grok turn identity', () => {
  const models = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['m' + i, { inputTokens: 1 }]))
  it('keeps the total size of distinct keys linear in the size of a turn', () => {
    const size = (n: number) => {
      const text = JSON.stringify({ sessionId: 's', turns: [turn(models(n))] })
      const { rows } = chunks(text)
      expect(rows).toHaveLength(n)
      return [...new Set(rows.map((r) => r.key))].join('').length
    }
    expect(size(128)).toBeLessThan(3 * size(64))
  })

  it('rejects oversized turns and fields before counting any part of that turn', async () => {
    const turns = [turn(models(1000)), turn({ ['a'.repeat(1024)]: { inputTokens: 1 } }),
      { ...turn(models(2)), endedAt: timestamp + ' '.repeat(1024) },
      turn({ a: { inputTokens: 1, modelCalls: '9'.repeat(10000) } }), turn(models(3))]
    const r = await importLogs([file({ sessionId: 's', turns })])
    expect([r.replies, r.broken]).toEqual([3, 4])
  })

  it('keeps distinct raw model names even when both display as unknown', async () => {
    const turns = [turn({ '': { inputTokens: 3 }, unknown: { inputTokens: 5 } })]
    const r = await importLogs([file({ sessionId: 's', turns }), file({ sessionId: 'copy', turns })])
    expect([r.replies, r.duplicates]).toEqual([2, 2])
    expect(r.buckets).toMatchObject([{ model: 'unknown', input: 8 }])
  })

  it('uses the larger complete charge once for conflicting copies in either order', async () => {
    const copy = (usd: number, session: string) => grok({ inputTokens: 5, modelCalls: 1, costUsdTicks: usd * 1e10 }, session)
    for (const session of ['s', 'fork']) {
      const files = [copy(1, 's'), copy(2, session)]
      for (const order of [files, [...files].reverse()]) {
        const r = await importLogs(order)
        expect([r.replies, r.duplicates]).toEqual([1, 1])
        expect(totals(r.buckets, prices)).toMatchObject({ billed: 2, cost: 2, tokens: 5 })
      }
    }
  })
})

describe('snapshot and damaged JSONL recovery', () => {
  it('keeps a nested object at column zero inside the snapshot', () => {
    const t = JSON.stringify(turn({ m: { inputTokens: 5 } }))
    for (const indent of ['', '  ']) {
      const text = '{"sessionId":"s","turns":[\n' + indent + t + '\n]}'
      expect(chunks(text)).toMatchObject({ provider: 'grok', broken: 0, rows: [{ input: 5 }] })
    }
  })

  it('resumes streaming when adjacent objects rule out a valid snapshot', () => {
    const log = new LogReader('log')
    const row = JSON.stringify({ sessionId: 's', turns: [turn({ m: { inputTokens: 5 } })] })
    expect(log.push('{"bad":\n  ' + row + '\n  ' + row + '\n')).toHaveLength(2)
    expect(log.end()).toEqual([])
    expect(log.broken).toBe(1)
  })

  it.each(['', '  '])('flushes Gemini and Codex after a torn first line with indentation %j', (indent) => {
    const reply = { type: 'token_usage_record', timestamp, payload: { response_id: 'a', model: 'gpt-5.5', usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } } }
    for (const [provider, row] of [['gemini', message], ['codex', reply]] as const) {
      for (const first of ['{"bad', '{"bad":']) {
        const text = first + '\n' + indent + JSON.stringify(row)
        expect(chunks(text)).toMatchObject({ provider, broken: 1, rows: [{ input: 10, output: 5 }] })
      }
    }
  })
})

describe('provider-specific models', () => {
  const gemini: UsageBucket = { day: '2026-12-29', provider: 'gemini', model: 'models/Unknown', project: 'p', input: 15, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, ctx: 0, fast: false, requests: 1 }
  const other = { ...gemini, provider: 'grok' as const, input: 12, model: 'unknown' }
  const both = [gemini, other]
  const rates = { id: 'unknown', input: 2, output: 1, cacheRead: 1, cacheWriteShort: 1, cacheWriteLong: 1 }
  const custom = { ...rates, provider: 'gemini' as const }

  it('keeps prices, model rows and missing prices separate while combining projects and totals', () => {
    const one = indexPrices(mergePrices([custom]))
    expect(totals(both, one)).toMatchObject({ tokens: 27, unpricedTokens: 12 })
    expect(groupBy(both, 'project', one)).toMatchObject([{ tokens: 27 }])
    expect(groupBy(both, 'model', one)).toMatchObject([
      { provider: 'gemini', name: 'unknown', tokens: 15, priced: true },
      { provider: 'grok', name: 'unknown', tokens: 12, priced: false },
    ])
    expect(unknownModels(both, prices)).toEqual([{ provider: 'gemini', id: 'unknown' }, { provider: 'grok', id: 'unknown' }])
    expect(unknownModels(both, one)).toEqual([{ provider: 'grok', id: 'unknown' }])
    expect(costOf({ ...other, billed: 4 }, one)).toEqual({ total: 4, billed: true })
    expect(costOf({ ...other, model: 'gemini-4-neon' }, prices)).toBeNull()
    const two = indexPrices(mergePrices([custom, { ...rates, provider: 'grok', input: 3 }]))
    expect(totals(both, two).cost).toBeCloseTo(66e-6, 10)
  })

  it('keeps a providerless saved price for its model and lets explicit overrides win', () => {
    const legacy = { ...rates, id: 'models/Gemini-4-Neon', input: 7 }
    expect(cleanPrice(legacy)).toMatchObject({ provider: 'gemini', id: 'gemini-4-neon', input: 7 })
    const overrides = [custom, legacy, { ...rates, input: 3 }]
    const saved = indexPrices(mergePrices(overrides))
    expect(costOf({ ...gemini, model: legacy.id }, saved)?.total).toBeCloseTo(105e-6, 10)
    expect(costOf({ ...other, model: legacy.id }, saved)).toBeNull()
    expect(costOf(other, saved)?.total).toBeCloseTo(36e-6, 10)
    expect(costOf(gemini, saved)?.total).toBeCloseTo(30e-6, 10)
    const reset = withoutPrice(overrides, { ...custom, id: 'models/UNKNOWN' })
    const after = indexPrices(mergePrices(reset))
    expect(costOf(gemini, after)).toBeNull()
    expect(costOf(other, after)?.total).toBeCloseTo(36e-6, 10)
    const edited = indexPrices(mergePrices([...reset, { ...custom, input: 4 }]))
    expect(costOf(gemini, edited)?.total).toBeCloseTo(60e-6, 10)
    expect(costOf(other, edited)?.total).toBeCloseTo(36e-6, 10)
  })
})

describe('Grok single-call prompt size', () => {
  it.each([[199999, 0.399998], [200000, 0.8]])('prices %i prompt tokens at the inclusive threshold', async (inputTokens, cost) => {
    const r = await importLogs([grok({ modelCalls: 1, inputTokens })])
    expect(totals(r.buckets, prices).cost).toBeCloseTo(cost, 10)
  })

  it('includes cached input and leaves combined or incomplete calls at the standard estimate', async () => {
    const cost = async (fields: object) => totals((await importLogs([grok({ inputTokens: 200000, cachedReadTokens: 100000, ...fields })])).buckets, prices).cost
    expect(await cost({ modelCalls: 1 })).toBeCloseTo(0.5)
    expect(await cost({ modelCalls: 2 })).toBeCloseTo(0.25)
    expect(await cost({ modelCalls: 1, usageIsIncomplete: true })).toBeCloseTo(0.25)
  })
})

describe('Gemini corrections', () => {
  const old = file({ sessionId: 's', messages: [message] })
  it('carries a removal across files in either order, and permits later replacement', async () => {
    const remove = { ...message, tokens: null }
    for (const current of [file(message, remove), file(remove)]) {
      for (const order of [[current, old], [old, current]]) {
        expect(await importLogs(order)).toMatchObject({ replies: 0, buckets: [], broken: 0 })
      }
    }
    expect((await importLogs([old, file(remove, { ...message, tokens: { input: 2 } })])).buckets).toMatchObject([{ input: 2 }])
  })

  it('counts corrupt fields as broken and ignores absent counts without erasing valid usage', async () => {
    for (const tokens of [false, 'bad', {}, { input: '9', output: 3 }, { input: -1 }, { output: 0.5 }]) {
      const r = await importLogs([file(message, { ...message, tokens }, { ...message, tokens: undefined })])
      expect(r).toMatchObject({ broken: 1, replies: 1, buckets: [{ input: 10, output: 5 }] })
    }
  })
})
