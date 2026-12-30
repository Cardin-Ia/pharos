import { Check, ChevronLeft, ChevronRight, GripVertical, Pencil, Plus, SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseWhen } from '../../../core/capture'
import { columnOf, COLUMNS, onDay, quadOf, workload, type Column } from '../../../core/life'
import { dayKey, hoursText, plusDays } from '../../../core/numbers'
import type { Task } from '../../../core/types'
import { dueText } from '../../../core/when'
import { useData } from '../../../store/data'
import { alter, fresh, put, shift, useLife, write } from '../../../store/life'
import { useSettings } from '../../../store/settings'
import { cheer, toast } from '../../../store/ui'
import { chartKeys, cx, Dialog, Button, Empty, IconButton, Switch, timeOf, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options as loadOptions } from '../workload'
import { options as weekOptions } from '../weekplan'
import { AddLine, DayInput, Edit, F, Tints, useBox, useCarry } from './bits'
import { arrows, useEvents } from './life-bits'
import { HeldRow } from '../../../ui/HeldRow'
import { taskMenu, type Moves } from '../../rowmenu'

const data = useData.getState
const tick = (id: string) => { if (data().toggleTask(id)) cheer() }
const SIZES = [15, 30, 45, 60, 90, 120, 180, 240, 360]

/** One task, wherever it lies. The tick finishes it, the words open it, the handle carries it. */
function Card({ t, now, h24, held, grab, keys, say, moves }: { /** Where else it can go from here. */ moves?: Moves; t: Task; now: number; h24: boolean; held: boolean; grab: (mouse?: boolean) => (e: React.PointerEvent<HTMLElement>) => void; keys: (e: React.KeyboardEvent<HTMLElement>) => void; say: string }) {
  const [open, setOpen] = useState(false)
  const size = useLife((s) => s.sizes[t.id])
  return (
    <HeldRow name={t.title} menu={() => taskMenu(t.id, { change: () => setOpen(true), moves })} className={cx('l-card', t.done && 'done', held && 'held')} onPointerDown={grab(true)}>
      <button type="button" className="l-tick" role="checkbox" aria-checked={t.done} aria-label={`${t.title} is done`} onPointerDown={(e) => e.stopPropagation()} onClick={() => tick(t.id)}>{t.done && <Check size={11} strokeWidth={3.5} />}</button>
      <button type="button" className="l-open" onClick={() => setOpen(true)}><b>{t.title}</b>{(t.due || size) && !t.done && <small className={cx(!!t.due && t.due < now && (!t.dueDay || dayKey(t.due) < dayKey(now)) && 'late')}>{[t.due && dueText(t.due, now, { h24, allDay: t.dueDay }), size && hoursText(size)].filter(Boolean).join(' · ')}</small>}</button>
      <button type="button" className="icon-btn grip" data-grip={t.id} aria-label={`Move ${t.title}, now ${say}. Drag it, or use the arrow keys.`} title="Drag to move" onPointerDown={(e) => { e.stopPropagation(); grab()(e) }} onKeyDown={keys}><GripVertical size={13} aria-hidden /></button>
      {open && <TaskForm t={t} size={size} close={() => setOpen(false)} />}
    </HeldRow>
  )
}
export function TaskForm({ t, size, close }: { t: Task; size?: number; close: () => void }) {
  const [title, setTitle] = useState(t.title)
  const [day, setDay] = useState(t.due ? dayKey(t.due) : undefined)
  const [min, setMin] = useState(size ?? 0)
  const save = () => {
    data().editTask(t.id, { title: title.trim(), ...(day !== (t.due ? dayKey(t.due) : undefined) && (day ? onDay(t, day) : { due: undefined, dueDay: undefined })) })
    write('sizes', t.id, min || undefined)
  }
  return (
    <Edit title="Task" onClose={close} can={!!title.trim()} onSave={save} onDelete={() => { const { tasks, reminders } = data(); data().removeTask(t.id); toast(`${t.title} is gone.`, 'info', { label: 'Undo', run: () => useData.setState((s) => (s.tasks.some((x) => x.id === t.id) ? {} : { tasks: [...s.tasks, tasks.find((x) => x.id === t.id)!], reminders: [...s.reminders, ...reminders.filter((r) => r.before?.id === t.id)], doneLog: s.doneLog.filter((d) => d.id !== t.id) })) }) }}>
      <F name="Task" wide><input data-first value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} /></F>
      <F name="Day"><DayInput value={day} set={setDay} /></F>
      <F name="How long it takes"><select value={min} onChange={(e) => setMin(+e.target.value)}><option value={0}>Not sure</option>{[...new Set([...SIZES, ...(min ? [min] : [])])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{hoursText(m)}</option>)}</select></F>
    </Edit>
  )
}
const byDue = (a: Task, b: Task) => Number(a.done) - Number(b.done) || (a.due ?? Infinity) - (b.due ?? Infinity) || b.createdAt - a.createdAt
/** Reads "friday" and the like out of what was typed. */
function addTask(text: string) { const w = parseWhen(text); return data().addTask(w?.rest || text, w?.rest ? w.at : undefined, !!w && !w.timed) }

