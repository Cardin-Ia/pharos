import type { Provider, UsageBucket } from './types'

export interface Rates {
  input: number
  output: number
  cacheRead: number
  cacheWriteShort: number
  cacheWriteLong: number
}

export interface ModelId {
  id: string
  provider: Provider
}

/** US dollars per million tokens. */
export interface Price extends ModelId, Rates {
  /** Grok includes the threshold. Other providers charge more above it. */
  longOver?: 100_000 | 200_000 | 272_000
  change?: { day: string; rates: Rates }
  long?: Rates
  /** Multiplier for fast mode, where the provider sells it. */
  fast?: number
  /** False when the provider lists no fast price for long prompts. */
  fastLong?: boolean
  custom?: boolean
}

export const PRICES_CHECKED = '2026-12-29'
export const PRICE_SOURCES: Record<Provider, string> = {
  claude: 'https://platform.claude.com/docs/en/about-claude/pricing',
  codex: 'https://developers.openai.com/api/docs/pricing',
  gemini: 'https://aistudio.google.com/docs/pricing',
  grok: 'https://docs.grok.com/developers/pricing',
}

const c = (id: string, input: number, output: number, cacheRead: number, extra: Partial<Price> = {}): Price => ({
  id, provider: 'claude', input, output, cacheRead, cacheWriteShort: +(input * 1.25).toFixed(4), cacheWriteLong: input * 2, ...extra,
})
const o = (id: string, input: number, output: number, cacheRead: number, write?: [number, number], long?: [number, number, number], extra: Partial<Price> = {}): Price => ({
  id, provider: 'codex', input, output, cacheRead, fast: 2,
  cacheWriteShort: write?.[0] ?? input, cacheWriteLong: write?.[1] ?? input,
  ...(long && {
    longOver: 272_000 as const,
    long: {
      input: long[0], output: long[1], cacheRead: long[2],
      cacheWriteShort: write ? write[0] * 2 : long[0], cacheWriteLong: write ? write[1] * 2 : long[0],
    },
  }),
  ...extra,
})

const standard = (input: number, output: number, cacheRead: number): Rates => ({
  input, output, cacheRead, cacheWriteShort: input, cacheWriteLong: input,
})
const gemini = (id: string, base: Rates, extra: Partial<Price> = {}): Price => ({ id, provider: 'gemini', ...base, ...extra })
const flash = (id: string) => gemini(id, standard(0.75, 3.75, 0.075), { change: { day: '2027-01-01', rates: standard(1.5, 7.5, 0.15) } })
const pro = (id: string) => gemini(id, standard(2, 12, 0.2), { longOver: 200_000, long: standard(4, 18, 0.4) })
const grok = (id: string, input: number, output: number, cacheRead: number): Price => ({
  id, provider: 'grok', ...standard(input, output, cacheRead),
  longOver: 200_000, long: standard(input * 2, output * 2, cacheRead * 2),
})

