import { ArrowLeft, ArrowRight, CalendarPlus, ListPlus, Video } from 'lucide-react'
import { useState } from 'react'
import type { Meeting } from '../../../core/life'
import type { CalEvent } from '../../../core/types'
import { plusDays } from '../../../core/numbers'
import { daysTo } from '../../../core/when'
import { platform } from '../../../platform'
import { useData } from '../../../store/data'
import { useLife, write } from '../../../store/life'
import { useSettings } from '../../../store/settings'
import { openSettings, toast } from '../../../store/ui'
import { Button, cx, Empty, IconButton, timeOf, useNow } from '../../../ui/kit'
import { Writing } from './bits'
import { useEvents } from './life-bits'

const keyOf = (e: Pick<CalEvent, 'uid' | 'start'>) => `${e.uid}@${e.start}`.slice(0, 500)
const callOf = (e: CalEvent) => [e.url, e.location].flatMap((x) => x?.match(/https?:\/\/\S+/)?.[0] ?? [])[0]
const inWords = (ms: number) => { const m = Math.ceil(ms / 60e3); return m < 60 ? `in ${m} min` : m < 24 * 60 ? `in ${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : '' }
export function Meetings() {
  const now = useNow(20e3)
  const h24 = useSettings((s) => s.clock24)
  const pages = useLife((s) => s.meetings)
  const events = useEvents(plusDays(now, 7)).filter((e) => !e.allDay && e.end > now && e.start < plusDays(now, 8)).sort((a, b) => a.start - b.start)
  const [open, setOpen] = useState<string | null>(null)
  const [past, setPast] = useState(false)
  const day = (t: number) => { const n = daysTo(t, now); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(t).toLocaleDateString(undefined, { weekday: 'long', ...(n < -5 || n > 5 ? { month: 'short', day: 'numeric' } : {}) }) }
  const old = Object.entries(pages).filter(([k, p]) => (p.notes || p.prep) && !events.some((e) => keyOf(e) === k)).sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0))
  const next = events[0]
  const e = events.find((x) => keyOf(x) === open)
  const page = open ? pages[open] : undefined
  if (open && (e || page)) {
    const about = { title: e?.title ?? page?.title, at: e?.start ?? page?.at }
    const save = (k: 'prep' | 'notes') => (t: string) => { const { [k]: _, ...rest } = useLife.getState().meetings[open] ?? {}; const p: Meeting = { ...rest, ...(t.trim() && { [k]: t }) }; write('meetings', open, p.prep || p.notes ? { ...p, ...about } : undefined) }
    // A line that starts with a dash or a box is something to do.
    const todo = (page?.notes ?? '').split('\n').flatMap((l) => /^\s*(?:[-*]\s*\[\s?\]|todo:?|action:?)\s*(.+)/i.exec(l)?.[1] ?? [])
    const link = e && callOf(e)
    return (
      <div className="life meet one">
        <header className="l-head"><IconButton label="All meetings" onClick={() => setOpen(null)}><ArrowLeft size={16} /></IconButton><div className="grow"><h3>{about.title}</h3><small className="quiet">{about.at && `${day(about.at)}, ${timeOf(about.at, h24)}`}{e && ` to ${timeOf(e.end, h24)}`}</small></div>{link && <Button small tone="main" onClick={() => platform.openUrl(link)}><Video size={14} /> Join</Button>}</header>
        <div className="meet-pages">
          <label><span>Before</span><Writing of={`${open}p`} text={page?.prep ?? ''} save={save('prep')} label="Preparation" hint="What do you want out of it? What do you have to bring?" /></label>
          <label><span>Notes</span><Writing of={`${open}n`} text={page?.notes ?? ''} save={save('notes')} label="Notes" hint={'What was said.\n\nLines like "todo: send the slides" can go to your tasks.'} /></label>
        </div>
        {todo.length > 0 && <Button small onClick={() => { const have = new Set(useData.getState().tasks.map((t) => t.title)); const add = todo.filter((t) => !have.has(t)); add.forEach((t) => useData.getState().addTask(t)); toast(add.length ? `Added ${add.length} to your tasks.` : 'Those are on your tasks already.', 'good') }}><ListPlus size={14} /> Put {todo.length} in my tasks</Button>}
      </div>
    )
  }
  if (!events.length && !old.length) return <Empty title="No meetings this week" action={<Button small onClick={() => openSettings('connections')}><CalendarPlus size={14} /> Connect a calendar</Button>}>What is in your calendar shows up here, with room to prepare and take notes.</Empty>
  return (
    <div className="life meet">
      {next && <button type="button" className={cx('meet-next', next.start <= now && 'live')} onClick={() => setOpen(keyOf(next))}>
        <small>{next.start <= now ? 'Now' : inWords(next.start - now) || day(next.start)}</small><b>{next.title}</b>
        <span>{timeOf(next.start, h24)} to {timeOf(next.end, h24)}{next.location && !/^https?:/.test(next.location) && `, ${next.location}`}</span>
        <em>{pages[keyOf(next)]?.prep ? 'You are prepared' : 'Prepare'} <ArrowRight size={14} aria-hidden /></em>
      </button>}
      <ul className="l-list">{events.slice(1, 30).map((e, i) => <li key={keyOf(e)}><button type="button" className="grow" onClick={() => setOpen(keyOf(e))}><b>{e.title}</b><small>{daysTo(e.start, now) !== daysTo(events[i]!.start, now) || i === 0 ? `${day(e.start)}, ` : ''}{timeOf(e.start, h24)}{pages[keyOf(e)] && '. Has notes'}</small></button><ArrowRight size={14} aria-hidden /></li>)}</ul>
      {old.length > 0 && <details open={past || !events.length} onToggle={(x) => setPast(x.currentTarget.open)}><summary>Notes from before ({old.length})</summary><ul className="l-list">{old.slice(0, 50).map(([k, p]) => <li key={k}><button type="button" className="grow" onClick={() => setOpen(k)}><b>{p.title || 'A meeting'}</b><small>{p.at ? new Date(p.at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : ''}</small></button></li>)}</ul></details>}
    </div>
  )
}
