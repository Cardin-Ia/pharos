import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { doneDeadlines, doneTasks, focusDays, hoursText, onTimeRate, plusDays, streaks, sumDays, taskDays, weekOf, weekStartOf, yearGrid, type Days } from '../core/numbers'
import { indexPrices, mergePrices } from '../core/tokens/pricing'
import { totals } from '../core/tokens/report'
import { useFeed } from '../engine/feeds'
import { counted } from '../engine/links'
import { caps } from '../platform'
import { isDemo } from '../platform/storage'
import { withCloud } from '../core/tokens/cloud'
import { useBulk, useData } from '../store/data'
import { useBrought } from '../store/links'
import { useSettings } from '../store/settings'
import { ui, useUi } from '../store/ui'
import { chartKeys, compact, cx, Dialog, Empty, IconButton, money, Segmented, useNow } from './kit'

const date = (t: number, o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => new Date(t).toLocaleDateString(undefined, o)

/** What was used and spent on each day, from the logs this device has read. */
function useTokenDays(): { cost: Days; count: Days; /** Tokens nobody knows the price of. */ gap: Days } | null {
  const feed = useFeed('tokens').data?.buckets
  const imported = useBulk((s) => s.imported?.buckets)
  const { prices, codexFast } = useSettings()
  const cloud = useBulk((s) => s.cloud)
  const buckets = useMemo(() => withCloud(caps.logs || isDemo ? feed : imported, isDemo ? undefined : cloud), [feed, imported, cloud])
  return useMemo(() => {
    if (!buckets?.length) return null
    const index = indexPrices(mergePrices(prices), codexFast)
    const by = new Map<string, typeof buckets>()
    for (const b of buckets) { const l = by.get(b.day); if (l) l.push(b); else by.set(b.day, [b]) }
    const all = [...by].map(([day, l]) => [day, totals(l, index)] as const)
    return { cost: new Map(all.map(([day, t]) => [day, t.cost])), count: new Map(all.map(([day, t]) => [day, t.input + t.output + t.cacheRead + t.cacheWrite])), gap: new Map(all.map(([day, t]) => [day, t.unpricedTokens])) }
  }, [buckets, prices, codexFast])
}

function Year({ days, now, unit, also, gap }: { days: Days; now: number; unit: (n: number) => string; /** Tokens of a day, which can be there without a price. */ also?: Days; gap?: Days }) {
  const grid = useMemo(() => yearGrid(days, now), [days, now])
  const flat = grid.flat()
  const [tip, setTip] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // The newest days are on the right, and the dialog has no size until it has opened.
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => { if (el.scrollWidth) { el.scrollLeft = el.scrollWidth; if (el.clientWidth) o.disconnect() } }); o.observe(el); return () => o.disconnect() }, [])
  // A new day moves every square along, so the finger would be on another one.
  useEffect(() => setTip(null), [now])
  const c = flat[tip ?? -1] ?? flat.at(-1)!
  const months = grid.map((w, i) => { const d = new Date(w[0]!.t); return i === 0 || new Date(grid[i - 1]![0]!.t).getMonth() !== d.getMonth() ? date(d.getTime(), { month: 'short' }) : '' })
  // A month that begins right at the edge would run into the next name.
  if (months[1]) months[0] = ''
  return (
    <figure className="year">
      <div className="year-box" ref={box}>
        <div className="year-months" aria-hidden>{months.map((m, i) => <span key={i}>{m}</span>)}</div>
        <div className="cells year-cells" onPointerLeave={() => setTip(null)} onPointerMove={(e) => { const i = (e.target as HTMLElement).dataset.i; if (i) setTip(+i) }} {...chartKeys(flat.length, tip, setTip)} role="group" aria-roledescription="chart" aria-label="The last year, one square for each day. Arrow keys go from day to day.">
          {flat.map((x, i) => <i key={x.day} data-i={i} data-l={x.level || undefined} className={cx(tip === i && 'at')} />)}
        </div>
      </div>
      <figcaption><b aria-live="polite">{tip === null ? 'Today' : date(c.t, { weekday: 'short', month: 'short', day: 'numeric' })}: {c.n ? `${unit(c.n)}${gap?.get(c.day) ? ' or more' : ''}` : also?.get(c.day) ? 'no price known' : 'nothing'}{!!also?.get(c.day) && `, ${compact(also.get(c.day)!)} tokens`}</b><span className="year-key" aria-hidden>Less <i /><i data-l="1" /><i data-l="2" /><i data-l="3" /><i data-l="4" /> More</span></figcaption>
    </figure>
  )
}

