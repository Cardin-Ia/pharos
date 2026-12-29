import { localDay } from './collector'
import { costOf, normalizeModel, type Price } from './pricing'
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
  /** Tokens on models that have no price. Shown next to the cost, never hidden in it. */
  unpricedTokens: number
}

export const zero = (): Totals => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tokens: 0, requests: 0, cost: 0, unpricedTokens: 0 })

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
  if (cost) t.cost += cost.total
  else t.unpricedTokens += tokens
}

export function rangeStart(range: Range, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (range === 'week') d.setDate(d.getDate() - 6)
  if (range === 'month') d.setDate(1)
  if (range === 'all') return '0000-00-00'
  return localDay(d.getTime())
}

export function filterBuckets(buckets: UsageBucket[], from: string, to = '9999-99-99', provider?: Provider) {
  return buckets.filter((b) => b.day >= from && b.day <= to && (!provider || b.provider === provider))
}

export function totals(buckets: UsageBucket[], prices: Map<string, Price>): Totals {
  const t = zero()
  for (const b of buckets) addTo(t, b, prices)
  return t
}

export function groupBy(buckets: UsageBucket[], dim: Dimension, prices: Map<string, Price>) {
  const map = new Map<string, Totals & { name: string; provider: Provider; priced: boolean }>()
  for (const b of buckets) {
    const name = dim === 'model' ? normalizeModel(b.model) : b.project
    let t = map.get(name)
    if (!t) {
      t = { ...zero(), name, provider: b.provider, priced: true }
      map.set(name, t)
    }
    addTo(t, b, prices)
    if (!prices.has(normalizeModel(b.model))) t.priced = false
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
    const b = localDay(to.getTime())
    points.push({ key: a, label, totals: totals(filterBuckets(buckets, a, b), prices) })
  }
  return points
}

export function unknownModels(buckets: UsageBucket[], prices: Map<string, Price>): string[] {
  const s = new Set<string>()
  for (const b of buckets) {
    const n = normalizeModel(b.model)
    if (!prices.has(n)) s.add(n)
  }
  return [...s].sort()
}

export const BUDGET_STEPS = [50, 80, 100] as const

/** The highest budget step passed so far, or 0. */
export function budgetStep(cost: number, budget: number): 0 | 50 | 80 | 100 {
  if (budget <= 0) return 0
  const pct = (cost / budget) * 100
  let hit: 0 | 50 | 80 | 100 = 0
  for (const s of BUDGET_STEPS) if (pct >= s) hit = s
  return hit
}
