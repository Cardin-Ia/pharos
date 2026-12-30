import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { MEALS, nightLong, type MealTime, type Sleep } from '../../../core/life'
import { dayKey, hoursText, plusDays } from '../../../core/numbers'
import { fresh, put, take, useLife, write } from '../../../store/life'
import { useSettings } from '../../../store/settings'
import { pour, useThings } from '../../../store/things'
import { Button, cx, Digits, Empty, IconButton, Radios, timeOf, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options as mealOptions } from '../meals'
import { options as sleepOptions } from '../sleep'
import { Edit, F } from './bits'
import './life-bits'

const MOODS = ['Rough', 'Low', 'Fine', 'Good', 'Great']
const Face = ({ n }: { n: number }) => <svg viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="14.5" />{n === 5 ? <><path d="M8.5 13.5 q2.5 -3 5 0 M18.5 13.5 q2.5 -3 5 0" /><path className="full" d="M9 18 Q16 29 23 18 Z" /></> : <><circle className="eye" cx="11.4" cy="13" r="1.6" /><circle className="eye" cx="20.6" cy="13" r="1.6" /><path d={['M10 23 Q16 16.5 22 23', 'M11 21.5 Q16 18.5 21 21.5', 'M11 20.5 H21', 'M10 19 Q16 24.5 22 19'][n - 1]} /></>}</svg>
export function MoodBoard() {
  const moods = useLife((s) => s.moods)
  const now = useNow(60e3)
  const today = dayKey(now)
  const [off, setOff] = useState(0)
  const [day, setDay] = useState<string | null>(null)
  const at = day ?? today
  const m = moods[at]
  const first = new Date(new Date(now).getFullYear(), new Date(now).getMonth() + off, 1)
  const cells = Array.from({ length: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate() }, (_, i) => dayKey(plusDays(first.getTime(), i)))
  const name = (d: string) => (d === today ? 'today' : new Date(`${d}T12:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))
  const known = cells.flatMap((d) => moods[d]?.n ?? [])
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0
  return (
    <div className="life mood">
      <h3>{at === today ? 'How is today?' : `How was ${name(at)}?`}</h3>
      <Radios className="mood-pick" label={`Mood ${name(at)}`} manual>{MOODS.map((w, i) => <button key={w} type="button" role="radio" aria-checked={m?.n === i + 1} data-mood={i + 1} onClick={() => write('moods', at, m?.n === i + 1 ? undefined : { ...m, n: i + 1 })}><Face n={i + 1} /><small>{w}</small></button>)}</Radios>
      {m && <input className="mood-note" key={at} aria-label="What made it so" placeholder="What made it so?" maxLength={300} defaultValue={m.note ?? ''} onBlur={(e) => { const note = e.target.value.trim(); if (note !== (m.note ?? '')) write('moods', at, { n: m.n, ...(note && { note }) }) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />}
      {!Object.keys(moods).length ? <Empty title="See how your days go">Press the face that fits today, and add a word on why if you like. Do it once a day and the month fills with color, so you can see what kind of days you have.</Empty> : <>
      <header className="l-sub"><h3>{first.toLocaleDateString(undefined, { month: 'long', ...(first.getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) })}</h3>{mean > 0 && <small className="quiet">Mostly {MOODS[Math.round(mean) - 1]!.toLowerCase()}</small>}<IconButton label="Month before" onClick={() => setOff(off - 1)}><ChevronLeft size={15} /></IconButton><IconButton label="Month after" disabled={off >= 0} onClick={() => setOff(off + 1)}><ChevronRight size={15} /></IconButton></header>
      <div className="mood-grid">{cells.map((d, i) => <button key={d} type="button" style={i ? undefined : { gridColumnStart: ((first.getDay() + 6) % 7) + 1 }} disabled={d > today} data-mood={moods[d]?.n} aria-pressed={at === d} aria-label={`${name(d)}: ${moods[d] ? MOODS[moods[d]!.n - 1] : 'nothing yet'}`} title={moods[d]?.note} onClick={() => setDay(d === today ? null : d)}>{+d.slice(8)}</button>)}</div></>}
    </div>
  )
}

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const mins = (v: string) => { const [h, m] = v.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h! * 60 + m! : null }
export function Nights() {
  const o = useMine(sleepOptions)
  const { sleeps, bed } = useLife()
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(60e3)
  const [form, setForm] = useState<string | null>(null)
  const [plan, setPlan] = useState(false)
  const today = dayKey(now)
  const at = (m: number) => timeOf(new Date(2026, 0, 1, Math.floor(m / 60), m % 60).getTime(), h24)
  const goal = o.goal * 60
  const clock = new Date(now).getHours() * 60 + new Date(now).getMinutes()
  const until = (bed.from - clock + 1440) % 1440
  const asleep = nightLong({ from: bed.from, to: clock }) < nightLong(bed)
  const days = Array.from({ length: 7 }, (_, i) => dayKey(plusDays(now, i - 6)))
  const had = days.flatMap((d) => (sleeps[d] ? nightLong(sleeps[d]!) : []))
  const mean = had.length ? had.reduce((a, b) => a + b, 0) / had.length : 0
  // The chart runs from six in the evening to noon.
  const y = (m: number) => Math.min(100, (((m - 1080 + 1440) % 1440) / 1080) * 100)
  const arc = (m: number) => { const a = (m / 1440) * 2 * Math.PI - Math.PI / 2; return [60 + 48 * Math.cos(a), 60 + 48 * Math.sin(a)].map((n) => n.toFixed(2)).join(' ') }
  const last = sleeps[today]
  return (
    <div className="life slp">
      <div className="slp-top">
        <button type="button" className="slp-dial" onClick={() => setPlan(true)} aria-label={`Bed at ${at(bed.from)}, up at ${at(bed.to)}. Change it`}>
          <svg viewBox="0 0 120 120" aria-hidden><circle className="track" cx="60" cy="60" r="48" />{Array.from({ length: 24 }, (_, i) => <path key={i} className="tickmark" d="M60 22 V25" transform={`rotate(${i * 15} 60 60)`} />)}<path className="night" d={`M${arc(bed.from)} A48 48 0 ${nightLong(bed) > 720 ? 1 : 0} 1 ${arc(bed.to)}`} /><path className="hand" d="M60 26 V34" transform={`rotate(${(clock / 1440) * 360} 60 60)`} /></svg>
          <span><b>{hoursText(nightLong(bed))}</b><small>planned</small></span>
        </button>
        <div><h3>{asleep ? 'Time to rest' : until <= 180 ? `Bed in ${hoursText(until)}` : `Bed at ${at(bed.from)}`}</h3><p className="quiet">Up at {at(bed.to)}{mean ? `. You sleep ${hoursText(Math.round(mean))} on average.` : '.'}</p><Button small tone={last ? 'plain' : 'main'} onClick={() => setForm(today)}>{last ? `Last night: ${hoursText(nightLong(last))}` : 'Add last night'}</Button></div>
      </div>
      {!Object.keys(sleeps).length ? <Empty title="How well do you sleep?">Add when you fell asleep and when you woke up, and your week shows up here. Press the clock to set when you want to be in bed.</Empty> : <div className="slp-week" role="group" aria-label="The last seven nights">
        {days.map((d) => { const s = sleeps[d]; const top = s ? y(s.from) : 0; const word = new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'short' }); return <button key={d} type="button" aria-label={`Night to ${word}: ${s ? `${hoursText(nightLong(s))}, ${at(s.from)} to ${at(s.to)}` : 'nothing yet. Add it'}`} onClick={() => setForm(d)}><span>{s ? <i className={cx(nightLong(s) < goal - 60 && 'short')} style={{ top: `${top}%`, height: `${Math.max(4, Math.min(100 - top, (nightLong(s) / 1080) * 100))}%` }}><em>{Math.floor(nightLong(s) / 60)}{nightLong(s) % 60 >= 30 ? '½' : ''}</em></i> : <Plus size={12} aria-hidden />}</span><small>{word}</small></button> })}
      </div>}
      {form && <NightForm day={form} first={sleeps[form] ?? { ...bed }} old={!!sleeps[form]} close={() => setForm(null)} />}
      {plan && <PlanForm first={bed} close={() => setPlan(false)} />}
    </div>
  )
}
const TimeIn = ({ value, set, first }: { value: number; set: (m: number) => void; first?: boolean }) => <input type="time" data-first={first || undefined} value={hm(value)} onChange={(e) => { const m = mins(e.target.value); if (m !== null) set(m) }} />
function NightForm({ day, first, old, close }: { day: string; first: Sleep; old: boolean; close: () => void }) {
  const [s, set] = useState(first)
  return <Edit title={`Night to ${new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })}`} onClose={close} can={nightLong(s) > 0} onSave={() => write('sleeps', day, s)} onDelete={old ? () => write('sleeps', day, undefined) : undefined}><F name="Fell asleep"><TimeIn first value={s.from} set={(from) => set({ ...s, from })} /></F><F name="Woke up"><TimeIn value={s.to} set={(to) => set({ ...s, to })} /></F><p className="quiet all">That is {hoursText(nightLong(s))}.</p></Edit>
}
function PlanForm({ first, close }: { first: { from: number; to: number }; close: () => void }) {
  const [s, set] = useState(first)
  return <Edit title="Your sleep schedule" onClose={close} can={nightLong(s) > 0} onSave={() => useLife.setState({ bed: s })}><F name="In bed at"><TimeIn first value={s.from} set={(from) => set({ ...s, from })} /></F><F name="Up at"><TimeIn value={s.to} set={(to) => set({ ...s, to })} /></F><p className="quiet all">That leaves {hoursText(nightLong(s))}.</p></Edit>
}

export function Meals() {
  const o = useMine(mealOptions)
  const meals = useLife((s) => s.meals)
  const cups = useThings((s) => s.cups)
  const now = useNow(60e3)
  const today = dayKey(now)
  const [day, setDay] = useState<string | null>(null)
  const at = day ?? today
  const had = cups[today]?.water ?? 0
  const [open, setOpen] = useState(false)
  const part = Math.min(1, had / o.glasses)
  const add = (when: MealTime, title: string) => put('meals', fresh({ title: title.slice(0, 200), day: at, at: when }), true)
  const known = [...new Set(meals.map((m) => m.title))].slice(0, 40)
  const from = plusDays(now, -((new Date(now).getDay() + 6) % 7))
  return (
    <div className="life eat">
      <div className="water">
        <button type="button" className="water-glass" onClick={() => pour('water', 1)} aria-label={`Drink a glass. ${had} of ${o.glasses} today`} style={{ '--part': part } as React.CSSProperties}><svg viewBox="0 0 60 76" aria-hidden><defs><clipPath id="wg"><path d="M7 4 H53 L47 72 H13 Z" /></clipPath></defs><g clipPath="url(#wg)"><g className="water-in"><path d="M-60 0 q15 -5 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V90 H-60 Z" /><path className="b" d="M-60 3 q15 5 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V90 H-60 Z" /></g></g><path className="rim" d="M7 4 H53 L47 72 H13 Z" /></svg></button>
        <div className="grow"><b className="l-big"><Digits>{String(had)}</Digits> <small>of {o.glasses} glasses</small></b><p className="quiet">{had >= o.glasses ? 'That is plenty for today.' : had ? 'Tap the glass for one more.' : 'Tap the glass when you drink one.'}</p></div>
        <IconButton label="One glass less" disabled={!had} onClick={() => pour('water', -1)}><Minus size={15} /></IconButton><IconButton label="One glass more" onClick={() => pour('water', 1)}><Plus size={15} /></IconButton>
      </div>
      {!meals.length && !open ? <Empty title="What are you eating?" action={<Button small onClick={() => setOpen(true)}><Plus size={14} /> Plan a meal</Button>}>Plan breakfast, lunch, dinner and a snack for each day of the week. The glass above counts the water you drink.</Empty> : <>
      <Radios className="eat-days" label="Day" manual>{Array.from({ length: 7 }, (_, i) => { const d = dayKey(plusDays(from, i)); return <button key={d} type="button" role="radio" aria-checked={d === at} className={cx(d === today && 'today', meals.some((m) => m.day === d) && 'has')} aria-label={new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })} onClick={() => setDay(d)}>{new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</button> })}</Radios>
      <datalist id="meal-names">{known.map((k) => <option key={k} value={k} />)}</datalist>
      <dl className="eat-list">{(Object.keys(MEALS) as MealTime[]).map((k) => <div key={k}><dt>{MEALS[k]}</dt><dd>{meals.filter((m) => m.day === at && m.at === k).map((m) => <span key={m.id} className="chip">{m.title}<button type="button" aria-label={`Take ${m.title} away`} onClick={() => take('meals', m.id)}><X size={11} /></button></span>)}
        <form onSubmit={(e) => { e.preventDefault(); const i = e.currentTarget.elements[0] as HTMLInputElement; if (i.value.trim()) { add(k, i.value.trim()); i.value = '' } }}><input list="meal-names" aria-label={`Add to ${MEALS[k].toLowerCase()}`} placeholder="Add" maxLength={200} autoFocus={open && !meals.length && k === 'breakfast'} /></form></dd></div>)}</dl></>}
    </div>
  )
}
