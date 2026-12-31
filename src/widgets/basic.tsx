import { focusDays, streaks } from '../core/numbers'
import { Camera, Check, Copy, Palette, Pause, Play, Plus, RotateCcw, Square, Trash2, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { parseWhen } from '../core/capture'
import { describeWeather } from '../core/weather'
import { daysTo, dueText } from '../core/when'
import { shotTask } from '../engine/clipboard'
import { useFeed } from '../engine/feeds'
import { platform } from '../platform'
import { useData } from '../store/data'
import { usePicture } from '../ui/picture'
import { RemindMenu } from '../ui/remind'
import { useSettings } from '../store/settings'
import { cheer, toast } from '../store/ui'
import { Button, chartKeys, cx, Dialog, Digits, Empty, IconButton, localInput, timeOf, useNow } from '../ui/kit'
import { Icon } from '../ui/Icon'
import { useOptions } from './options'
import { FeedView } from './parts'
import { hasFiles, hasText, linesOf, useLanding } from './landing'
import { HeldRow } from '../ui/HeldRow'
import { copy } from './more/views/bits'
import { deadlineThing, taskThing } from './across'
import { changeLine, deadlineMenu, removeLine, takeAway, taskMenu } from './rowmenu'

const DAY = 86400e3

export function Clock() {
  const o = useOptions('clock')
  const { clock24, name, set } = useSettings()
  const now = useNow(1000)
  const d = new Date(now)
  const h = clock24 ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12)
  const m = String(d.getMinutes()).padStart(2, '0')
  const hour = d.getHours()
  const hello = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return (
    <button type="button" className="clock" data-size={o.size} onClick={() => set({ clock24: !clock24 })} aria-label={`${h}:${m}${clock24 ? '' : hour < 12 ? ' AM' : ' PM'}. Switch between 12 and 24 hour time`}>
      <span className="clock-time"><Roll v={h} /><i>:</i><Roll v={m} />{o.seconds && !clock24 && <><i>:</i><Roll v={String(d.getSeconds()).padStart(2, '0')} /></>}{(!clock24 || o.seconds) && <small>{clock24 ? String(d.getSeconds()).padStart(2, '0') : hour < 12 ? 'AM' : 'PM'}</small>}</span>
      {(o.hello || o.date) && <span className="clock-date">{o.hello && <>{hello}{name && `, ${name}`}{o.date && '. '}</>}{o.date && <em>{d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</em>}</span>}
    </button>
  )
}
const Roll = ({ v }: { v: string }) => (
  <span className="roll">
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.b key={v} initial={{ y: '60%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-60%', opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}>{v}</motion.b>
    </AnimatePresence>
  </span>
)

export function Weather() {
  const o = useOptions('weather')
  const feed = useFeed('weather')
  const { celsius, place, set, clock24 } = useSettings()
  const [pick, setPick] = useState<number | null>(null)
  const t = (c: number) => Math.round(celsius ? c : c * 1.8 + 32)
  return (
    <FeedView feed={feed} name="weather" tab="general" connect={{ title: 'What is it like out?', text: 'Pick your town to see the weather.', button: 'Choose a place' }}>
      {(w) => {
        const hours = w.hours.slice(0, o.hours)
        const h = pick === null ? null : hours[pick]
        const code = describeWeather(h?.code ?? w.now.code)
        const temps = hours.map((x) => x.temp)
        const lo = Math.min(...temps)
        const hi = Math.max(...temps, lo + 1)
        return (
          <div className="weather">
            <button type="button" className="weather-now" onClick={() => set({ celsius: !celsius })} title="Switch between Fahrenheit and Celsius">
              <Icon name={code.icon} size={34} stroke={1.6} />
              <span className="big">{t(h?.temp ?? w.now.temp)}°</span>
              <span className="weather-words"><b>{code.text}</b><small>{h ? timeOf(h.at, clock24) : `${place ? `${place.name}, ` : ''}${t(w.today.lo)}\u00a0to\u00a0${t(w.today.hi)}`}</small></span>
            </button>
            <div className="hours" onPointerLeave={() => setPick(null)} {...chartKeys(hours.length, pick, setPick)} role="group" aria-roledescription="chart" aria-label={`Next ${hours.length} hours, from ${t(lo)} to ${t(hi)} degrees. Arrow keys read each hour.`}>
              <span className="sr" aria-live="polite">{h && `${timeOf(h.at, clock24)}: ${t(h.temp)} degrees, ${code.text}, ${h.rain}% chance of rain`}</span>
              {hours.map((x, i) => (
                <span key={x.at} className={cx(pick === i && 'on')} onPointerEnter={() => setPick(i)} onPointerDown={() => setPick(i)}>
                  <i style={{ height: `${18 + ((x.temp - lo) / (hi - lo)) * 82}%` }} className={cx(x.rain >= 40 && 'wet')} />
                </span>
              ))}
            </div>
            {o.days > 0 && <div className="weather-days">
              {w.days.slice(1, 1 + o.days).map((x) => {
                const k = describeWeather(x.code)
                return <span key={x.day} title={`${k.text}, ${x.rain}% chance of rain`}><small>{new Date(`${x.day}T12:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small><Icon name={k.icon} size={16} /><b>{t(x.hi)}°</b><small>{t(x.lo)}°</small></span>
              })}
            </div>}
            <a className="credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
          </div>
        )
      }}
    </FeedView>
  )
}


const split = (ms: number) => ({ d: Math.floor(ms / DAY), h: Math.floor((ms % DAY) / 3600e3), m: Math.floor((ms % 3600e3) / 60e3), s: Math.floor((ms % 60e3) / 1000) })

export function Deadlines() {
  const o = useOptions('deadlines')
  const { deadlines, addDeadline, editDeadline, removeDeadline, toggleDeadline } = useData()
  const now = useNow(1000)
  const [form, setForm] = useState<{ id?: string; title: string; at: string } | null>(null)
  const list = deadlines.filter((d) => !d.doneAt && d.at > now - DAY)
  const [first, ...rest] = list
  const edit = (d: (typeof list)[number]) => setForm({ id: d.id, title: d.title, at: localInput(d.at) })
  const save = () => {
    if (!form?.title.trim() || !form.at) return
    const at = new Date(form.at).getTime()
    if (form.id) editDeadline(form.id, { title: form.title.trim(), at })
    else addDeadline({ title: form.title.trim(), at })
    setForm(null)
  }
  if (form) {
    return (
      <form className="stack-form" onSubmit={(e) => { e.preventDefault(); save() }}>
        <input autoFocus placeholder="What is due?" aria-label="What is due" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input type="datetime-local" aria-label="When it is due" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} />
        <div className="btn-line">
          <Button tone="main" small type="submit">{form.id ? 'Save' : 'Start the countdown'}</Button>
          <Button small onClick={() => setForm(null)}>Cancel</Button>
          {form.id && <><Button small onClick={() => { const id = form.id!; toggleDeadline(id); cheer(); setForm(null); toast(`"${form.title}" is handed in.`, 'good', { label: 'Undo', run: () => { toggleDeadline(id) } }) }}><Check size={14} /> Handed in</Button>
            <RemindMenu size={15} of={{ kind: 'deadline', id: form.id, title: form.title, at: deadlines.find((d) => d.id === form.id)?.at ?? 0 }} />
            <IconButton label="Delete deadline" onClick={() => { const old = deadlines.find((d) => d.id === form.id); setForm(null); if (old) takeAway('deadlines', old, removeDeadline) }}><Trash2 size={15} /></IconButton></>}
        </div>
      </form>
    )
  }
  const add = () => setForm({ title: '', at: localInput(new Date(new Date().setHours(23, 59, 0, 0)).getTime() + DAY) })
  if (!first) return <div className="empty"><b>No upcoming deadlines</b><p>Set a due date to see a countdown and get reminders.</p><Button small onClick={add}><Plus size={14} /> Add a deadline</Button></div>
  const left = split(Math.max(0, first.at - now))
  const over = first.at <= now
  return (
    <div className="deadlines">
      <HeldRow as="button" name={first.title} menu={() => deadlineMenu(first, () => edit(first))} give={() => deadlineThing(first)} type="button" className={cx('dl-hero', first.at - now < DAY && 'soon')} onClick={() => edit(first)}>
        <span className="dl-count" role="timer" aria-label={`${left.d} days ${left.h} hours ${left.m} minutes`}>
          {over ? <b>Due</b> : left.d > 0 ? <><b>{left.d}</b><small>d</small><b>{left.h}</b><small>h</small></> : <><b>{left.h}</b><small>h</small><b>{String(left.m).padStart(2, '0')}</b><small>m</small><b>{String(left.s).padStart(2, '0')}</b><small>s</small></>}
        </span>
        <span className="dl-title">{first.title}</span>
        {o.boat && <Voyage from={first.createdAt} to={first.at} now={now} />}
      </HeldRow>
      <ul className="dl-rest">
        {rest.slice(0, o.rest).map((d) => {
          const l = split(Math.max(0, d.at - now))
          return <HeldRow name={d.title} menu={() => deadlineMenu(d, () => edit(d))} give={() => deadlineThing(d)} key={d.id}><button type="button" onClick={() => edit(d)}><span>{d.title}</span><b>{l.d > 0 ? `${l.d}d` : `${l.h}h ${l.m}m`}</b></button></HeldRow>
        })}
        <li><button type="button" className="add" onClick={add}><Plus size={14} /> Add a deadline</button></li>
      </ul>
    </div>
  )
}
/** A little boat sails toward the light as the deadline gets closer. */
function Voyage({ from, to, now }: { from: number; to: number; now: number }) {
  const p = Math.min(1, Math.max(0, (now - from) / Math.max(1, to - from)))
  return (
    <span className="voyage" aria-hidden>
      <i style={{ width: `${p * 100}%` }} />
      <svg viewBox="0 0 24 24" style={{ left: `${p * 100}%` }}><path d="M12 3v12M12 4l6 9h-6M11 6l-4 7h4M4 16h16l-3 4H7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
    </span>
  )
}

/** A small copy that opens in full. A picture that is gone leaves nothing behind. */
function TaskPicture({ id, title }: { id: string; title: string }) {
  const url = usePicture(id)
  const [big, setBig] = useState(false)
  if (!url) return null
  return <><button type="button" className="task-shot" aria-label={`Show the picture of ${title}`} onClick={() => setBig(true)}><img src={url} alt="" /></button><Dialog open={big} onClose={() => setBig(false)} title={title} className="shot-big"><img src={url} alt={`The screen when ${title} was written down`} /></Dialog></>
}

export function Tasks() {
  const o = useOptions('tasks')
  const { tasks, addTask, toggleTask, removeTask, clearDone, editTask } = useData()
  const { clock24 } = useSettings()
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const now = useNow(60e3)
  const [adding, setAdding] = useState(false)
  const open = tasks.filter((t) => !t.done)
  // Without a date a task has no place in the order, so those come last and stay as they were added.
  if (o.order === 'due') open.sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || 0)
  const done = tasks.filter((t) => t.done)
  const add = () => {
    const s = text.trim()
    if (!s) return
    const w = parseWhen(s)
    addTask(w?.rest || s, w?.rest ? w.at : undefined, !!w && !w.timed)
    setText(''); setAdding(false)
  }
  const { ref, sign } = useLanding(
    (d) => (hasFiles(d) ? { says: 'Only text and links can become tasks', no: true } : hasText(d) ? { says: 'Drop to add a task for each line' } : null),
    (d) => {
      const all = linesOf(d.getData('text/plain')), lines = all.slice(0, 50)
      if (!lines.length) return
      // New ones go on top, so the last line goes first.
      const ids = lines.reverse().map((s) => { const w = /^https?:/.test(s) ? null : parseWhen(s); return addTask(w?.rest || s, w?.rest ? w.at : undefined, !!w?.rest && !w.timed) })
      toast(`${ids.length === 1 ? 'Task added.' : `${ids.length} tasks added.`}${all.length > 50 ? ' The rest was left out, 50 at a time is the most.' : ''}`, 'good', { label: 'Undo', run: () => ids.forEach(removeTask) })
    })
  const row = (t: (typeof tasks)[number]) => (
    <HeldRow as={motion.li} name={t.title} menu={() => taskMenu(t.id, { change: () => setEditing(t.id) })} give={() => taskThing(t.id)} layout="position" key={t.id} className={cx(t.done && 'done')} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={{ duration: 0.22 }}>
      <button type="button" className="tick" role="checkbox" aria-checked={t.done} aria-label={t.title} onClick={() => { if (toggleTask(t.id)) cheer() }}><Check size={13} strokeWidth={3} /></button>
      {editing === t.id
        ? <input autoFocus defaultValue={t.title} aria-label="Edit task" onBlur={(e) => { const v = e.target.value.trim(); if (v) editTask(t.id, { title: v }); setEditing(null) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }} />
        : <button type="button" className="task-text" onClick={() => setEditing(t.id)}>{t.title}</button>}
      {t.picture && <TaskPicture id={t.picture} title={t.title} />}
      {t.due && !t.done && <RemindMenu of={{ kind: 'task', id: t.id, title: t.title, at: t.due }} />}
      {t.due && !t.done && <small className={cx((t.dueDay ? daysTo(t.due, now) < 0 : t.due < now) && 'late')}>{dueText(t.due, now, { h24: clock24, allDay: t.dueDay })}</small>}
      <IconButton label={`Delete ${t.title}`} onClick={() => takeAway('tasks', t, removeTask)}><X size={14} /></IconButton>
    </HeldRow>
  )
  const about = <>Write down what you have to do, and tick it off when it is done. Add a day or a time and it becomes the due date.<span className="by-mouse"> You can also drop text here, one task for each line.</span></>
  if (!tasks.length && !adding && !o.add) return <div ref={ref} className="empty"><b>What do you have to do?</b><p>{about}</p><Button small onClick={() => setAdding(true)}><Plus size={14} /> Add your first task</Button>{sign}</div>
  return (
    <div className="tasks" ref={ref}>
      {sign}
      {(o.add || !tasks.length) && <form onSubmit={(e) => { e.preventDefault(); add() }}><input autoFocus={adding} placeholder="Add a task, like: call home friday 6pm" aria-label="Add a task" value={text} onChange={(e) => setText(e.target.value)} /><IconButton label="Add" type="submit" disabled={!text.trim()}><Plus size={16} /></IconButton>{!!platform.local && <IconButton label="Take a picture of the screen for a task" onClick={() => void shotTask()}><Camera size={16} /></IconButton>}</form>}
      <ul><AnimatePresence initial={false}>{open.map(row)}{o.done && done.slice(0, 8).map(row)}</AnimatePresence></ul>
      {!tasks.length && <Empty title="What do you have to do?" action={!text && <Button small onClick={(e) => { setText('Call home Friday at 6pm'); e.currentTarget.closest('.tasks')?.querySelector('input')?.focus() }}>Try “Call home Friday at 6pm”</Button>}>{about}</Empty>}
      {o.done && done.length > 0 && <button type="button" className="link" onClick={clearDone}>Clear {done.length} done</button>}
    </div>
  )
}

export function Notes() {
  const o = useOptions('notes')
  const { notes, addNote, editNote, removeNote } = useData()
  const [open, setOpen] = useState<string | null>(null)
  const n = notes.find((x) => x.id === open)
  // An open note takes text by itself, right where it is let go.
  const { ref, sign } = useLanding(
    (d) => (hasFiles(d) ? ([...d.items].some((i) => i.kind === 'file' && i.type && !i.type.startsWith('text/')) ? { says: 'Only text and text files can become notes', no: true } : { says: 'Drop to make a note of each file' }) : hasText(d) ? { says: 'Drop to make a note' } : null),
    (d) => void (async () => {
      const many = d.files.length, files = [...d.files].slice(0, 20), good = files.filter((f) => f.size <= 200_000 && (f.type.startsWith('text/') || /\.(txt|md|markdown)$/i.test(f.name)))
      const texts = files.length ? await Promise.all(good.map(async (f) => `${f.name.replace(/\.[^.]+$/, '')}\n${await f.text()}`)) : [d.getData('text/plain')]
      const ids = texts.filter((t) => t.trim()).map((t) => addNote(t.trim()))
      if (ids.length) toast(ids.length === 1 ? 'Note added.' : `${ids.length} notes added.`, 'good', { label: 'Undo', run: () => ids.forEach(removeNote) })
      if (many > good.length) toast('Some files were left out. A note takes text files up to 200 KB, 20 at a time.', 'bad')
    })().catch(() => toast('That file could not be read.', 'bad')), !n)
  if (!notes.length) return <div ref={ref} className="empty"><b>Nothing written down yet</b><p>Keep ideas, lists and things to remember here. Notes save as you type.<span className="by-mouse"> You can also drop text or a text file here.</span></p><Button small onClick={() => setOpen(addNote())}><Plus size={14} /> Write your first note</Button>{sign}</div>
  if (n) {
    return (
      <div className="note-edit" data-tint={n.tint} data-size={o.size}>
        <div className="btn-line"><Button small onClick={() => { const x = useData.getState().notes.find((y) => y.id === n.id); if (x && !x.text.trim()) removeNote(n.id); setOpen(null) }}>Done</Button>
          <button type="button" className="tint" aria-label="Change color" onClick={() => editNote(n.id, { tint: (n.tint + 1) % 6 })} />
          <IconButton label="Delete note" onClick={() => { takeAway('notes', n, removeNote); setOpen(null) }}><Trash2 size={15} /></IconButton></div>
        <NoteText key={n.id} text={n.text} save={(text) => editNote(n.id, { text })} />
      </div>
    )
  }
  return (
    <div className="notes" data-size={o.size} ref={ref}>
      {sign}
      {notes.map((x) => {
        const [head, ...body] = x.text.split('\n')
        return <HeldRow as="button" name={head || 'Empty note'} menu={() => [changeLine(() => setOpen(x.id), 'Open'), { label: 'Copy the text', icon: <Copy size={16} />, run: () => void copy(x.text) }, { label: 'Next color', icon: <Palette size={16} />, run: () => editNote(x.id, { tint: (x.tint + 1) % 6 }) }, 'line', removeLine(() => takeAway('notes', x, removeNote))]} give={() => (x.text.trim() ? { kind: 'note', id: x.id, title: head || 'Note', text: x.text } : null)} type="button" key={x.id} className="note" data-tint={x.tint} onClick={() => setOpen(x.id)}><b>{head || 'Empty note'}</b><span>{body.join('\n').trim()}</span></HeldRow>
      })}
      <button type="button" className="note add" onClick={() => setOpen(addNote())}><Plus size={18} /> New note</button>
    </div>
  )
}

/** Saves after a short pause in typing, and right away when the box is left or closed. */
function NoteText({ text, save }: { text: string; save: (t: string) => void }) {
  const [v, setV] = useState(text)
  const wait = useRef<{ t: ReturnType<typeof setTimeout>; text: string } | null>(null)
  const latest = useRef(save)
  latest.current = save
  const flush = () => { const w = wait.current; if (!w) return; clearTimeout(w.t); wait.current = null; latest.current(w.text) }
  // Text changed in another window shows up here, unless this one is in the middle of a change.
  useEffect(() => { if (!wait.current) setV(text) }, [text])
  useEffect(() => { addEventListener('pagehide', flush); return () => { removeEventListener('pagehide', flush); flush() } }, [])
  return <textarea autoFocus aria-label="Note" value={v} placeholder="Write it down" onBlur={flush} onChange={(e) => {
    const next = e.target.value
    setV(next)
    if (wait.current) clearTimeout(wait.current.t)
    wait.current = { text: next, t: setTimeout(flush, 400) }
  }} />
}

export function Focus() {
  const o = useOptions('focus')
  const { timer, startTimer, pauseTimer, resumeTimer, stopTimer, focusLog } = useData()
  const { focus } = useSettings()
  const now = useNow(1000)
  const [label, setLabel] = useState('')
  const left = timer ? (timer.endsAt ? Math.max(0, timer.endsAt - now) : (timer.left ?? 0)) : focus.work * 60e3
  const p = timer ? 1 - left / timer.total : 0
  const mm = Math.floor(left / 60e3)
  const ss = String(Math.floor((left % 60e3) / 1000)).padStart(2, '0')
  const today = focusLog.filter((f) => new Date(f.at).toDateString() === new Date(now).toDateString())
  const R = 45
  const running = !!timer?.endsAt
  return (
    <div className={cx('focus', running && 'running')}>
      <div className="lens">
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle className="track" cx="50" cy="50" r={R} />
          <circle className="fill" cx="50" cy="50" r={R} pathLength={100} strokeDasharray={`${p * 100} 100`} transform="rotate(-90 50 50)" />
          {[36, 28, 20].map((r) => <circle key={r} className="ring" cx="50" cy="50" r={r} />)}
        </svg>
        <div className="lens-text" role="timer" aria-label={`${mm} minutes ${ss} seconds left`}><b><Digits>{`${mm}:${ss}`}</Digits></b><small>{timer?.label ?? (timer?.kind === 'break' ? 'Break' : today.length ? `${today.reduce((a, f) => a + f.minutes, 0)} min today` : 'Focus')}</small></div>
      </div>
      {timer ? (
        <div className="btn-line">
          <Button tone="main" small onClick={running ? pauseTimer : resumeTimer}>{running ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Resume</>}</Button>
          <IconButton label="Stop" onClick={stopTimer}><Square size={14} /></IconButton>
          <IconButton label="Start over" onClick={() => startTimer(timer.total / 60e3, timer.kind, timer.label)}><RotateCcw size={14} /></IconButton>
        </div>
      ) : (
        <div className="focus-start">
          {o.ask && <input placeholder="On what?" aria-label="What are you focusing on" value={label} onChange={(e) => setLabel(e.target.value)} />}
          <div className="btn-line">
            <Button tone="main" small onClick={() => startTimer(focus.work, 'work', label.trim() || undefined)}><Play size={14} /> {focus.work} min</Button>
            <Button small onClick={() => startTimer(focus.short, 'break')}>Break {focus.short}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Focus minutes over the last weeks, one cell a day. */
export function Streak() {
  const data = useData()
  const { focusLog, timer, startTimer } = data
  const work = useSettings((s) => s.focus.work)
  const box = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<number | null>(null)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const days = Array.from({ length: 35 }, (_, i) => {
    const d = new Date(today); d.setDate(d.getDate() - 34 + i)
    return { d, min: focusLog.filter((f) => new Date(f.at).toDateString() === d.toDateString()).reduce((a, f) => a + f.minutes, 0) }
  })
  // All of it counts, not only the days that are drawn.
  const all = focusDays(data)
  if (![...all.values()].some((n) => n > 0)) return <Empty title="Focus a little every day" action={<Button small disabled={!!timer} onClick={() => startTimer(work, 'work')}><Play size={14} /> {timer ? 'One is running' : `Focus for ${work} min`}</Button>}>This counts the days in a row on which you finish a focus session. The first one starts your streak.</Empty>
  const streak = streaks(all, +today).now
  const shown = days[tip ?? 34]!
  return (
    <div className="streak" ref={box}>
      <div><span className="big">{streak}</span><span className="unit">day{streak === 1 ? '' : 's'} in a row</span></div>
      <div className="cells" onPointerLeave={() => setTip(null)} {...chartKeys(35, tip, setTip)} role="group" aria-roledescription="chart" aria-label="Focus minutes for each of the last 35 days. Arrow keys read each day.">{days.map((x, i) => <i key={i} onPointerEnter={() => setTip(i)} data-l={x.min === 0 ? 0 : x.min < 30 ? 1 : x.min < 75 ? 2 : x.min < 150 ? 3 : 4} />)}</div>
      <small className="quiet" aria-live="polite">{tip === null ? 'Today' : shown.d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: {shown.min} focus minutes</small>
    </div>
  )
}
