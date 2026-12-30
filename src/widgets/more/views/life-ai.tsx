import { useMemo, useState } from 'react'
import { localDay } from '../../../core/tokens/collector'
import { priceKey, type Price } from '../../../core/tokens/pricing'
import { budgetStart, filterBuckets, groupBy, rangeStart, series, totals, type Totals } from '../../../core/tokens/report'
import { forecast } from '../../../core/life'
import { plusDays } from '../../../core/numbers'
import { useSettings } from '../../../store/settings'
import { ui } from '../../../store/ui'
import { Button, chartKeys, compact, cx, Empty, money, Segmented } from '../../../ui/kit'
import { useMine } from '../../options'
import { PROVIDERS, useUsage } from '../../tokens'
import { options } from '../models'
import { Ring } from './life-bits'

const viz = (p: string) => `var(--viz-${PROVIDERS.findIndex((x) => x.id === p) + 1})`
const None = ({ feed, local }: { feed: { at: number; error: string | null }; local: boolean }) => local && !feed.at ? <div className="loading" role="status" aria-label="Reading logs"><i /><i /><i /></div>
  : <Empty title="No AI use to count yet" action={<Button small onClick={() => ui({ sheet: 'tokens' })}>Open the token tracker</Button>}>{feed.error || 'It counts from the logs of Claude Code, Codex, Gemini CLI and Grok Build.'}</Empty>

