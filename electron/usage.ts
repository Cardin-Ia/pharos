import { parseXaiUsage, xaiUsageRequest } from '../src/core/tokens/xai'
import type { UsageBucket } from '../src/core/tokens/types'
import type { OfficialProvider, OfficialUsage, Result } from '../src/platform/types'

interface Dependencies { fetch: typeof fetch; key(name: 'anthropicAdmin' | 'openaiAdmin' | 'xaiManagement'): string | null; now?: () => number }
const DAY = 86400e3
const WHO: Record<OfficialProvider, string> = { claude: 'Anthropic', codex: 'OpenAI', grok: 'xAI' }
class Told extends Error {}
const count = (n: unknown) => { if (n === undefined || n === null) return 0; if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) throw new Told('The report had a number Pharos could not read.'); return n }
const rows = (v: unknown): any[] => { if (!Array.isArray(v)) throw new Told('The report had an unexpected form.'); return v }

/** What each company itself reports for an organization. Errors never repeat anything that was sent. */
export function createUsage({ fetch, key, now = Date.now }: Dependencies) {
  async function ask(who: string, url: string, init: RequestInit) {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch(() => { throw new Told(`${who} could not be reached.`) })
    if (r.status === 401 || r.status === 403) throw new Told(`${who} refused the key. It has to be an organization admin key.`)
    if (r.status === 429) throw new Told(`${who} asks for a pause. Try again in a few minutes.`)
    if (!r.ok) throw new Told(`${who} answered ${r.status}.`)
    return r.json().catch(() => { throw new Told(`${who} sent an answer that could not be read.`) }) as Promise<any>
  }
  /** Follows the pages to the end. Half a report would look like a smaller bill, so running out of pages is an error. */
  async function pages(who: string, url: string, query: URLSearchParams, headers: Record<string, string>) {
    const all: any[] = []
    let last: any
    for (let i = 0; i < 40; i++) {
      last = await ask(who, `${url}?${query}`, { headers })
      all.push(...rows(last.data))
      if (!last.has_more) return { all, last }
      if (typeof last.next_page !== 'string' || last.next_page === query.get('page')) break
      query.set('page', last.next_page)
    }
    throw new Told(`${who} sent more pages than expected, so the figure would not be complete.`)
  }
  const blank = (day: string, provider: UsageBucket['provider'], model: unknown) => ({ day, provider, model: typeof model === 'string' ? model : 'unknown', project: '', ctx: 0 as UsageBucket['ctx'], fast: false, reasoning: 0 })
  const byDay = (list: { day: string; usd: number }[]) => {
    const m = new Map<string, number>()
    for (const c of list) m.set(c.day, (m.get(c.day) ?? 0) + c.usd)
    return [...m].map(([day, usd]) => ({ day, usd })).sort((a, b) => a.day.localeCompare(b.day))
  }

  async function anthropic(from: number, to: number, k: string): Promise<OfficialUsage> {
    const headers = { 'x-api-key': k, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'analytics-usage-cost-2026-08-24' }
    const query = () => new URLSearchParams([['starting_at', new Date(from).toISOString()], ['ending_at', new Date(to).toISOString()], ['time_bucket_width', '1d'], ['group_by[]', 'model'], ['limit', '1000']])
    const base = 'https://api.anthropic.com/v1/organizations/analytics'
    const [use, cost] = await Promise.all([pages('Anthropic', `${base}/usage`, query(), headers), pages('Anthropic', `${base}/cost`, query(), headers)])
    const fresh = Date.parse(use.last.data_refreshed_at ?? '')
    return {
      buckets: use.all.map((r) => { const u = r.usage ?? {}; return { ...blank(String(r.starting_at).slice(0, 10), 'claude', r.group?.model), input: count(u.uncached_input_tokens), output: count(u.output_tokens), cacheRead: count(u.cache_read_input_tokens), cacheWriteShort: count(u.cache_creation?.ephemeral_5m_input_tokens), cacheWriteLong: count(u.cache_creation?.ephemeral_1h_input_tokens), requests: count(u.requests) } }),
      // Amounts are text, in cents.
      cost: byDay(cost.all.map((r) => { const cents = Number(r.cost?.amount ?? NaN); if (!Number.isFinite(cents)) throw new Told('The report had an amount Pharos could not read.'); return { day: String(r.starting_at).slice(0, 10), usd: cents / 100 } })),
      refreshedAt: Number.isFinite(fresh) ? fresh : null,
    }
  }

  async function openai(from: number, to: number, k: string): Promise<OfficialUsage> {
    const headers = { Authorization: `Bearer ${k}` }
    const query = (more: [string, string][] = []) => new URLSearchParams([['start_time', String(from / 1000)], ['end_time', String(to / 1000)], ['bucket_width', '1d'], ['limit', '31'], ...more])
    const base = 'https://api.openai.com/v1/organization'
    const [use, cost] = await Promise.all([pages('OpenAI', `${base}/usage/completions`, query([['group_by', 'model']]), headers), pages('OpenAI', `${base}/costs`, query(), headers)])
    const day = (b: any) => new Date(count(b.start_time) * 1000).toISOString().slice(0, 10)
    return {
      buckets: use.all.flatMap((b) => rows(b.results).map((r) => {
        // Their input count includes what was cached, so that part is taken out again.
        const cacheRead = count(r.input_cached_tokens), write = count(r.input_cache_write_tokens), long = count(r.input_cache_write_12h_tokens)
        return { ...blank(day(b), 'codex', r.model), input: Math.max(0, count(r.input_tokens) - cacheRead - write), output: count(r.output_tokens), cacheRead, cacheWriteShort: Math.max(0, write - long), cacheWriteLong: Math.min(write, long), requests: count(r.num_model_requests) }
      })),
      cost: byDay(cost.all.flatMap((b) => rows(b.results).map((r) => {
        const usd = Number(r.amount?.value ?? NaN)
        if (!Number.isFinite(usd) || String(r.amount?.currency ?? 'usd').toLowerCase() !== 'usd') throw new Told('The report had an amount Pharos could not read.')
        return { day: day(b), usd }
      }))),
      refreshedAt: null,
    }
  }

  return async (provider: OfficialProvider, days: number, team?: string): Promise<Result<OfficialUsage>> => {
    try {
      const k = Object.hasOwn(WHO, provider) ? key(({ claude: 'anthropicAdmin', codex: 'openaiAdmin', grok: 'xaiManagement' } as const)[provider])?.trim() : null
      if (!k) return { ok: false, error: 'There is no key for this yet.' }
      const span = Number.isInteger(days) ? Math.min(31, Math.max(1, days)) : 30
      // Whole days in UTC, today included.
      const to = Math.floor(now() / DAY) * DAY + DAY, from = to - span * DAY
      if (provider === 'claude') return { ok: true, data: await anthropic(from, to, k) }
      if (provider === 'codex') return { ok: true, data: await openai(from, to, k) }
      if (typeof team !== 'string' || !team.trim()) return { ok: false, error: 'xAI also needs your team ID.' }
      const { url, ...init } = xaiUsageRequest(team, k, new Date(from), new Date(to))
      return parseXaiUsage(await ask('xAI', url, init))
    } catch (e) { return { ok: false, error: e instanceof Told ? e.message : 'The report could not be read.' } }
  }
}
