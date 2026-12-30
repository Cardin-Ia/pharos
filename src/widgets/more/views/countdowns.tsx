import { Plus } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { countAt, gap, inOrder, partDone, type CountTo } from '../../../core/counts'
import { dayKey } from '../../../core/numbers'
import { dueText } from '../../../core/when'
import { useSettings } from '../../../store/settings'
import { change, takeOut, uid, useThings } from '../../../store/things'
import { Button, cx, Digits, Empty, localInput, Switch, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../countdowns'
import { DayInput, Edit, F, useBox } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { changeLine, removeLine } from '../../rowmenu'

const two = (n: number) => String(n).padStart(2, '0')
const days = (n: number) => `${n.toLocaleString()} day${n === 1 ? '' : 's'}`

export default function Countdowns() {
  const o = useMine(options)
  const counts = useThings((s) => s.counts)
  const h24 = useSettings((s) => s.clock24)
  const [form, setForm] = useState<CountTo | null>(null)
  const [ref, box] = useBox<HTMLDivElement>()
  const rough = Date.now()
  const all = inOrder(counts.filter((c) => !o.which || c.id === o.which), rough)
  // Only what counts seconds is drawn every second.
  const near = all[0] && !all[0].allDay && Math.abs(all[0].to - rough) < 3600e3
  const now = useNow(o.look === 'clock' || near ? 1000 : 60e3)
  const add = () => setForm({ id: uid(), title: '', at: new Date(new Date().setHours(0, 0, 0, 0)).getTime(), day: dayKey(Date.now()), allDay: true, createdAt: Date.now() })
  const sheet = form && <Form key={form.id} first={form} old={counts.some((c) => c.id === form.id)} close={() => setForm(null)} />
  const c = all[0]
  if (!c) return <><Empty title="What are you waiting for?" action={<Button small onClick={add}><Plus size={14} /> Add a date</Button>}>A trip, a birthday, the last exam. Dates behind you count up.</Empty>{sheet}</>
  const to = countAt(c, now)
  const g = gap(to, now)
  const today = dayKey(to) === dayKey(now)
  const on = `${g.past && !today ? 'Since ' : ''}${dueText(to, now, { h24, allDay: c.allDay })}${c.yearly ? ', every year' : ''}`
  const rest = all.slice(1, 1 + Math.max(0, Math.floor((box.h - (o.look === 'ring' ? 330 : 170)) / 36)))
  return (
    <div className="counts" ref={ref}>
      <button type="button" className={cx('count-main', `look-${o.look}`)} onClick={() => setForm(counts.find((x) => x.id === c.id)!)}>
        {o.look === 'clock' ? <span className="count-clock" style={{ '--l': 6 + (g.d ? String(g.d).length : 0) } as CSSProperties} role="timer" aria-label={`${days(g.d)}, ${g.h} hours, ${g.m} minutes`}>{([[g.d, 'days'], [g.h, 'hours'], [g.m, 'min'], [g.s, 'sec']] as const).filter(([n, u]) => u !== 'days' || n > 0).map(([n, u]) => <span key={u}><b><Digits>{u === 'days' ? String(n) : two(n)}</Digits></b><small>{u}</small></span>)}</span>
          : <Rest look={o.look} g={g} c={c} now={now} today={today} />}
        <b className="count-name">{c.title}</b>
        <small className="quiet">{today && c.allDay ? 'Today' : on}</small>
      </button>
      {!o.which && rest.length > 0 && <ul className="dl-rest">{rest.map((x) => { const r = gap(x.to, now); return <HeldRow name={x.title} menu={() => [changeLine(() => setForm(counts.find((y) => y.id === x.id)!)), 'line', removeLine(() => takeOut('counts', x.id, x.title))]} key={x.id}><button type="button" onClick={() => setForm(counts.find((y) => y.id === x.id)!)}><span>{x.title}</span><b>{dayKey(x.to) === dayKey(now) ? 'Today' : r.past ? `${days(r.days)} ago` : days(r.days)}</b></button></HeldRow> })}</ul>}
      {!o.which && box.h > (o.look === 'ring' ? 300 : 200) && <button type="button" className="add-row" onClick={add}><Plus size={14} /> Add a date</button>}
      {sheet}
    </div>
  )
}

function Rest({ look, g, c, now, today }: { look: string; g: ReturnType<typeof gap>; c: CountTo; now: number; today: boolean }) {
  // On the day itself the hours matter, unless it goes by the day.
  const close = today && !c.allDay && !g.past
  // When the clock is set back, a day has more than 24 of them.
  const hours = g.d * 24 + g.h
  const big = today && !close ? 'Today' : close ? (hours ? `${hours}:${two(g.m)}` : `${g.m}:${two(g.s)}`) : g.days.toLocaleString()
  const unit = today && !close ? '' : close ? (hours ? 'hours' : 'minutes') : g.past ? `day${g.days === 1 ? '' : 's'} ago` : g.days === 1 ? 'day' : 'days'
  if (look === 'ring') return (
    <span className="count-ring"><svg viewBox="0 0 100 100" aria-hidden><circle className="track" cx="50" cy="50" r="45" /><circle className="fill" cx="50" cy="50" r="45" pathLength={100} strokeDasharray={`${partDone(c, now) * 100} 100`} transform="rotate(-90 50 50)" /></svg><span><b style={{ '--l': big.length } as CSSProperties}>{big}</b>{unit && <small>{unit}</small>}</span></span>
  )
  if (look === 'dots') {
    // One dot a day while that can be seen, then one a week.
    const weekly = g.days > 120
    const n = Math.min(156, weekly ? Math.ceil(g.days / 7) : g.days)
    return <><span className="count-line"><b>{big}</b>{unit && <small>{unit}</small>}</span><span className={cx('count-dots', g.past && 'past')} aria-hidden>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>{weekly && <small className="quiet">A dot is a week</small>}</>
  }
  return <span className="count-line huge"><b>{big}</b>{unit && <small>{unit}</small>}</span>
}

function Form({ first, old, close }: { first: CountTo; old: boolean; close: () => void }) {
  const [c, set] = useState(first)
  const [day, clock] = [(c.allDay && c.day) || dayKey(c.at), localInput(c.at)]
  return (
    <Edit title={old ? first.title : 'Add a date'} onClose={close} can={!!c.title.trim()} onSave={() => change('counts', first, { ...c, title: c.title.trim() }, old, first.title)} onDelete={old ? () => takeOut('counts', c.id, first.title) : undefined}>
      <F name="What" wide><input data-first value={c.title} maxLength={120} placeholder="Flight home" onChange={(e) => set({ ...c, title: e.target.value })} /></F>
      <F name="When" wide>{c.allDay ? <DayInput required value={day} set={(v) => { if (v) set({ ...c, day: v, at: new Date(`${v}T00:00`).getTime() }) }} /> : <input type="datetime-local" required value={clock} onChange={(e) => { const at = new Date(e.target.value).getTime(); if (!Number.isNaN(at)) set({ ...c, at }) }} />}</F>
      <div className="check-line all"><span>At a time of day</span><Switch label="At a time of day" on={!c.allDay} set={(v) => { const { day: _, ...rest } = c; const at = new Date(`${day}T00:00`).getTime(); set(v ? { ...rest, allDay: false, at } : { ...rest, allDay: true, day, at }) }} /></div>
      <div className="check-line all"><span>Comes back every year</span><Switch label="Comes back every year" on={!!c.yearly} set={(v) => { const { yearly: _, ...rest } = c; set(v ? { ...rest, yearly: true } : rest) }} /></div>
    </Edit>
  )
}
