import { MapPin, Plus } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { clockOn, dayName, lanes, meets, nowAndNext, onDay, toClock, toMinutes, WEEK, type Course, type Sitting } from '../../../core/classes'
import { plusDays, weekStartOf } from '../../../core/numbers'
import { clockText, daysTo } from '../../../core/when'
import { useSettings } from '../../../store/settings'
import { change, takeOut, uid, useThings } from '../../../store/things'
import { Button, cx, Empty, IconButton, timeOf, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../classes'
import { Bar, DayInput, Days, Edit, F, Tints, useBox } from './bits'

const blank = (n: number): Course => ({ id: uid(), title: '', days: [], from: 600, to: 660, tint: n % 6 })
/** "42 min", "2 h 15 min". Rounded up, so it never says zero while there is still time. */
const until = (ms: number) => { const m = Math.max(1, Math.ceil(ms / 60e3)); const h = Math.floor(m / 60); return h ? { a: h, b: m % 60 } : { b: m } }
const inWords = (at: number, now: number, h24: boolean) => { const u = until(at - now); const n = daysTo(at, now); return n > 1 || (n === 1 && (u.a ?? 0) > 5) ? `${n === 1 ? 'tomorrow' : new Date(at).toLocaleDateString(undefined, { weekday: 'long' })} at ${clockText(at, h24)}` : `in ${u.a ? `${u.a} h ${u.b ? `${u.b} min` : ''}` : `${u.b} min`}` }

export default function Classes() {
  const o = useMine(options)
  const classes = useThings((s) => s.classes)
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const [form, setForm] = useState<Course | null>(null)
  const add = () => setForm(blank(classes.length))
  if (!classes.length) return <><Empty title="No classes yet" action={<Button small onClick={add}><Plus size={14} /> Add a class</Button>}>Add each class with its days, times and room. Then this shows where to be next.</Empty>{form && <Form first={form} close={() => setForm(null)} />}</>
  const { on, next } = nowAndNext(classes, now)
  const week = o.view === 'week' || (o.view === 'auto' && box.w >= 400 && box.h >= 290)
  return (
    <div className="classes" ref={ref}>
      <div className="next-class">
        <div>{on[0] ? <OnNow s={on[0]} next={on[1] ?? next} now={now} h24={h24} /> : next ? <Next s={next} now={now} h24={h24} /> : <p className="quiet">No more classes. The last day of each one has passed.</p>}</div>
        <IconButton label="Add a class" onClick={add}><Plus size={16} /></IconButton>
      </div>
      {week ? <Week all={classes} weekend={o.weekend} now={now} open={setForm} h24={h24} /> : <Today all={classes} now={now} open={setForm} h24={h24} />}
      {form && <Form key={form.id} first={form} close={() => setForm(null)} old={classes.some((c) => c.id === form.id)} />}
    </div>
  )
}

function Next({ s, now, h24 }: { s: Sitting; now: number; h24: boolean }) {
  const u = until(s.start - now)
  const far = daysTo(s.start, now) > 0 && s.start - now > 6 * 3600e3
  return (
    <>
      <span className="dl-count" role="timer" aria-label={`${s.course.title} ${inWords(s.start, now, h24)}`}>{far ? <b className="day">{daysTo(s.start, now) === 1 ? 'Tomorrow' : dayName(new Date(s.start).getDay(), 'long')}</b> : <>{u.a && <><b>{u.a}</b><small>h</small></>}{(!u.a || u.b > 0) && <><b>{u.b}</b><small>min</small></>}</>}</span>
      <b className="what">{s.course.title}</b>
      <small className="where">{timeOf(s.start, h24)}{s.course.room && <span><MapPin size={12} aria-hidden /> <b>{s.course.room}</b></span>}</small>
    </>
  )
}
const OnNow = ({ s, next, now, h24 }: { s: Sitting; next: Sitting | null; now: number; h24: boolean }) => (
  <>
    <b className="what big-what"><i className="lamp" aria-hidden />{s.course.title}</b>
    <small className="where">Now, until {timeOf(s.end, h24)}{s.course.room && <span><MapPin size={12} aria-hidden /> <b>{s.course.room}</b></span>}</small>
    <Bar part={(now - s.start) / (s.end - s.start)} label={`${s.course.title}, how far along`} />
    {next && <small className="where then">{next.start <= now ? 'Also now' : 'Then'}: {next.course.title}{next.start > now && ` ${inWords(next.start, now, h24)}`}{next.course.room && `, ${next.course.room}`}</small>}
  </>
)

/** The day that matters: today while there is something left, otherwise the next one with a class. */
function Today({ all, now, open, h24 }: { all: Course[]; now: number; open: (c: Course) => void; h24: boolean }) {
  const { on, next } = nowAndNext(all, now)
  const day = on.length || !next ? now : next.start
  const list = onDay(all, day)
  const n = daysTo(day, now)
  if (!list.length) return <ul className="lines">{all.map((c) => <li key={c.id}><button type="button" onClick={() => open(c)}><span><b>{c.title}</b><small>{c.room}</small></span></button></li>)}</ul>
  return (
    <div className="class-day">
      <h3 className="head">{n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(day).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
      <ul className="lines">{list.map((s) => (
        <li key={s.course.id} className={cx(s.end <= now && 'past', s.start <= now && s.end > now && 'live')}><button type="button" onClick={() => open(s.course)}><i className="pip" data-tint={s.course.tint} aria-hidden /><time>{timeOf(s.start, h24)}</time><span><b>{s.course.title}</b>{s.course.room && <small>{s.course.room}</small>}</span></button></li>
      ))}</ul>
    </div>
  )
}

function Week({ all, weekend, now, open, h24 }: { all: Course[]; weekend: boolean; now: number; open: (c: Course) => void; h24: boolean }) {
  const monday = weekStartOf(now)
  const days = WEEK.filter((d) => (d > 0 && d < 6) || weekend || all.some((c) => c.days.includes(d)))
  const lo = Math.floor(Math.min(...all.map((c) => c.from)) / 60) * 60
  const hi = Math.max(lo + 240, Math.ceil(Math.max(...all.map((c) => c.to)) / 60) * 60)
  const y = (min: number) => `${((min - lo) / (hi - lo)) * 100}%`
  const every = hi - lo > 600 ? 120 : 60
  const marks = Array.from({ length: Math.floor((hi - lo) / every) + 1 }, (_, i) => lo + i * every)
  const d = new Date(now)
  const min = d.getHours() * 60 + d.getMinutes()
  return (
    <div className="tt" style={{ '--n': days.length } as CSSProperties}>
      <div className="tt-head" aria-hidden>{days.map((x) => { const t = plusDays(monday, (x + 6) % 7); return <span key={x} className={cx(x === d.getDay() && 'today')}>{dayName(x)} <b>{new Date(t).getDate()}</b></span> })}</div>
      <div className="tt-in">
        {marks.map((m) => <i key={m} className="tt-line" style={{ top: y(m) }}><small>{clockText(clockOn(now, m), h24).replace(/\s/g, '')}</small></i>)}
        {days.map((x, i) => (
          <ul key={x} className="tt-day" style={{ gridColumn: i + 2 }} aria-label={dayName(x, 'long')}>
            {x === d.getDay() && min > lo && min < hi && <li className="tt-now" style={{ top: y(min) }} aria-hidden />}
            {lanes(all.filter((c) => c.days.includes(x))).map((c) => (
              <li key={c.id} style={{ top: y(c.from), height: `calc(${((c.to - c.from) / (hi - lo)) * 100}% - 2px)`, left: `${(c.lane / c.of) * 100}%`, width: `calc(${100 / c.of}% - 2px)` }}>
                <button type="button" data-tint={c.tint} className={cx(!meets(c, plusDays(monday, (x + 6) % 7)) && 'off')} title={`${c.title}, ${toClock(c.from)} to ${toClock(c.to)}${c.room ? `, ${c.room}` : ''}`} onClick={() => { const { lane: _, of: __, ...course } = c; open(course) }}>
                  <b>{c.title}</b>{c.room && <small>{c.room}</small>}<span className="sr">{timeOf(clockOn(now, c.from), h24)} to {timeOf(clockOn(now, c.to), h24)}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}

function Form({ first, close, old }: { first: Course; close: () => void; old?: boolean }) {
  const [c, set] = useState(first)
  const patch = (p: Partial<Course>) => set((x) => ({ ...x, ...p }))
  const bad = c.to <= c.from ? 'It ends before it begins.' : c.start && c.end && c.end < c.start ? 'The last day comes before the first.' : null
  return (
    <Edit title={old ? 'Change this class' : 'Add a class'} onClose={close} can={!!c.title.trim() && c.days.length > 0 && !bad} onSave={() => change('classes', first, { ...c, title: c.title.trim(), room: c.room?.trim() || undefined }, !!old, first.title)} onDelete={old ? () => takeOut('classes', c.id, c.title) : undefined}>
      <F name="Class" wide><input data-first value={c.title} maxLength={120} placeholder="Linear algebra" onChange={(e) => patch({ title: e.target.value })} /></F>
      <F name="Room" wide><input value={c.room ?? ''} maxLength={120} placeholder="Hall 4" onChange={(e) => patch({ room: e.target.value })} /></F>
      <div className="f all"><span>Days</span><Days label="Days" value={c.days} set={(days) => patch({ days })} /></div>
      <F name="From"><input type="time" required value={toClock(c.from)} onChange={(e) => { const from = toMinutes(e.target.value); if (from !== null) set((x) => ({ ...x, from, to: x.to > x.from ? Math.min(1439, from + x.to - x.from) : x.to })) }} /></F>
      <F name="To"><input type="time" required value={toClock(Math.min(1439, c.to))} onChange={(e) => { const to = toMinutes(e.target.value); if (to !== null) patch({ to }) }} /></F>
      <F name="First day, if you like"><DayInput value={c.start} set={(start) => patch({ start })} /></F>
      <F name="Last day, if you like"><DayInput value={c.end} set={(end) => patch({ end })} /></F>
      <div className="f all"><span>Color</span><Tints value={c.tint} set={(tint) => patch({ tint })} /></div>
      {bad && <p className="error all">{bad}</p>}
    </Edit>
  )
}