export function Forecast() {
  const { buckets, prices, today, feed, local } = useUsage()
  const { budget, set } = useSettings()
  const [at, setAt] = useState<number | null>(null)
  const noon = new Date(`${today}T12:00`)
  const from = new Date(`${budgetStart(budget.period, noon)}T12:00`)
  const len = budget.period === 'week' ? 7 : new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate()
  const done = Math.round((noon.getTime() - from.getTime()) / 86400e3) + 1
  const days = useMemo(() => (buckets ? series(buckets, 'day', done, prices, new Date(`${today}T12:00`)).map((d) => d.totals.cost) : []), [buckets, prices, done, today])
  if (!buckets?.length) return <None feed={feed} local={local} />
  const f = forecast(days, len - done)
  const limit = budget.on ? budget.amount : 0
  const top = Math.max(limit, f.end, 0.01) * 1.12
  let sum = 0
  const line = days.map((d) => (sum += d))
  const all = Array.from({ length: len }, (_, i) => line[i] ?? f.spent + f.rate * (i + 1 - done))
  const [X, Y] = [(i: number) => (i / Math.max(1, len - 1)) * 300, (v: number) => 100 - (v / top) * 100]
  const path = (a: number, b: number) => all.slice(a, b).map((v, i) => `${i ? 'L' : 'M'}${X(a + i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ')
  const hit = limit ? all.findIndex((v) => v >= limit) : -1
  const dayText = (i: number) => new Date(plusDays(from.getTime(), i)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const word = budget.period === 'week' ? 'week' : 'month'
  return (
    <div className="life fore">
      <header className="l-head"><div className="grow"><small className="quiet">{at === null ? `Likely at the end of the ${word}` : `${dayText(at)}${at >= done ? ', if it goes on like this' : ''}`}</small><b className="l-big" aria-live="polite">{money(at === null ? f.end : all[at]!)}</b></div>
        {limit > 0 && <Ring part={f.spent / limit} size={52} tone={f.spent > limit ? 'var(--bad)' : undefined}>{Math.round((f.spent / limit) * 100)}%</Ring>}</header>
      <div className="fore-chart" role="group" aria-roledescription="chart" aria-label={`Spending per day of the ${word}. Arrow keys read each day.`} {...chartKeys(len, at, setAt)} onPointerLeave={() => setAt(null)} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(len - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (len - 1))))) }}>
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden>
          <path className="area" d={`${path(0, done)} L${X(done - 1)} 100 L0 100 Z`} />{limit > 0 && <path className="limit" d={`M0 ${Y(limit)} H300`} />}
          <path className="line" d={path(0, done)} /><path className="line next" d={path(done - 1, len)} />{at !== null && <path className="at" d={`M${X(at)} 0 V100`} />}
        </svg>
        <i className="dot" style={{ left: `${(X(at ?? done - 1) / 300) * 100}%`, top: `${Y(all[at ?? done - 1]!)}%` }} aria-hidden />
        {limit > 0 && <small className="limit-word" style={{ top: `${Y(limit)}%` }}>{money(limit)}</small>}
      </div>
      <div className="fore-ends quiet"><small>{dayText(0)}</small><small>{dayText(len - 1)}</small></div>
      <dl className="l-facts"><div><dt>So far</dt><dd>{money(f.spent)}</dd></div><div><dt>A day</dt><dd>{money(f.rate)}</dd></div><div><dt>{limit ? 'Budget' : 'Budget'}</dt><dd>{limit ? money(limit) : <button type="button" className="link" onClick={() => { set({ budget: { ...budget, on: true } }); ui({ sheet: 'tokens' }) }}>Set one</button>}</dd></div></dl>
      {limit > 0 && <p className={cx('fore-say', hit >= 0 && 'over')}>{hit >= 0 ? (hit < done ? `Past the budget since ${dayText(hit)}.` : `It passes the budget around ${dayText(hit)}. ${money(Math.max(0, limit - f.spent) / Math.max(1, len - done))} a day would keep it inside.`) : `It stays ${money(limit - f.end)} under the budget.`}</p>}
    </div>
  )
}

const RANGES = [{ id: 'week', name: '7 days' }, { id: 'month', name: 'Month' }, { id: 'all', name: 'All' }] as const
/** What the same words would have cost at the list price of another model. */
export const wouldCost = (t: Pick<Totals, 'input' | 'output' | 'cacheRead' | 'cacheWrite'>, p: Price) => (t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWriteShort) / 1e6
export function Models() {
  const o = useMine(options)
  const { buckets, prices, today, feed, local } = useUsage()
  const [picked, setRange] = useState<'week' | 'month' | 'all' | null>(null)
  const [by, setBy] = useState<'used' | 'other'>('used')
  const range = picked ?? (o.range as 'week' | 'month' | 'all')
  const mine = useMemo(() => filterBuckets(buckets ?? [], range === 'all' ? '' : rangeStart(range, new Date(`${today}T12:00`)), localDay(new Date(`${today}T12:00`).getTime())), [buckets, range, today])
  if (!buckets?.length) return <None feed={feed} local={local} />
  const rows = groupBy(mine, 'model', prices)
  const sum = totals(mine, prices)
  const max = Math.max(0.0001, ...rows.map((r) => r.cost))
  const real = sum.cost
  const others = [...new Map([...prices.values()].map((p) => [priceKey(p), p])).values()].map((p) => ({ p, cost: wouldCost(sum, p) })).sort((a, b) => a.cost - b.cost)
  const used = new Set(rows.map((r) => r.key))
  // One of each price, those in use first.
  const seen = new Set<string>()
  const shown = others.filter(({ p, cost }) => { const k = `${p.provider}${cost.toFixed(3)}`; if (!used.has(priceKey(p)) && seen.has(k)) return false; seen.add(k); return true })
  const top = Math.max(real, ...shown.map((x) => x.cost), 0.0001)
  return (
    <div className="life models">
      <div className="btn-line"><Segmented label="Compare" value={by} set={setBy} options={[{ id: 'used', name: 'What you used' }, { id: 'other', name: 'If one did it all' }]} /><Segmented label="Counts" value={range} set={setRange} options={[...RANGES]} /></div>
      {!rows.length && <p className="quiet none">No use in this stretch.</p>}
      {by === 'used' ? <ul className="mod-list">{rows.map((r) => <li key={r.key} style={{ '--c': viz(r.provider) } as React.CSSProperties}><span className="mod-name"><i aria-hidden /><b>{r.name}</b><small>{compact(r.tokens)} tokens, {r.requests.toLocaleString()} repl{r.requests === 1 ? 'y' : 'ies'}</small></span><span className="mod-bar" aria-hidden><i style={{ width: `${(r.cost / max) * 100}%` }} /></span><span className="mod-sum"><b>{r.priced || r.cost ? money(r.cost) : 'No price'}</b><small>{r.cost && r.requests ? `${money(r.cost / r.requests)} a reply` : '\u00a0'}</small></span></li>)}</ul>
        : <><p className="quiet">The same {compact(sum.tokens)} tokens at the list price of each model. You used {money(real)}. Other models may need more or fewer tokens for the same work.</p><ul className="mod-list">{rows.length > 0 && shown.map(({ p, cost }) => <li key={priceKey(p)} className={cx(used.has(priceKey(p)) && 'mine')} style={{ '--c': viz(p.provider) } as React.CSSProperties}><span className="mod-name"><i aria-hidden /><b>{p.id}</b>{used.has(priceKey(p)) && <small>You use this</small>}</span><span className="mod-bar" aria-hidden><i style={{ width: `${(cost / top) * 100}%` }} /><em style={{ left: `${(real / top) * 100}%` }} /></span><span className="mod-sum"><b>{money(cost)}</b><small>{real ? `${cost >= real ? '+' : ''}${Math.round((cost / real - 1) * 100)}%` : ''}</small></span></li>)}</ul></>}
    </div>
  )
}