export function Kanban() {
  const tasks = useData((s) => s.tasks)
  const { cards } = useLife()
  const saved = useLife((s) => s.columns)
  const columns = saved.length ? saved : COLUMNS
  const now = useNow(60e3)
  const h24 = useSettings((s) => s.clock24)
  const [form, setForm] = useState<{ c: Column; old: boolean } | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [told, setTold] = useState('')
  // Somebody who made columns of their own knows what a board is.
  const own = columns.length !== COLUMNS.length || columns.some((c, i) => c.id !== COLUMNS[i]!.id || c.title !== COLUMNS[i]!.title)
  const place = (id: string, to: string) => {
    const [t, c] = [tasks.find((x) => x.id === id), columns.find((x) => x.id === to)]
    if (!t || !c || columnOf(t, cards, columns) === to) return
    write('cards', id, to)
    if (t.done !== !!c.done) { if (c.done) tick(id); else data().toggleTask(id) }
    setTold(`${t.title}: ${c.title}`)
  }
  const carry = useCarry('data-col', place)
  const add = (to: string) => (text: string) => { const id = addTask(text); const c = columns.find((x) => x.id === to)!; write('cards', id, to); if (c.done) data().toggleTask(id) }
  if (!tasks.length && !own && !adding && !form) return (
    <div className="life"><Empty title="Where does everything stand?" action={<span className="btn-line"><Button small onClick={() => setAdding(columns[0]!.id)}><Plus size={14} /> Add a task</Button><Button small onClick={() => setForm({ c: fresh({ title: '', tint: columns.length % 6 }), old: false })}>Add a column</Button></span>}>Your tasks as cards, in columns for to do, doing and done. Drag a card along as you get on with it. These are the same tasks as in the Tasks widget.</Empty></div>
  )
  return (
    <div className="life kan">
      <span className="sr" aria-live="polite">{told}</span>
      <div className="kan-board">
        {columns.map((c) => {
          const list = tasks.filter((t) => columnOf(t, cards, columns) === c.id).sort(byDue)
          return (
            <section key={c.id} data-col={c.id} data-tint={c.tint} className={cx('kan-col', carry.held && 'open', carry.held?.over === c.id && 'over')} aria-label={`${c.title}, ${list.length}`}>
              <header><i aria-hidden /><h3>{c.title}</h3><b>{list.length}</b><IconButton label={`Change ${c.title}`} onClick={() => setForm({ c, old: true })}><SlidersHorizontal size={13} /></IconButton><IconButton label={`Add to ${c.title}`} onClick={() => setAdding(adding === c.id ? null : c.id)}><Plus size={14} /></IconButton></header>
              {adding === c.id && <AddLine focus hint="New task, maybe friday" label={`Add to ${c.title}`} add={add(c.id)} />}
              <ul>{list.slice(0, 80).map((t) => <Card key={t.id} t={t} now={now} h24={h24} held={carry.held?.id === t.id} grab={(mouse) => carry.start(t.id, t.title, mouse)} moves={columns.filter((x) => x.id !== c.id).map((x) => [x.title, () => place(t.id, x.id)])} say={c.title} keys={arrows(columns.map((x) => x.id), c.id, (to) => place(t.id, to), `[data-grip="${t.id}"]`)} />)}
                {!list.length && <li className="quiet none">Drop a task here.</li>}</ul>
            </section>
          )
        })}
        <button type="button" className="kan-new" onClick={() => setForm({ c: fresh({ title: '', tint: columns.length % 6 }), old: false })}><Plus size={15} aria-hidden /><span>Column</span></button>
      </div>
      {form && <ColumnForm {...form} columns={columns} close={() => setForm(null)} />}
    </div>
  )
}
function ColumnForm({ c, old, columns, close }: { c: Column; old: boolean; columns: Column[]; close: () => void }) {
  const [x, set] = useState(c)
  const i = columns.findIndex((o) => o.id === c.id)
  // Tasks of a column that goes away fall back to the first one.
  const gone = columns.length > 1 ? () => useLife.setState((s) => ({ columns: (s.columns.length ? s.columns : COLUMNS).filter((o) => o.id !== c.id) })) : undefined
  return (
    <Edit title={old ? 'Column' : 'New column'} onClose={close} can={!!x.title.trim()} onSave={() => { if (old) alter('columns', c.id, { ...x, title: x.title.trim() }); else put('columns', { ...x, title: x.title.trim() }, true) }} onDelete={old ? gone : undefined}>
      <F name="Name" wide><input data-first value={x.title} maxLength={40} placeholder="Waiting" onChange={(e) => set({ ...x, title: e.target.value })} /></F>
      <div className="f all"><span>Color</span><Tints value={x.tint} set={(tint) => set({ ...x, tint })} /></div>
      <div className="f all l-row"><span>What lands here is done</span><Switch label="What lands here is done" on={!!x.done} set={(done) => set({ ...x, done })} /></div>
      {old && <div className="btn-line all"><Button small disabled={i < 1} onClick={() => shift('columns', c.id, columns[i - 1]!.id)}><ChevronLeft size={14} /> Move left</Button><Button small disabled={i >= columns.length - 1} onClick={() => shift('columns', c.id, columns[i + 1]!.id)}>Move right <ChevronRight size={14} /></Button></div>}
    </Edit>
  )
}