export const DEFAULT_PRICES: Price[] = [
  c('claude-fable-5-2', 8, 40, 0.2, { fast: 2 }),
  c('claude-mythos-5-2', 8, 40, 0.2, { fast: 2 }),
  c('claude-fable-5-1', 10, 50, 0.25),
  c('claude-mythos-5-1', 10, 50, 0.25),
  c('claude-fable-5', 10, 50, 1),
  c('claude-mythos-5', 10, 50, 1),
  c('claude-opus-5-6', 4, 20, 0.2, { fast: 2 }),
  c('claude-opus-5-5', 4, 20, 0.2, { fast: 2 }),
  c('claude-opus-5', 5, 25, 0.5, { fast: 2 }),
  c('claude-opus-4-8', 5, 25, 0.5),
  c('claude-opus-4-7', 5, 25, 0.5),
  c('claude-opus-4-6', 5, 25, 0.5),
  c('claude-opus-4-5', 5, 25, 0.5),
  c('claude-opus-4-1', 15, 75, 1.5),
  c('claude-opus-4', 15, 75, 1.5),
  c('claude-sonnet-5-6', 2, 10, 0.1),
  c('claude-sonnet-5-5', 2, 10, 0.1),
  c('claude-sonnet-5', 2, 10, 0.2),
  c('claude-sonnet-4-6', 3, 15, 0.3),
  c('claude-sonnet-4-5', 3, 15, 0.3),
  c('claude-sonnet-4', 3, 15, 0.3),
  c('claude-haiku-5-5', 0.1, 0.5, 0.01, {
    longOver: 100_000,
    long: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWriteShort: 0.625, cacheWriteLong: 1 },
  }),
  c('claude-haiku-4-5', 1, 5, 0.1),

  o('gpt-6.3-astra', 8, 40, 0.4, [10, 20], [16, 60, 0.8]),
  o('gpt-6.2-astra', 8, 40, 0.4, [10, 20], [16, 60, 0.8]),
  o('gpt-6.2-sol', 2, 10, 0.1, [2.5, 5], [4, 15, 0.2]),
  o('gpt-6.1-sol', 2, 10, 0.1, [2.5, 5], [4, 15, 0.2]),
  o('gpt-6.1-terra', 1, 5, 0.05, [1.25, 2.5], [2, 7.5, 0.1]),
  o('gpt-6-astra', 10, 50, 1, [12.5, 25], [20, 75, 2]),
  o('gpt-6-sol', 2, 10, 0.2, [2.5, 5], [4, 15, 0.4]),
  o('gpt-6-luna', 0.1, 0.5, 0.01, [0.125, 0.25], [0.2, 0.75, 0.02]),
  o('gpt-5.6-sol', 5, 30, 0.5, [6.25, 12.5], [10, 45, 1]),
  o('gpt-5.6-terra', 2, 12, 0.2, [2.5, 5], [4, 18, 0.4]),
  o('gpt-5.6-luna', 0.2, 1.2, 0.02, [0.25, 0.5], [0.4, 1.8, 0.04]),
  o('gpt-5.5', 5, 30, 0.5, undefined, [10, 45, 1], { fast: 2.5, fastLong: false }),
  o('gpt-5.4', 2.5, 15, 0.25, undefined, [5, 22.5, 0.5], { fastLong: false }),
  o('gpt-5.4-mini', 0.75, 4.5, 0.075),
  o('gpt-5.4-nano', 0.2, 1.25, 0.02, undefined, undefined, { fast: undefined }),
  o('gpt-5.3-codex', 1.75, 14, 0.175),
  o('gpt-5.2', 1.75, 14, 0.175),
  o('gpt-5.1', 1.25, 10, 0.125),

  gemini('gemini-4-carbon', standard(4, 20, 0.2)),
  gemini('gemini-4-neon', standard(3, 15, 0.15)),
  gemini('gemini-helium', standard(1.5, 7.5, 0.075)),
  gemini('gemini-4-hydrogen', standard(1.5, 7.5, 0.075)),
  flash('gemini-3.8-flash'),
  flash('gemini-3.6-flash'),
  gemini('gemini-3.5-flash-lite', standard(0.3, 2.5, 0.03)),
  gemini('gemini-3.1-flash-lite', standard(0.25, 1.5, 0.025)),
  pro('gemini-3.1-pro-preview'),
  pro('gemini-3.1-pro-preview-customtools'),

  grok('grok-4.7', 2, 6, 0.5),
  grok('grok-4.6', 2, 6, 0.5),
  grok('grok-4.5', 2, 6, 0.3),
  grok('grok-4.3', 1.25, 2.5, 0.2),
  grok('grok-4.20-multi-agent-0309', 1.25, 2.5, 0.2),
  grok('grok-4.20-0309-reasoning', 1.25, 2.5, 0.2),
  grok('grok-4.20-0309-non-reasoning', 1.25, 2.5, 0.2),
]

/** `us.anthropic.claude-opus-4-5-20251101-v1:0[1m]` and friends all mean the same model. */
export function normalizeModel(model: string): string {
  return model.trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, '')
    .replace(/^.*\//, '')
    .replace(/^(?:[a-z]+\.)*(?=claude|gpt|gemini|grok)/, '')
    .replace(/-v\d+(:\d+)?$/, '')
    .replace(/@\d{8}$/, '')
    .replace(/-20\d{6}$/, '')
    .replace(/-20\d\d-\d\d-\d\d$/, '')
}

export const priceKey = ({ provider, id }: ModelId) => provider + ':' + normalizeModel(id)

function legacyProvider(id: string): Provider | undefined {
  if (id.startsWith('claude-')) return 'claude'
  if (id.startsWith('gpt-') || id.startsWith('codex-')) return 'codex'
  if (id.startsWith('gemini-')) return 'gemini'
  if (id.startsWith('grok-')) return 'grok'
}

const RATES = ['input', 'output', 'cacheRead', 'cacheWriteShort', 'cacheWriteLong'] as const
const rates = (x: any): Rates | null => (x && RATES.every((k) => typeof x[k] === 'number' && Number.isFinite(x[k]) && x[k] >= 0 && x[k] <= 100_000) ? (Object.fromEntries(RATES.map((k) => [k, x[k]])) as unknown as Rates) : null)

