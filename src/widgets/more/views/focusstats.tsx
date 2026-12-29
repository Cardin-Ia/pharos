import { Play } from 'lucide-react'
import { useState } from 'react'
import { focusDays, hoursText, plusDays, streaks, sumDays, weekStartOf } from '../../../core/numbers'
import { useData } from '../../../store/data'
import { useSettings } from '../../../store/settings'
import { Button, chartKeys, cx, Empty, Segmented, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../focusstats'
import { useBox } from './bits'

type Range = 'week' | 'month' | 'quarter'
const short = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export default function FocusStats() {
  const o = useMine(options)
  const { focusLog, startTimer, timer, ...rest } = useData()
  const work = useSettings((s) => s.focus.work)
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const [pick, setRange] = useState<Range | null>(null)
  const [tip, setTip] = useState<number | null>(null)
  const range = pick ?? (o.range as Range)
  if (!focusLog.length) return <Empty title="No focus sessions yet" action={<Button small disabled={!!timer} onClick={() => startTimer(work, 'work')}><Play size={14} /> {timer ? 'One is running' : `Focus for ${work} min`}</Button>}>Finish one with the focus timer and it is counted here.</Empty>
  const days = focusDays({ ...rest, focusLog })
  const today = plusDays(now, 0)
  // Twelve weeks come one bar a week, the rest one bar a day.
  const bars = range === 'quarter'
    ? Array.from({ length: 12 }, (_, i) => { const from = plusDays(weekStartOf(now), (i - 11) * 7); return { from, to: plusDays(from, 7) } })
    : Array.from({ length: range === 'week' ? 7 : 30 }, (_, i, n = range === 'week' ? 7 : 30) => { const from = plusDays(today, i + 1 - n); return { from, to: plusDays(from, 1) } })
  const vals = bars.map((b) => ({ ...b, min: sumDays(days, b.from, b.to), n: focusLog.filter((f) => f.at >= b.from && f.at < b.to).length }))
  const top = Math.max(60, ...vals.map((v) => v.min))
  const start = bars[0]!.from
  const inside = focusLog.filter((f) => f.at >= start && f.at <= now)
  const total = inside.reduce((a, f) => a + f.minutes, 0)
  const run = streaks(days, now)
  const x = tip === null ? null : vals[tip]!
  const named = new Map<string, number>()
  for (const f of inside) { const k = f.label?.trim() || ''; named.set(k, (named.get(k) ?? 0) + f.minutes) }
  const on = [...named].filter(([k]) => k).sort((a, b) => b[1] - a[1])
  const hours = Array.from({ length: 24 }, (_, h) => inside.filter((f) => new Date(f.at - f.minutes * 30e3).getHours() === h).reduce((a, f) => a + f.minutes, 0))
  const peak = hours.indexOf(Math.max(...hours))
  const hourText = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', hour12: !h24 })
  const facts = [
    { n: String(inside.length), t: inside.length === 1 ? 'session' : 'sessions' }, { n: inside.length ? hoursText(Math.round(total / inside.length)) : '0 min', t: 'each, on average' }, { n: String(run.now), t: run.now === 1 ? 'day in a row' : 'days in a row' }, { n: String(run.best), t: 'days at best' },
  ]
  const roomy = box.h > 330
  return (
    <div className="fstats" ref={ref}>
      <header className="thing-top">
        <span className="fs-num" aria-live="polite"><b className="big">{hoursText(x ? x.min : total)}</b><small>{x ? `${range === 'quarter' ? `Week of ${short(x.from)}` : new Date(x.from).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, ${x.n} session${x.n === 1 ? '' : 's'}` : range === 'week' ? 'in the last 7 days' : range === 'month' ? 'in the last 30 days' : 'in the last 12 weeks'}</small></span>
        {box.w > 300 && box.h > 110 && <Segmented label="Range" value={range} set={(r) => { setRange(r); setTip(null) }} options={[{ id: 'week', name: '7 days' }, { id: 'month', name: '30 days' }, { id: 'quarter', name: '12 weeks' }]} />}
      </header>
      <div className="fs-bars" onPointerLeave={() => setTip(null)} {...chartKeys(vals.length, tip, setTip)} role="group" aria-roledescription="chart" aria-label="Focus minutes. Arrow keys read each bar.">
        {vals.map((v, i) => <span key={v.from} className={cx(tip === i && 'on', tip === null && now >= v.from && now < v.to && 'today')} onPointerEnter={() => setTip(i)} onPointerDown={() => setTip(i)}><i style={{ height: `${(v.min / top) * 100}%` }} className={cx(!v.min && 'nil')} /></span>)}
      </div>
      <div className="fs-x" aria-hidden>{range === 'week' && box.w > 200 ? vals.map((v) => <small key={v.from}>{new Date(v.from).toLocaleDateString(undefined, { weekday: 'short' })}</small>) : <><small>{short(start)}</small><small>{range === 'quarter' ? 'This week' : 'Today'}</small></>}</div>
      {box.h > 230 && <ul className="fs-facts">{facts.map((f) => <li key={f.t}><b>{f.n}</b><small>{f.t}</small></li>)}</ul>}
      {roomy && (o.on || o.hours) && <div className="fs-more">
        {o.on && on.length > 0 && <section><h3 className="head">On what</h3><ul className="fs-on">{on.slice(0, box.h > 460 ? 6 : 3).map(([k, m]) => <li key={k}><span>{k}</span><b>{hoursText(m)}</b><i style={{ width: `${(m / on[0]![1]) * 100}%` }} /></li>)}</ul></section>}
        {o.hours && inside.length > 0 && <section><h3 className="head">Most around {hourText(peak)}</h3><div className="fs-hours" role="img" aria-label={`Minutes by hour of the day, most around ${hourText(peak)}`}>{hours.map((m, h) => <i key={h} title={`${hourText(h)}: ${m} min`} style={{ height: `${Math.max(4, (m / Math.max(1, hours[peak]!)) * 100)}%` }} className={cx(h === peak && 'on', !m && 'nil')} />)}</div><div className="fs-x" aria-hidden><small>{hourText(0)}</small><small>{hourText(12)}</small><small>{hourText(23)}</small></div></section>}
      </div>}
    </div>
  )
}
