import { AlarmClock, CalendarClock, Check, ChevronRight, Flag, MessageCircle, Square, Timer, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { BUDDIES } from '../buddies/list'
import { plusDays } from '../core/numbers'
import type { Task } from '../core/types'
import { describeWeather, type Weather } from '../core/weather'
import { dueText } from '../core/when'
import { alsoDated } from '../engine/everyday'
import { useFeed } from '../engine/feeds'
import { useData } from '../store/data'
import { activeProfile, useLayout } from '../store/layout'
import { useSettings } from '../store/settings'
import { toast, ui } from '../store/ui'
import { focusOn, noTime, tick } from '../today/do'
import { useDays } from '../today/useDay'
import { Icon } from '../ui/Icon'
import { Button, IconButton, useNow } from '../ui/kit'
import { MenuAt, useMenuAt } from '../ui/MenuAt'
import { STALE } from '../world/sky'
import { buzz } from './buzz'

const MOST = 4
function Todo({ t, now }: { t: Task; now: number }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const ask = useMenuAt(setAt), h24 = useSettings((s) => s.clock24)
  const done = () => { buzz('good'); tick(t.id); toast(`"${t.title}" is done.`, 'good', { label: 'Undo', run: () => { useData.getState().toggleTask(t.id) } }) }
  const remove = () => { useData.getState().removeTask(t.id); toast(`"${t.title}" is gone.`, 'info', { label: 'Undo', run: () => useData.setState((s) => ({ tasks: s.tasks.some((x) => x.id === t.id) ? s.tasks : [t, ...s.tasks] })) }) }
  return (
    <li {...ask}><button type="button" className="simple-tick" aria-label={`Done: ${t.title}`} onClick={done}><Check size={18} aria-hidden /></button>
      <span><b>{t.title}</b>{t.due && <small>{t.due < plusDays(now, 0) || (!t.dueDay && t.due < now) ? 'Late, ' : ''}{dueText(t.due, now, { h24, allDay: t.dueDay })}</small>}</span>
      {at && <MenuAt at={at} close={() => setAt(null)} label={t.title} items={[
        { label: 'Focus on it for 25 minutes', icon: <Timer size={16} />, run: () => { focusOn(25, t.title) } },
        { label: 'Do it tomorrow', icon: <CalendarClock size={16} />, run: () => noTime(t, plusDays(now, 1)) },
        'line', { label: 'Remove', icon: <Trash2 size={16} />, danger: true, run: remove },
      ]} />}</li>
  )
}

/** The first screen on a phone: what is now, what is next, what to do, and somebody to ask. The widgets are one press further. */
export default function Home() {
  const { now, of } = useDays()
  const { tasks, deadlines, timer, stopTimer } = useData(), sec = useNow(timer?.endsAt ? 1000 : 60e3)
  const { name, clock24: h24, celsius, place, buddy } = useSettings()
  const p = useLayout(activeProfile), setPage = useLayout((s) => s.setPage)
  const feed = useFeed('weather'), w = feed.data as Weather | null
  const day = of(now), hour = new Date(now).getHours(), end = plusDays(now, 1)
  const open = tasks.filter((t) => !t.done && (!t.due || t.due < end)).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity))
  const on = day.on.filter((r) => r.kind !== 'running'), next = day.next && day.next.kind !== 'task' ? day.next : null
  const due = [...deadlines.filter((d) => !d.doneAt), ...alsoDated()].filter((d) => d.at > now && d.id !== next?.id).sort((a, b) => a.at - b.at)[0]
  const left = timer?.endsAt ? Math.max(0, Math.ceil((timer.endsAt - sec) / 1000)) : 0
  const who = BUDDIES.find((b) => b.id === buddy.id) ?? BUDDIES[0]!
  const whole = () => ui({ sheet: 'today' })
  return (
    <section className="simple" aria-label="Phone home">
      <header><h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}{name ? `, ${name}` : ''}</h1>
        <p>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}{place && w && now - feed.okAt <= STALE ? `. ${Math.round(celsius ? w.now.temp : w.now.temp * 1.8 + 32)}° and ${describeWeather(w.now.code).text.toLowerCase()}` : ''}</p></header>
      {timer?.endsAt && left > 0 && <div className="simple-box simple-timer" role="timer"><Timer size={20} aria-hidden /><span><b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b><small>{timer.label || (timer.kind === 'work' ? 'Focus' : timer.kind === 'break' ? 'Break' : 'Timer')}</small></span><IconButton label="Stop the timer" onClick={() => { buzz(); stopTimer() }}><Square size={18} /></IconButton></div>}
      <div className="simple-box">
        <ul>
          {on.slice(0, 2).map((r) => <li key={r.key}><button type="button" onClick={whole}><CalendarClock size={20} aria-hidden /><span><small>Now</small><b>{r.title}</b></span><small>until {new Date(r.end!).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !h24 })}</small></button></li>)}
          {next && <li><button type="button" onClick={whole}>{next.kind === 'reminder' ? <AlarmClock size={20} aria-hidden /> : <CalendarClock size={20} aria-hidden />}<span><small>Next</small><b>{next.title}</b></span><small>{dueText(next.at, now, { h24 })}</small></button></li>}
          {due && <li><button type="button" onClick={whole}><Flag size={20} aria-hidden /><span><small>Due</small><b>{due.title}</b></span><small>{dueText(due.at, now, { h24 })}</small></button></li>}
          {!on.length && !next && !due && <li><button type="button" onClick={whole}><CalendarClock size={20} aria-hidden /><span><b>Nothing else is planned today</b><small>Press to see the whole day</small></span><ChevronRight size={18} aria-hidden /></button></li>}
        </ul>
      </div>
      <div className="simple-box">
        <h2>To do</h2>
        {open.length ? <ul className="simple-todo">{open.slice(0, MOST).map((t) => <Todo key={t.id} t={t} now={now} />)}</ul> : <p className="fine">{tasks.some((t) => !t.done) ? 'Nothing left for today. The rest is for later.' : 'Your list is empty. Press the plus below to write something down.'}</p>}
        {open.length > MOST && <Button onClick={whole}>{open.length - MOST} more</Button>}
      </div>
      <button type="button" className="simple-ask" onClick={() => { buzz(); ui({ sheet: 'ask' }) }}><img src={`./buddies/${who.id}.webp`} alt="" width={30} height={42} /><span>Ask {who.name}, or say what to do</span><MessageCircle size={20} aria-hidden /></button>
      <nav aria-label="Your widget pages">{p.pages.map((x) => <button key={x.id} type="button" onClick={() => { buzz(); setPage(x.id); ui({ home: false }); scrollTo(0, 0) }}><Icon name="layout-grid" size={18} /><b>{x.name}</b><ChevronRight size={18} aria-hidden /></button>)}</nav>
    </section>
  )
}