/** Checks a price from a form or a file. A price is taken whole or not at all, so a cost is never worked out from half of one. */
export function cleanPrice(x: any): Price | null {
  const base = rates(x)
  if (!base || typeof x.id !== 'string' || !x.id.trim() || x.id.length > 80) return null
  const id = normalizeModel(x.id)
  const provider = x.provider === undefined ? legacyProvider(id) : x.provider
  if (!id || typeof provider !== 'string' || !Object.hasOwn(PRICE_SOURCES, provider)) return null
  const p: Price = { id, provider: provider as Provider, ...base }
  if (x.long !== undefined || x.longOver !== undefined) {
    const long = rates(x.long)
    if (!long || (x.longOver !== 100_000 && x.longOver !== 200_000 && x.longOver !== 272_000)) return null
    p.long = long
    p.longOver = x.longOver
  }
  if (x.fast !== undefined) {
    if (typeof x.fast !== 'number' || !(x.fast >= 1 && x.fast <= 20)) return null
    p.fast = x.fast
    if (x.fastLong === false) p.fastLong = false
  }
  return p
}

type SavedPrice = Price | (Omit<Price, 'provider'> & { provider?: undefined })

/** Older, unqualified names matched every provider. Keep that fallback only for
 * ambiguous names and apply explicit overrides last, regardless of save order. */
function restored(prices: SavedPrice[]): Price[] {
  const legacy: Price[] = []
  const named: Price[] = []
  for (const p of prices) {
    if (p.provider !== undefined) named.push(p)
    else {
      const inferred = legacyProvider(normalizeModel(p.id))
      for (const provider of inferred ? [inferred] : Object.keys(PRICE_SOURCES)) {
        const price = cleanPrice({ ...p, provider })
        if (price) legacy.push(price)
      }
    }
  }
  return legacy.concat(named)
}

export function withoutPrice(overrides: SavedPrice[], model: ModelId) {
  const key = priceKey(model)
  return restored(overrides).filter((p) => priceKey(p) !== key)
}

export function mergePrices(overrides: SavedPrice[]): Price[] {
  const map = new Map(DEFAULT_PRICES.map((p) => [priceKey(p), p]))
  for (const p of restored(overrides)) map.set(priceKey(p), { ...p, custom: true })
  return [...map.values()]
}

const times = (r: Rates, k: number): Rates => ({ input: r.input * k, output: r.output * k, cacheRead: r.cacheRead * k, cacheWriteShort: r.cacheWriteShort * k, cacheWriteLong: r.cacheWriteLong * k })

/**
 * Codex logs do not say which speed a request ran at. `codexFast` is the person saying theirs run in the fast tier,
 * and prices every Codex request that way.
 */
export function indexPrices(prices: SavedPrice[], codexFast = false): Map<string, Price> {
  return new Map(restored(prices).map((p) => {
    const k = codexFast && p.provider === 'codex' ? (p.fast ?? 1) : 1
    return [priceKey(p), k === 1 ? p : { ...p, ...times(p, k), long: p.long && times(p.long, p.fastLong === false ? 1 : k), fast: undefined }]
  }))
}

export interface CostParts {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  total: number
}

function applies(b: UsageBucket, threshold: Price['longOver']) {
  if (threshold === 100_000) return b.ctx !== 0
  if (threshold === 200_000) return b.ctx === 2 || b.ctx === 4 || (b.provider === 'grok' && b.ctx === 3)
  return threshold === 272_000 && b.ctx === 2
}

export interface ReportedCost { total: number; billed: true }

/** Returns null when the model has no price, so callers must show it as unpriced rather than free. */
export function costOf(b: UsageBucket, prices: Map<string, Price>): CostParts | ReportedCost | null {
  const p = prices.get(priceKey({ provider: b.provider, id: b.model }))
  if (b.provider === 'grok' && b.billed !== undefined && !p?.custom) return { total: b.billed, billed: true }
  if (!p) return null
  const long = p.long && applies(b, p.longOver) ? p.long : null
  const r = long ?? (!p.custom && p.change && b.day >= p.change.day ? p.change.rates : p)
  const k = (b.fast && !(long && p.fastLong === false) ? (p.fast ?? 1) : 1) / 1e6
  const input = b.input * r.input * k
  const output = b.output * r.output * k
  const cacheRead = b.cacheRead * r.cacheRead * k
  const cacheWrite = (b.cacheWriteShort * r.cacheWriteShort + b.cacheWriteLong * r.cacheWriteLong) * k
  return { input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite }
}
