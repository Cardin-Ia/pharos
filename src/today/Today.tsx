import { ArrowDown, ArrowUp, ArrowUpRight, CalendarArrowDown, Check, ChevronLeft, ChevronRight, Clock, Clock3, Ellipsis, Play, Plus, Timer, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { plusDays, weekStartOf } from '../core/numbers'
import { daysTo, dueText, dueWordsAt } from '../core/when'
import { useFeed } from '../engine/feeds'
import { platform } from '../platform'
import { useSettings } from '../store/settings'
import { openSettings, ui } from '../store/ui'
import { Icon } from '../ui/Icon'
import { Button, cx, Dialog, IconButton, Menu, timeOf, type MenuItem } from '../ui/kit'
import { isBefore, leftText, readAdd, roomFor, stepTime, timeAt, type Day, type Row } from './day'
import { add, carry, dropReminder, focusOn, forgetPlan, handIn, movable, moveTo, noTime, planFocus, startPlan, tick } from './do'
import { Horizon } from './Horizon'
import { Timeline, type Place } from './Timeline'
import { useDays, type Gap } from './useDay'
import { weatherOn } from './sky'

const PER_HOUR = 60
/** What a held thing turns into once it has a time. */
interface Held extends Place { put: (at: number) => void }
const long = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

export default function Today() {
  const [picked, pick] = useState<number | null>(null)
  const { of, now, feed, knows, gap } = useDays(picked ?? 0)
  const { clock24: h24, celsius, place: town, focus } = useSettings()
  const { data: weather, okAt } = useFeed('weather')
  const day = picked ?? plusDays(now, 0)
  const d = of(day)
  const n = daysTo(day, now)
  const [held, hold] = useState<Held | null>(null)
  const [whole, setWhole] = useState(false)
  const [text, setText] = useState('')
  const track = useRef<HTMLDivElement>(null), side = useRef<HTMLDivElement>(null), line = useRef<HTMLDivElement>(null), box = useRef<HTMLInputElement>(null)
  const all = whole || (!!held && !held.drag && (held.at < d.lo || held.at >= d.hi))
  // On a phone the lists come below the line, so the hours that are over stay folded.
  const lo = all ? d.from : d.today && innerWidth <= 860 ? Math.max(d.lo, new Date(now).setMinutes(0, 0, 0) - 3600e3) : d.lo, hi = all ? d.to : d.hi
  const earlier = d.timed.filter((r) => isBefore(r, lo)).length
  const go = (to: number) => { hold(null); setWhole(false); pick(plusDays(to, 0) === plusDays(Date.now(), 0) ? null : plusDays(to, 0)) }

  // Opens where the day is: a little before now, or at the first thing of another day.
  useEffect(() => {
    const el = line.current
    if (!el || el.scrollHeight <= el.clientHeight) return
    const first = d.today ? now - 1.4 * 3600e3 : (d.timed[0]?.at ?? d.lo + 3600e3) - 0.6 * 3600e3
    el.scrollTop = ((first - lo) / 3600e3) * PER_HOUR
    // Only when another day is picked. Time going on must not scroll by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  const place = (title: string, minutes: number, put: Held['put'], at?: number) => hold({ title, minutes, at: at ?? roomFor(d, minutes, now), put })
  const back = useRef<HTMLElement | null>(null)
  const start = (...a: Parameters<typeof place>) => { back.current = document.activeElement as HTMLElement; place(...a) }
  const done = (put: boolean) => { if (put && held) held.put(held.at); hold(null); requestAnimationFrame(() => { if (back.current?.isConnected) back.current.focus({ preventScroll: true }); else side.current?.closest('dialog')?.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true }) }) }
  const nudge = (quarters: number) => hold((h) => h && { ...h, at: stepTime(h.at, quarters, day) })
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1, PageUp: -4, PageDown: 4 }[e.key]
    if (by) nudge(by)
    else if (e.key === 'Enter' || e.key === ' ') done(true)
    else if (e.key === 'Escape') done(false)
    else return
    e.preventDefault(); e.stopPropagation()
  }

  /** Carries something onto the timeline with the mouse. Fingers scroll, so on a phone "Give it a time" does this. */
  const grab = (title: string, minutes: number, put: Held['put']) => (e: PointerEvent) => {
    if (e.button || e.pointerType === 'touch' || (e.target as Element).closest('button, input, a')) return
    const [x0, y0] = [e.clientX, e.clientY]
    const me = (e.currentTarget as Element).closest('.tl-track') ? y0 - (e.currentTarget as Element).getBoundingClientRect().top : 0
    let on = false, at: number | null = null, y = y0, x = x0, tag: HTMLElement | null = null, frame = 0
    const look = () => {
      const r = track.current?.getBoundingClientRect(), v = line.current?.getBoundingClientRect()
      const inside = !!r && !!v && x > r.left - 90 && x < r.right + 10 && y > v.top && y < v.bottom
      at = inside ? Math.min(hi - 9e5, Math.max(lo, timeAt(y - me - r.top, lo, PER_HOUR, day))) : null
      hold(at === null ? null : { title, minutes, at, put, drag: true })
      if (tag) { tag.style.transform = `translate(${x + 12}px, ${y + 10}px)`; tag.hidden = inside }
    }
    const roll = () => {
      const v = line.current?.getBoundingClientRect()
      if (v && at !== null) { const by = y < v.top + 46 ? -7 : y > v.bottom - 46 ? 7 : 0; if (by) { line.current!.scrollTop += by; look() } }
      frame = requestAnimationFrame(roll)
    }
    const move = (m: globalThis.PointerEvent) => {
      x = m.clientX; y = m.clientY
      if (!on) {
        if (Math.hypot(x - x0, y - y0) < 5) return
        on = true
        tag = document.createElement('div'); tag.className = 'td-tag'; tag.textContent = title; (side.current?.closest('dialog') ?? document.body).append(tag)
        document.documentElement.classList.add('td-carry')
        frame = requestAnimationFrame(roll)
      }
      look()
    }
    const end = (ok: boolean) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', off); removeEventListener('keydown', esc, true)
      if (!on) return
      cancelAnimationFrame(frame); tag?.remove(); document.documentElement.classList.remove('td-carry'); hold(null)
      if (ok && at !== null) put(at)
    }
    const up = () => end(true)
    const off = () => end(false)
    const esc = (k: globalThis.KeyboardEvent) => { if (k.key === 'Escape' && on) { k.preventDefault(); k.stopImmediatePropagation(); end(false) } }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', off); addEventListener('keydown', esc, true)
  }

  const later = (r: Row) => { const x = new Date(r.at), t = new Date(plusDays(day, 1)); moveTo(r, t.setHours(x.getHours(), x.getMinutes())) }
  const menu = (r: Row): (MenuItem | 'line')[] => {
    const can = movable(r)
    const mins = r.end ? (r.end - r.at) / 60e3 : 30
    return [
      ...(r.kind === 'plan' ? [{ label: 'Start it now', icon: <Play size={14} />, run: () => startPlan(r.id) }] : []),
      ...(r.kind === 'task' && !r.done ? [{ label: 'Done', icon: <Check size={14} />, run: () => tick(r.id) }] : []),
      ...(r.kind === 'task' && !r.done ? [{ label: `Focus on it for ${focus.work} min`, icon: <Timer size={14} />, run: () => { focusOn(focus.work, r.title) } }] : []),
      ...(can ? [
        { label: 'Another time', icon: <Clock size={14} />, run: () => start(r.title, mins, (at) => moveTo(r, at), r.at) },
        { label: 'An hour later', icon: <Clock3 size={14} />, run: () => moveTo(r, Math.max(r.at, now) + 3600e3) },
        { label: 'The day after', icon: <CalendarArrowDown size={14} />, run: () => later(r) },
      ] : []),
      ...(r.kind === 'task' && !r.done ? [{ label: 'Any time that day', icon: <X size={14} />, run: () => noTime(r, day) }] : []),
      ...(r.url ? [{ label: 'Open its page', icon: <ArrowUpRight size={14} />, run: () => platform.openUrl(r.url!) }] : []),
      ...(r.kind === 'plan' ? ['line' as const, { label: 'Take it off the plan', icon: <Trash2 size={14} />, danger: true, run: () => forgetPlan(r.id) }] : []),
      ...(r.kind === 'reminder' && !r.repeats ? ['line' as const, { label: 'Delete the reminder', icon: <Trash2 size={14} />, danger: true, run: () => dropReminder(r.id) }] : []),
    ]
  }

  const w = weatherOn(weather, okAt, now, day)
  const t = (c: number) => `${Math.round(celsius ? c : c * 1.8 + 32)}°`
  const mine = d.todo.filter((x) => x.due), any = d.todo.filter((x) => !x.due)
  const loose = d.left.filter((r) => r.kind === 'task')
  const dayWord = n === 0 ? 'today' : n === 1 ? 'tomorrow' : new Date(day).toLocaleDateString(undefined, { weekday: 'long' })

  /** Tasks without a time. Drag one onto the timeline, or press its clock. */
  const todos = (list: Day['todo']) => <ul className="td-list can">{list.slice(0, 15).map((x) => (
    <li key={x.id} onPointerDown={grab(x.title, 30, (at) => moveTo({ kind: 'task', id: x.id, title: x.title }, at))}>
      <button type="button" className="tick" role="checkbox" aria-checked={false} aria-label={x.title} onClick={() => tick(x.id)}><Check size={13} strokeWidth={3} aria-hidden /></button>
      <span><b>{x.title}</b></span>
      <IconButton label={`Give ${x.title} a time`} onClick={() => start(x.title, 30, (at) => moveTo({ kind: 'task', id: x.id, title: x.title }, at))}><Clock size={15} /></IconButton>
      <Menu label={`More for ${x.title}`} trigger={<Ellipsis size={15} />} items={[
        { label: `Focus on it for ${focus.work} min`, icon: <Play size={14} />, run: () => { focusOn(focus.work, x.title) } },
        { label: 'Plan focus for it', icon: <Timer size={14} />, run: () => start(x.title, focus.work, (at) => planFocus(at, { label: x.title, task: x.id })) },
        { label: 'The day after', icon: <CalendarArrowDown size={14} />, run: () => noTime(x, plusDays(day, 1)) },
      ]} />
    </li>
  ))}{list.length > 15 && <li className="quiet">and {list.length - 15} more in Tasks</li>}</ul>
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title={n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : new Date(day).toLocaleDateString(undefined, { weekday: 'long' })} className="today">
      <div className="td-head">
        <p className="td-date"><b>{long(day)}</b>{w && <span><Icon name={w.icon} size={16} />{w.text}{d.today && town ? ` in ${town.name}` : ''}, {w.now !== undefined && <>{t(w.now)} now, </>}{t(w.lo)} to {t(w.hi)}{!d.today && w.rain >= 30 && `, ${w.rain}% chance of rain`}{w.old && `. Forecast from ${dueWordsAt(okAt, now, { h24 })}`}</span>}</p>
        <Week day={day} now={now} of={of} go={go} blind={(x) => !!feed.data && !knows(x)} />
      </div>
      <div className="td-main">
        <div className="td-line" ref={line}>
          {d.allDay.length > 0 && <ul className="td-all" aria-label="All day">{d.allDay.map((r) => <li key={r.key} data-kind={r.kind}><b>{r.title}</b>{r.note && <small>{r.note}</small>}{r.url && <IconButton label={`Open ${r.title}`} onClick={() => platform.openUrl(r.url!)}><ArrowUpRight size={13} /></IconButton>}</li>)}</ul>}
          {!all && lo > d.from && <button type="button" className="link td-rest" onClick={() => { setWhole(true); requestAnimationFrame(() => { if (line.current) line.current.scrollTop = 0 }) }}>{earlier > 0 && `${earlier} earlier. `}Show the whole day</button>}
          <Timeline d={d} lo={lo} hi={hi} now={now} perHour={PER_HOUR} weather={w && !w.old ? weather : null} place={held} track={track} menu={menu} onPlace={keys}
            grab={(r, e) => { if (movable(r)) grab(r.title, r.end ? (r.end - r.at) / 60e3 : 30, (at) => { if (at !== r.at) moveTo(r, at) })(e) }}
            onEmpty={(y) => { setText(` ${timeOf(timeAt(y, lo, PER_HOUR, day), h24)}`); requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(0, 0) }) }} />
          {held && !held.drag && (
            <div className="td-place" role="group" aria-label={`Time for ${held.title}`}>
              <span><b>{held.title}</b><small aria-live="polite">{timeOf(held.at, h24)}</small></span>
              <IconButton label="15 minutes earlier" onClick={() => nudge(-1)}><ArrowUp size={16} /></IconButton><IconButton label="15 minutes later" onClick={() => nudge(1)}><ArrowDown size={16} /></IconButton>
              <Button small onClick={() => done(false)}>Cancel</Button><Button small tone="main" onClick={() => done(true)}>Put it here</Button>
            </div>
          )}
        </div>
        <div className="td-side" ref={side}>
          <Ahead d={d} now={now} h24={h24} word={dayWord} gap={gap(day)} />
          <form className="td-add" onSubmit={(e) => { e.preventDefault(); const a = readAdd(text, day, Date.now()); if (a) { add(a); setText('') } }}>
            <input ref={box} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Add something for ${dayWord}`} placeholder={`Add for ${dayWord}: call home ${h24 ? '18:00' : '6pm'}`} maxLength={300} />
            <IconButton label="Add" type="submit" disabled={!text.trim()}><Plus size={17} /></IconButton>
          </form>
          <div className="btn-line">
            {d.today && <Button small onClick={() => focusOn(focus.work)}><Play size={14} /> Focus for {focus.work} min</Button>}
            <Button small onClick={() => start('Focus', focus.work, (at) => planFocus(at))}><Timer size={14} /> Plan focus</Button>
          </div>

          {d.left.length > 0 && <section>
            <h3>Left from before{loose.length > 1 && <button type="button" className="link" onClick={() => carry(d.left, day)}>Bring all tasks to today</button>}</h3>
            <ul className="td-list">{d.left.map((r) => (
              <li key={r.key}>
                {r.kind === 'plan' ? <button type="button" className="tl-go" aria-label={`Start ${r.title} now`} title="Start it now" onClick={() => startPlan(r.id)}><Play size={12} aria-hidden /></button> : <button type="button" className="tick" role="checkbox" aria-checked={false} aria-label={r.title} onClick={() => (r.kind === 'task' ? tick(r.id) : handIn(r.id, r.title))}><Check size={13} strokeWidth={3} aria-hidden /></button>}
                <span><b>{r.title}</b><small>{dueText(r.at, now, { h24, allDay: r.kind === 'task' })}{r.kind === 'plan' ? ', planned focus' : r.kind === 'deadline' ? ', deadline' : ''}</small></span>
                {r.kind === 'task' && <button type="button" className="link" aria-label={`Bring ${r.title} to today`} onClick={() => noTime(r, day)}>Today</button>}
                {r.kind === 'plan' && <Menu label={`More for ${r.title}`} trigger={<Ellipsis size={15} />} items={[{ label: 'Give it a time today', icon: <Clock size={14} />, run: () => start(r.title, 25, (at) => moveTo(r, at)) }, { label: 'Take it off the plan', icon: <Trash2 size={14} />, danger: true, run: () => forgetPlan(r.id) }]} />}
              </li>
            ))}</ul>
          </section>}

          {(mine.length > 0 || any.length > 0) && <section>
            <h3>{mine.length ? `To do ${dayWord === 'today' || dayWord === 'tomorrow' ? dayWord : `on ${dayWord}`}` : 'To do, any day'}</h3>
            {todos(mine)}
            {any.length > 0 && <>{mine.length > 0 && <h4>Any day</h4>}{todos(any)}</>}
          </section>}

          <p className="fine td-foot">
            {[d.done.length > 0 && `${d.done.length} done`, d.focus > 0 && `${leftText(d.focus * 60e3)} of focus`].filter(Boolean).join(', ')}{(d.done.length > 0 || d.focus > 0) && '. '}
            {feed.data || feed.error ? gap(day) === 'missing' && (feed.error || 'Your calendar is not loaded for this day.') : <>No calendar is connected. <button type="button" className="link" onClick={() => openSettings('connections')}>Connect one</button></>}
          </p>
        </div>
      </div>
    </Dialog>
  )
}

/** What is on and what comes next. With nothing ahead there is the sea, with the sun or the moon where it stands. */
export function Ahead({ d, now, h24, word, gap }: { d: Day; now: number; h24: boolean; word: string; /** Without the calendar nobody can say that a day is open. */ gap: Gap }) {
  const { on, next } = d
  return (
    <div className="td-ahead" role="status">
      {on.map((r) => <div key={r.key} className="td-on"><p><b>{r.title}</b><small>{leftText(r.end! - now)} left{r.note && `, ${r.note}`}</small></p><span className="fillbar" aria-hidden><i style={{ width: `${((now - r.at) / (r.end! - r.at)) * 100}%` }} /></span></div>)}
      {next ? <div className="td-next"><small>{d.today ? `Next, at ${timeOf(next.at, h24)}` : `First, at ${timeOf(next.at, h24)}`}</small><b>{next.title}</b>{next.note && <small>{next.note}</small>}{d.today && <span className="td-in">in {leftText(next.at - now)}</span>}</div>
        : !on.length && <div className="td-free"><Horizon now={now} today={d.today} />{gap ? <><b>{gap === 'loading' ? 'Looking in your calendar' : 'Your calendar is missing here'}</b><small>{gap === 'loading' ? 'This day is being loaded.' : 'It is not loaded for this day, so there may be more than you see.'}</small></> : <><b>{d.today && d.timed.length ? 'Nothing else is planned' : `Nothing is planned ${/^to/.test(word) ? word : `on ${word}`}`}</b><small>{d.todo.length || d.left.length ? 'Give something from the list a time, or leave it open.' : 'The day is open.'}</small></>}</div>}
    </div>
  )
}

function Week({ day, now, of, go, blind }: { day: number; now: number; of: (day: number) => Day; go: (day: number) => void; /** The calendar does not reach this day. */ blind: (day: number) => boolean }) {
  const first = weekStartOf(day)
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => plusDays(first, i))
  const today = plusDays(now, 0)
  return (
    <nav className="td-week" aria-label="Days of the week" onKeyDown={(e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!by) return
      e.preventDefault(); go(plusDays(day, by))
      const box = e.currentTarget
      requestAnimationFrame(() => box.querySelector<HTMLElement>('[aria-current]')?.focus())
    }}>
      <IconButton label="The week before" onClick={() => go(plusDays(day, -7))}><ChevronLeft size={17} /></IconButton>
      <div>{days.map((x) => {
        const d = of(x), n = d.timed.filter((r) => r.kind !== 'focus').length + d.allDay.length + d.todo.filter((t) => t.due).length
        const span = d.to - d.from
        return (
          <button key={x} type="button" className={cx(x === today && 'now')} data-first={x === day || undefined} aria-current={x === day ? 'date' : undefined} aria-label={`${x === today ? 'Today, ' : ''}${long(x)}, ${n ? `${n} thing${n === 1 ? '' : 's'}` : blind(x) ? 'calendar not loaded' : 'nothing planned'}`} onClick={() => go(x)}>
            <small>{new Date(x).toLocaleDateString(undefined, { weekday: 'short' })}</small><b>{new Date(x).getDate()}</b>
            {/* The day as one line from midnight to midnight, with a mark for each thing. */}
            <span className="td-marks" aria-hidden>{d.timed.map((r) => <i key={r.key} data-kind={r.kind} style={{ left: `${((r.at - d.from) / span) * 100}%`, width: `${Math.max(5, (((r.end ?? r.at) - r.at) / span) * 100)}%` }} />)}{d.allDay.length > 0 && <i className="whole" />}</span>
          </button>
        )
      })}</div>
      <IconButton label="The week after" onClick={() => go(plusDays(day, 7))}><ChevronRight size={17} /></IconButton>
    </nav>
  )
}
