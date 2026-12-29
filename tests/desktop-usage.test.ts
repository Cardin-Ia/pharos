import { describe, expect, it } from 'vitest'
import { createUsage } from '../electron/usage'

const KEY = 'sk-very-secret'
const now = () => Date.UTC(2026, 11, 29, 8)
function setup(answer: (u: URL, init: RequestInit) => unknown, status = 200, key: string | null = KEY) {
  const calls: { url: URL; headers: Headers }[] = []
  return { calls, run: createUsage({ now, key: () => key, fetch: (async (i: string, init: RequestInit) => { const url = new URL(i); calls.push({ url, headers: new Headers(init.headers) }); return new Response(JSON.stringify(answer(url, init)), { status }) }) as unknown as typeof fetch }) }
}
const day = '2026-12-28T00:00:00Z'

describe('official usage', () => {
  it('reads every page from Anthropic, and cents as dollars', async () => {
    const t = setup((u) => u.pathname.endsWith('/usage')
      ? { data: [{ starting_at: day, group: { model: 'claude-opus-5-6' }, usage: { uncached_input_tokens: 10, cache_creation: { ephemeral_5m_input_tokens: 3, ephemeral_1h_input_tokens: 2 }, cache_read_input_tokens: 40, output_tokens: 5, requests: 1 } }], has_more: !u.searchParams.has('page'), next_page: 'p2', data_refreshed_at: '2026-12-29T04:00:00Z' }
      : { data: [{ starting_at: day, group: {}, cost: { amount: '123.500000', currency: 'USD' } }, { starting_at: day, group: {}, cost: { amount: '1.5' } }], has_more: false })
    const r = await t.run('claude', 30)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.buckets).toHaveLength(2)
    expect(r.data.buckets[0]).toMatchObject({ day: '2026-12-28', provider: 'claude', model: 'claude-opus-5-6', input: 10, output: 5, cacheRead: 40, cacheWriteShort: 3, cacheWriteLong: 2 })
    expect(r.data.cost).toEqual([{ day: '2026-12-28', usd: 1.25 }])
    expect(r.data.refreshedAt).toBe(Date.UTC(2026, 11, 29, 4))
    const q = t.calls[0]
    expect([q.url.searchParams.get('starting_at'), q.url.searchParams.get('ending_at')]).toEqual(['2026-11-30T00:00:00.000Z', '2026-12-30T00:00:00.000Z'])
    expect(q.headers.get('x-api-key')).toBe(KEY); expect(q.url.href).not.toContain(KEY)
  })
  it('does not count cached input twice for OpenAI, and accepts empty days', async () => {
    const start_time = Date.parse(day) / 1000
    const t = setup((u) => u.pathname.endsWith('/completions')
      ? { data: [{ start_time, results: [{ model: 'gpt-6.3-astra', input_tokens: 1000, input_cached_tokens: 400, input_cache_write_tokens: 100, input_cache_write_12h_tokens: 25, output_tokens: 500, num_model_requests: 5 }] }, { start_time, results: [] }], has_more: false }
      : { data: [{ start_time, results: [{ amount: { value: 0.06, currency: 'usd' } }] }], has_more: false })
    const r = await t.run('codex', 30)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.buckets).toEqual([expect.objectContaining({ input: 500, cacheRead: 400, cacheWriteShort: 75, cacheWriteLong: 25, output: 500, requests: 5 })])
    expect(r.data.cost).toEqual([{ day: '2026-12-28', usd: 0.06 }])
  })
  it('never shows half a report, a broken amount or the key', async () => {
    expect((await setup(() => ({ data: [], has_more: true, next_page: 'same' })).run('claude', 30)).ok).toBe(false)
    expect((await setup(() => ({ data: [{ starting_at: day, usage: {}, cost: { amount: 'x' } }], has_more: false })).run('claude', 30)).ok).toBe(false)
    for (const status of [401, 429, 500]) {
      const r = await setup(() => ({ error: KEY }), status).run('codex', 30)
      expect(r.ok).toBe(false); expect(JSON.stringify(r)).not.toContain(KEY)
    }
    const none = setup(() => ({}), 200, null)
    expect((await none.run('claude', 30)).ok).toBe(false); expect(none.calls).toHaveLength(0)
    expect(await setup(() => ({ timeSeries: [] })).run('grok', 30)).toMatchObject({ ok: false })
    expect((await setup(() => ({ timeSeries: [] })).run('grok', 30, 'team')).ok).toBe(true)
  })
})