const QUADS = [{ id: 1, name: 'Do now', hint: 'Urgent and important' }, { id: 2, name: 'Plan it', hint: 'Important, not urgent' }, { id: 3, name: 'Keep it short', hint: 'Urgent, less important' }, { id: 4, name: 'Later', hint: 'Neither' }]
export function Matrix() {
  const tasks = useData((s) => s.tasks)
  const quads = useLife((s) => s.quads)
  const now = useNow(60e3)
  const h24 = useSettings((s) => s.clock24)
  const [told, setTold] = useState('')
  const [to, setTo] = useState(1)
  const go = (id: string, q: string) => { write('quads', id, +q); setTold(`${tasks.find((t) => t.id === id)?.title}: ${QUADS[+q - 1]!.name}`) }
  const carry = useCarry('data-quad', go)
  const open = tasks.filter((t) => !t.done)
  return (
    <div className="life mat">
      <span className="sr" aria-live="polite">{told}</span>
      {!tasks.length ? <Empty title="What comes first?">Sorts your tasks into four boxes by how urgent and how important they are, so you see what to do now and what can wait. Type a task below and pick its box.</Empty> : <div className="mat-grid">
        {QUADS.map((q) => { const list = open.filter((t) => quadOf(t, quads, now) === q.id).sort(byDue); return (
          <section key={q.id} data-quad={q.id} className={cx(carry.held && 'open', carry.held?.over === String(q.id) && 'over')} aria-label={`${q.name}, ${list.length}`}>
            <header><h3>{q.name}</h3><b>{list.length}</b><small>{q.hint}</small></header>
            <ul>{list.map((t) => <Card key={t.id} t={t} now={now} h24={h24} held={carry.held?.id === t.id} grab={(m) => carry.start(t.id, t.title, m)} moves={QUADS.filter((x) => x.id !== q.id).map((x) => [x.name, () => go(t.id, String(x.id))])} say={q.name} keys={arrows(['1', '2', '3', '4'], String(q.id), (x) => go(t.id, x), `[data-grip="${t.id}"]`)} />)}</ul>
          </section>) })}
      </div>}
      <div className="mat-add"><AddLine hint="New task" label={`Add to ${QUADS[to - 1]!.name}`} add={(text) => write('quads', addTask(text), to)} /><select aria-label="Where a new task goes" value={to} onChange={(e) => setTo(+e.target.value)}>{QUADS.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></div>
    </div>
  )
}

export function WeekPlan() {
  const o = useMine(weekOptions)
  const tasks = useData((s) => s.tasks)
  const sizes = useLife((s) => s.sizes)
  const now = useNow(60e3)
  const h24 = useSettings((s) => s.clock24)
  const [off, setOff] = useState(0)
  const [told, setTold] = useState('')
  const [ref, box] = useBox<HTMLDivElement>()
  const scroll = useRef<HTMLDivElement>(null)
  const back = o.start === 'today' ? 0 : (new Date(now).getDay() + 6) % 7
  const from = plusDays(now, off * 7 - back)
  const days = Array.from({ length: 7 }, (_, i) => plusDays(from, i))
  const events = useEvents(days[6]!)
  const today = dayKey(now)
  const go = (id: string, day: string) => {
    const t = tasks.find((x) => x.id === id)
    if (!t || (t.due ? dayKey(t.due) : '') === day) return
    data().editTask(id, day ? onDay(t, day) : { due: undefined, dueDay: undefined })
    setTold(`${t.title}: ${day ? new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long' }) : 'No day'}`)
  }
  const carry = useCarry('data-day', go)
  const places = ['', ...days.map((d) => dayKey(d))]
  const card = (t: Task, at: string) => <Card key={t.id} t={t} now={now} h24={h24} held={carry.held?.id === t.id} grab={(m) => carry.start(t.id, t.title, m)} say={at ? new Date(`${at}T12:00`).toLocaleDateString(undefined, { weekday: 'long' }) : 'without a day'} keys={arrows(places, at, (x) => go(t.id, x), `[data-grip="${t.id}"]`)} />
  const loose = tasks.filter((t) => !t.done && (!t.due || (off === 0 && dayKey(t.due) < places[1]!))).sort(byDue)
  const thin = box.w > 0 && box.w < 640
  useEffect(() => { if (box.w) scroll.current?.querySelector<HTMLElement>('.now')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [thin, box.w])
  if (!tasks.length && !(o.events && events.length)) return (
    <div className="life"><Empty title="What does your week look like?">Spreads your tasks over the days, next to what is in your calendar. Type the first task below. With a day in it, like essay friday, it goes there. Without one, drag it to a day later.</Empty><AddLine hint="New task, maybe friday" label="Add a task" add={(t) => { addTask(t) }} /></div>
  )
  return (
    <div className={cx('life wk', thin && 'thin')} ref={ref}>
      <span className="sr" aria-live="polite">{told}</span>
      <header className="l-head"><h3>{new Date(from).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })} to {new Date(days[6]!).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</h3>
        {off !== 0 && <button type="button" className="link" onClick={() => setOff(0)}>This week</button>}<IconButton label="Week before" onClick={() => setOff(off - 1)}><ChevronLeft size={16} /></IconButton><IconButton label="Week after" onClick={() => setOff(off + 1)}><ChevronRight size={16} /></IconButton></header>
      <div className="wk-days" ref={scroll}>
        {days.map((d) => { const key = dayKey(d); const list = tasks.filter((t) => t.due && dayKey(t.due) === key).sort(byDue); const plan = o.events ? events.filter((e) => e.start < plusDays(d, 1) && e.end > d) : []; const min = list.reduce((a, t) => a + (t.done ? 0 : sizes[t.id] ?? 0), 0); return (
          <section key={key} data-day={key} className={cx(key === today && 'now', key < today && 'past', carry.held && 'open', carry.held?.over === key && 'over')} aria-label={new Date(d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}>
            <header><small>{new Date(d).toLocaleDateString(undefined, { weekday: 'short' })}</small><b>{new Date(d).getDate()}</b>{min > 0 && <em>{hoursText(min)}</em>}</header>
            <ul>{plan.map((e) => <li key={e.uid + e.start} className="wk-ev" title={e.title}><small>{e.allDay ? 'All day' : timeOf(e.start, h24)}</small><span>{e.title}</span></li>)}{list.map((t) => card(t, key))}</ul>
          </section>) })}
      </div>
      <section className={cx('wk-tray', carry.held && 'open', carry.held?.over === '' && 'over')} data-day="" aria-label={`Without a day, ${loose.length}`}>
        <header><h3>{loose.some((t) => t.due) ? 'No day yet, or from before' : 'No day yet'}</h3><b>{loose.length}</b></header>
        <ul>{loose.map((t) => card(t, t.due ? dayKey(t.due) : ''))}{!loose.length && <li className="quiet none">Every task has a day.</li>}</ul>
        <AddLine hint="New task" label="Add a task" add={(t) => { addTask(t) }} />
      </section>
    </div>
  )
}

export function Workload() {
  const o = useMine(loadOptions)
  const { tasks, deadlines } = useData()
  const sizes = useLife((s) => s.sizes)
  const now = useNow(60e3)
  const events = useEvents(plusDays(now, o.days))
  const [at, setAt] = useState<number | null>(null)
  const [edit, setEdit] = useState(false)
  const load = workload({ tasks, deadlines, events, sizes, now, days: o.days, each: o.each })
  const full = o.hours * 60
  const top = Math.max(full * 1.25, ...load.map((d) => d.minutes))
  const peak = load.reduce((a, d) => (d.minutes > a.minutes ? d : a), load[0]!)
  const d = at === null ? null : load[at]!
  const over = load.filter((x) => x.minutes > full)
  const free = load.find((x) => x.minutes < full * 0.4)
  const say = (x: typeof peak) => new Date(x.t).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
  const count = (n: number, w: string) => (n ? `${n} ${w}${n > 1 ? 's' : ''}` : '')
  const what = (x: typeof peak) => [count(x.tasks, 'task'), count(x.deadlines, 'deadline'), count(x.events, 'event')].filter(Boolean).join(', ') || 'Nothing planned'
  if (!tasks.some((t) => !t.done) && !deadlines.length && !events.length) return <Empty title="Clear water ahead">Add tasks with a day, deadlines or a calendar, and this shows which days fill up.</Empty>
  return (
    <div className="life load">
      <header className="l-head"><div><h3>{d ? say(d) : over.length ? `${count(over.length, 'day')} over full` : peak.minutes ? 'It fits' : 'Nothing ahead'}</h3><p className="quiet" aria-live="polite">{d ? `${hoursText(d.minutes)}. ${what(d)}` : peak.minutes ? `The fullest is ${say(peak)}, ${hoursText(peak.minutes)}.` : 'No work with a date yet.'}</p></div>
        <Button small onClick={() => setEdit(true)}><Pencil size={13} /> Estimates</Button></header>
      <div className="load-chart" role="group" aria-roledescription="chart" aria-label={`Work for ${o.days} days. Arrow keys read each day.`} style={{ '--p': full / top } as React.CSSProperties} onPointerLeave={() => setAt(null)} {...chartKeys(load.length, at, setAt)}>
        <i className="load-line" aria-hidden><small>{o.hours} h</small></i>
        {load.map((x, i) => { const w = new Date(x.t).getDay(); return <span key={x.day} className={cx(at === i && 'on', (w === 0 || w === 6) && 'weekend', x.minutes > full && 'over')} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}><span><i style={{ height: `${(x.minutes / top) * 100}%`, '--heat': `${Math.min(100, (x.minutes / full) * 100)}%` } as React.CSSProperties} />{x.deadlines > 0 && <b aria-hidden />}</span><small>{new Date(x.t).toLocaleDateString(undefined, { weekday: 'narrow' })}<em>{new Date(x.t).getDate()}</em></small></span> })}
      </div>
      {over.length > 0 && free && <p className="load-tip">There is room on {say(free)}.</p>}
      {edit && <Dialog open onClose={() => setEdit(false)} title="How long things take" className="editor" footer={<><span className="grow" /><Button tone="main" onClick={() => setEdit(false)}>Done</Button></>}>
        <ul className="l-list">{[...tasks.filter((t) => !t.done).sort(byDue).map((t) => ({ id: t.id, title: t.title, at: t.due, each: o.each })), ...deadlines.filter((x) => !x.doneAt && x.at > now).map((x) => ({ id: x.id, title: x.title, at: x.at as number | undefined, each: o.each * 4 }))].map((t) => (
          <li key={t.id}><span className="grow"><b>{t.title}</b><small>{t.at ? dueText(t.at, now) : 'No date, so not counted'}</small></span><select aria-label={`Time for ${t.title}`} value={sizes[t.id] ?? 0} onChange={(e) => write('sizes', t.id, +e.target.value || undefined)}><option value={0}>About {hoursText(t.each)}</option>{[...new Set([...SIZES, 480, 720, ...(sizes[t.id] ? [sizes[t.id]!] : [])])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{hoursText(m)}</option>)}</select></li>))}</ul>
      </Dialog>}
    </div>
  )
}
