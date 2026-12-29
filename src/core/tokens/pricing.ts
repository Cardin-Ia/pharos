import type { Provider, UsageBucket } from './types'

export interface Rates {
  input: number
  output: number
  cacheRead: number
  cacheWriteShort: number
  cacheWriteLong: number
}

/** US dollars per million tokens. */
export interface Price extends Rates {
  id: string
  provider: Provider
  /** Prompts above this size use `long`. */
  longOver?: 100_000 | 272_000
  long?: Rates
  /** Multiplier for fast mode, where the provider sells it. */
  fast?: number
  custom?: boolean
}

export const PRICES_CHECKED = '2026-12-29'
export const PRICE_SOURCES: Record<Provider, string> = {
  claude: 'https://platform.claude.com/docs/en/about-claude/pricing',
  codex: 'https://developers.openai.com/api/docs/pricing',
}

const c = (id: string, input: number, output: number, cacheRead: number, extra: Partial<Price> = {}): Price => ({
  id, provider: 'claude', input, output, cacheRead, cacheWriteShort: +(input * 1.25).toFixed(4), cacheWriteLong: input * 2, ...extra,
})
const o = (id: string, input: number, output: number, cacheRead: number, write?: [number, number], long?: [number, number, number]): Price => ({
  id, provider: 'codex', input, output, cacheRead,
  cacheWriteShort: write?.[0] ?? input, cacheWriteLong: write?.[1] ?? input,
  ...(long && {
    longOver: 272_000 as const,
    long: {
      input: long[0], output: long[1], cacheRead: long[2],
      cacheWriteShort: write ? write[0] * 2 : long[0], cacheWriteLong: write ? write[1] * 2 : long[0],
    },
  }),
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
  o('gpt-5.5', 5, 30, 0.5, undefined, [10, 45, 1]),
  o('gpt-5.4', 2.5, 15, 0.25, undefined, [5, 22.5, 0.5]),
  o('gpt-5.4-mini', 0.75, 4.5, 0.075),
  o('gpt-5.4-nano', 0.2, 1.25, 0.02),
  o('gpt-5.3-codex', 1.75, 14, 0.175),
  o('gpt-5.2', 1.75, 14, 0.175),
  o('gpt-5.1', 1.25, 10, 0.125),
]

/** `us.anthropic.claude-opus-4-5-20251101-v1:0[1m]` and friends all mean the same model. */
export function normalizeModel(model: string): string {
  return model
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, '')
    .replace(/^.*\//, '')
    .replace(/^(?:[a-z]+\.)*(?=claude|gpt)/, '')
    .replace(/-v\d+(:\d+)?$/, '')
    .replace(/@\d{8}$/, '')
    .replace(/-20\d{6}$/, '')
    .replace(/-20\d\d-\d\d-\d\d$/, '')
}

export function mergePrices(overrides: Price[]): Price[] {
  const map = new Map(DEFAULT_PRICES.map((p) => [p.id, p]))
  for (const p of overrides) map.set(p.id, { ...p, custom: true })
  return [...map.values()]
}

export function indexPrices(prices: Price[]): Map<string, Price> {
  return new Map(prices.map((p) => [p.id.toLowerCase(), p]))
}

export interface CostParts {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  total: number
}

/** Returns null when the model has no price, so callers must show it as unpriced rather than free. */
export function costOf(b: UsageBucket, prices: Map<string, Price>): CostParts | null {
  const p = prices.get(normalizeModel(b.model))
  if (!p) return null
  const floor = b.ctx === 2 ? 272_000 : b.ctx === 1 ? 100_000 : 0
  const r: Rates = p.long && p.longOver && floor >= p.longOver ? p.long : p
  const k = (b.fast ? (p.fast ?? 1) : 1) / 1e6
  const input = b.input * r.input * k
  const output = b.output * r.output * k
  const cacheRead = b.cacheRead * r.cacheRead * k
  const cacheWrite = (b.cacheWriteShort * r.cacheWriteShort + b.cacheWriteLong * r.cacheWriteLong) * k
  return { input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite }
}