/** Two weeks next to each other. The thin bar is the week before. */
function Pair({ name, now, was: before, show, than, gap }: { name: string; now: number | null; was: number | null; show: (n: number) => string; than: string; /** Whether some of it has no price, now and before. */ gap?: [boolean, boolean] }) {
  // Nobody counted back then, which is not the same as nothing.
  if (now === null) return <li><span>{name}</span><b>No data</b><small>nothing was recorded for this week</small></li>
  const was = before ?? 0
  const top = Math.max(now, was, 0.01)
  const d = now - was
  return (
    <li><span>{name}</span><b>{gap?.[0] ? (now ? `${show(now)} or more` : 'No price') : show(now)}</b>
      <span className="pair-bars" aria-hidden><i style={{ width: `${(now / top) * 100}%` }} /><i style={{ width: `${(was / top) * 100}%` }} /></span>
      <small>{gap?.[0] || (gap?.[1] && before !== null) ? 'some models have no known price' : before === null ? `no data for ${than}` : !was && !now ? 'none in both weeks' : !d ? `the same as ${than}` : `${show(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than ${than}`}</small></li>
  )
}

export function NumbersSheet() {
  const open = useUi((s) => s.sheet === 'numbers')
  return open ? <Numbers /> : null
}

function Numbers() {
  const data = useData()
  const github = useFeed('github').data
  const tokens = useTokenDays()
  const now = useNow(60e3)
  const [metric, setMetric] = useState('focus')
  const [back, setBack] = useState(0)
  const focus = useMemo(() => focusDays(data), [data])
  const tasks = useMemo(() => taskDays(data), [data])
  const git: Days | null = useMemo(() => (github ? new Map(github.days.map((d) => [d.day, d.count])) : null), [github])
  const day = Math.floor(plusDays(now, 0))
  const from = plusDays(weekStartOf(now), -7 * back)
  const w = useMemo(() => weekOf(data, from), [data, from])
  // A week that is still running is held against the same days of the one before, not all seven.
  const soFar = back ? 7 : Math.min(7, Math.round((day - from) / 86400e3) + 1)
  const p = useMemo(() => weekOf(data, plusDays(from, -7), soFar), [data, from, soFar])
  const than = soFar < 7 ? 'last week by this day' : 'the week before'
  const run = streaks(focus, now)
  const rate = onTimeRate(data)
  const brought = useBrought()
  // What connections count for each day, like songs or commits. Each has its own unit.
  const others = useMemo(() => counted().map((c) => ({ ...c, id: `${c.from}:${c.name}` })), [brought])
  const other = others.find((c) => c.id === metric)
  const days = other?.days ?? ({ focus, tasks, github: git, tokens: tokens?.cost ?? null } as Record<string, Days | null>)[metric] ?? null
  const unit = other?.unit ?? ({ focus: hoursText, tasks: (n: number) => `${n} task${n === 1 ? '' : 's'}`, github: (n: number) => `${n} event${n === 1 ? '' : 's'}`, tokens: (n: number) => money(n) } as Record<string, (n: number) => string>)[metric] ?? String
  const all = [...focus.values()].reduce((a, b) => a + b, 0)
  const first = Math.min(...data.focusLog.map((f) => f.at), ...doneTasks(data).map((t) => t.at), ...doneDeadlines(data).map((t) => t.at))
  const nothing = !Number.isFinite(first) && !git && !tokens && !others.length
  // Days before the first one that was recorded have no number, rather than a zero.
  const start = (d: Days) => new Date(`${[...d.keys()].sort()[0]}T00:00`).getTime()
  const part = (d: Days, a: { from: number; to: number }, whole: boolean) => (d.size && (whole ? a.from >= start(d) : a.to > start(d)) ? sumDays(d, a.from, a.to) : null)
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title="Statistics" className="wide">
      {nothing ? <Empty title="Nothing counted yet">Finish a task or a focus block and it shows up here. Pharos only counts what really happened on this device.</Empty> : (
        <div className="numbers">
          <dl className="figures">
            <div><dt>Focus</dt><dd>{all ? hoursText(all) : '0 min'}</dd><small>{data.focusLog.length} block{data.focusLog.length === 1 ? '' : 's'}</small></div>
            <div><dt>Tasks finished</dt><dd>{doneTasks(data).length}</dd><small>{sumDays(tasks, day, plusDays(day, 1))} today</small></div>
            <div><dt>Focus streak</dt><dd>{run.now} day{run.now === 1 ? '' : 's'}</dd><small>best {run.best}</small></div>
            <div><dt>Deadlines in time</dt><dd>{rate.done ? `${rate.inTime} of ${rate.done}` : 'No data'}</dd><small>{rate.unmarked ? `${rate.unmarked} passed without a mark` : rate.done ? 'of those you marked as handed in' : 'Mark one as handed in to start'}</small></div>
          </dl>
          <section aria-label="Your year">
            <div className="chart-head"><h3>Your year</h3><Segmented label="What to show" value={metric} set={setMetric} options={[{ id: 'focus', name: 'Focus' }, { id: 'tasks', name: 'Tasks' }, { id: 'github', name: 'GitHub' }, { id: 'tokens', name: 'Tokens' }, ...others.map((c) => ({ id: c.id, name: c.name }))]} /></div>
            {days ? <Year key={metric} days={days} now={day} unit={unit} {...(metric === 'tokens' && { also: tokens!.count, gap: tokens!.gap })} /> : <p className="quiet no-days">{metric === 'github' ? 'No GitHub data. Add your username in Settings, under Connections.' : caps.logs ? 'No token logs were found on this computer yet.' : 'No token logs yet. Add log files in the token tracker, or use the desktop app, which reads them by itself.'}</p>}
            {metric === 'github' && git && <p className="fine">Pharos reads the last 28 days from GitHub, so older days are empty here.</p>}
          </section>
          <section aria-label="Weekly review" className="review">
            <div className="chart-head"><h3>{back === 0 ? 'This week' : back === 1 ? 'Last week' : 'The week of'} <small>{date(w.from)} to {date(plusDays(w.to, -1))}</small></h3>
              <span className="btn-line"><IconButton label="The week before" onClick={() => setBack(back + 1)}><ChevronLeft size={16} /></IconButton><IconButton label="The week after" disabled={!back} onClick={() => setBack(back - 1)}><ChevronRight size={16} /></IconButton></span></div>
            <ul className="week-list">
              <Pair than={than} name="Focus" now={w.focus} was={p.focus} show={(n) => (n ? hoursText(n) : '0 min')} />
              <Pair than={than} name="Tasks finished" now={w.tasks} was={p.tasks} show={String} />
              <Pair than={than} name="Deadlines handed in" now={w.deadlines} was={p.deadlines} show={String} />
              {git && <Pair than={than} name="GitHub activity" now={part(git, w, true)} was={part(git, p, true)} show={compact} />}
              {others.map((c) => <Pair key={c.id} than={than} name={c.name} now={part(c.days, w, false)} was={part(c.days, p, false)} show={c.unit} />)}
              {tokens && <Pair than={than} name="Tokens used" now={part(tokens.count, w, false)} was={part(tokens.count, p, false)} show={compact} />}
              {tokens && <Pair than={than} name="Token cost, estimated" now={part(tokens.cost, w, false)} was={part(tokens.cost, p, false)} show={money} gap={[sumDays(tokens.gap, w.from, w.to) > 0, sumDays(tokens.gap, p.from, p.to) > 0]} />}
            </ul>
            <p className="quiet">{w.best ? `Best day: ${date(w.best.t, { weekday: 'long' })}, with ${hoursText(w.best.minutes)} of focus. ${w.sessions} block${w.sessions === 1 ? '' : 's'} in the whole week.` : back ? 'No focus blocks that week.' : 'No focus blocks yet this week.'}{w.deadlines ? ` ${w.inTime} of ${w.deadlines} deadline${w.deadlines === 1 ? '' : 's'} in time.` : ''}</p>
          </section>
          {Number.isFinite(first) && <p className="fine">Counted on this device since {date(first, { month: 'long', day: 'numeric', year: 'numeric' })}. Things that were cleared away before version 2 were not kept, so they are not in here.</p>}
        </div>
      )}
    </Dialog>
  )
}
