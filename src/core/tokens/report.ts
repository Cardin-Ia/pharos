import { localDay } from './collector'
import { costOf, normalizeModel, priceKey, type ModelId, type Price } from './pricing'
import type { Provider, UsageBucket } from './types'

export type Range = 'day' | 'week' | 'month' | 'all'
export type Dimension = 'model' | 'project'

export interface Totals {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  tokens: number
  requests: number
  /** Dollars for priced models only. */
  cost: number
  /** Portion of cost reported by xAI. */
  billed: number
  /** Standard rates may understate the cost of long prompts in Grok turns. */
  grokEstimated: boolean
  /** Tokens on models that have no price. Shown next to the cost, never hidden in it. */
  unpricedTokens: number
}

export const zero = (): Totals => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tokens: 0, requests: 0, cost: 0, billed: 0, grokEstimated: false, unpricedTokens: 0 })

export function addTo(t: Totals, b: UsageBucket, prices: Map<string, Price>) {
  const cw = b.cacheWriteShort + b.cacheWriteLong
  const tokens = b.input + b.output + b.cacheRead + cw
  t.input += b.input
  t.output += b.output
  t.cacheRead += b.cacheRead
  t.cacheWrite += cw
  t.tokens += tokens
  t.requests += b.requests
  const cost = costOf(b, prices)
  if (!cost) t.unpricedTokens += tokens
  else {
    t.cost += cost.total
    if ('billed' in cost) t.billed += cost.total
    else if (b.provider === 'grok') t.grokEstimated = true
  }
}

export function rangeStart(range: Range, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (range === 'week') d.setDate(d.getDate() - 6)
  if (range === 'month') d.setDate(1)
  if (range === 'all') return '0000-00-00'
  return localDay(d.getTime())
}

/** Ends today unless told otherwise. A log with a wrong clock can hold days that have not happened yet. */
export function filterBuckets(buckets: UsageBucket[], from: string, to = localDay(Date.now()), provider?: Provider) {
  return buckets.filter((b) => b.day >= from && b.day <= to && (!provider || b.provider === provider))
}

export function totals(buckets: UsageBucket[], prices: Map<string, Price>): Totals {
  const t = zero()
  for (const b of buckets) addTo(t, b, prices)
  return t
}

export function groupBy(buckets: UsageBucket[], dim: Dimension, prices: Map<string, Price>) {
  const map = new Map<string, Totals & { key: string; name: string; provider: Provider; priced: boolean }>()
  for (const b of buckets) {
    const key = dim === 'model' ? priceKey({ provider: b.provider, id: b.model }) : b.project
    let t = map.get(key)
    if (!t) {
      const name = dim === 'model' ? normalizeModel(b.model) : b.project
      t = { ...zero(), key, name, provider: b.provider, priced: true }
      map.set(key, t)
    }
    addTo(t, b, prices)
    if (t.unpricedTokens) t.priced = false
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
}

export interface SeriesPoint {
  key: string
  label: string
  totals: Totals
}

/** A continuous series: days with no usage are real zeros, not gaps. */
export function series(buckets: UsageBucket[], unit: 'day' | 'week' | 'month', count: number, prices: Map<string, Price>, now = new Date()): SeriesPoint[] {
  const points: SeriesPoint[] = []
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  for (let i = count - 1; i >= 0; i--) {
    let from: Date
    let to: Date
    let label: string
    if (unit === 'day') {
      from = new Date(today); from.setDate(today.getDate() - i)
      to = from
      label = from.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    } else if (unit === 'week') {
      const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) - i * 7)
      from = monday
      to = new Date(monday); to.setDate(monday.getDate() + 6)
      label = from.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    } else {
      from = new Date(today.getFullYear(), today.getMonth() - i, 1)
      to = new Date(today.getFullYear(), today.getMonth() - i + 1, 0)
      label = from.toLocaleDateString(undefined, { month: 'short' })
    }
    const a = localDay(from.getTime())
    // This week and month are not over yet. Days still to come stay out, like in every other figure.
    const b = localDay(Math.min(to.getTime(), today.getTime()))
    points.push({ key: a, label, totals: totals(filterBuckets(buckets, a, b), prices) })
  }
  return points
}

export function unknownModels(buckets: UsageBucket[], prices: Map<string, Price>): ModelId[] {
  const missing = new Map<string, ModelId>()
  for (const b of buckets) {
    if (costOf(b, prices)) continue
    const key = priceKey({ provider: b.provider, id: b.model })
    if (!missing.has(key)) missing.set(key, { provider: b.provider, id: normalizeModel(b.model) })
  }
  return [...missing.values()].sort((a, b) => a.id.localeCompare(b.id) || a.provider.localeCompare(b.provider))
}

/** What a set of totals is worth, in words when a number would mislead. */
export type Worth = 'none' | 'unknown' | 'partial' | 'full'
export const worth = (t: Totals): Worth => (!t.tokens ? 'none' : t.unpricedTokens >= t.tokens ? 'unknown' : t.unpricedTokens > 0 ? 'partial' : 'full')

/** Tokens dated after today, which no range includes. */
export const futureTokens = (buckets: UsageBucket[], today = localDay(Date.now())) =>
  buckets.reduce((a, b) => (b.day > today ? a + b.input + b.output + b.cacheRead + b.cacheWriteShort + b.cacheWriteLong : a), 0)

/** Budgets run by calendar week, Monday first, or calendar month. */
export function budgetStart(period: 'week' | 'month', now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), period === 'month' ? 1 : now.getDate() - ((now.getDay() + 6) % 7))
  return localDay(d.getTime())
}

export const BUDGET_STEPS = [50, 80, 100] as const

/** The highest budget step passed so far, or 0. */
export function budgetStep(cost: number, budget: number): 0 | 50 | 80 | 100 {
  if (budget <= 0) return 0
  // Millionths of a dollar as whole numbers, so fifty ten cent charges are five dollars and not a hair less.
  const spent = Math.round(cost * 1e6)
  const all = Math.round(budget * 1e6)
  let hit: 0 | 50 | 80 | 100 = 0
  for (const s of BUDGET_STEPS) if (spent * 100 >= all * s) hit = s
  return hit
}
