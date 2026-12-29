import { ArrowUpRight, Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { habitStreak, isDone, wanted } from '../../../core/habits'
import { plusDays } from '../../../core/numbers'
import { describeWeather } from '../../../core/weather'
import { STALE } from '../../../world/sky'
import { daysTo, dueText } from '../../../core/when'
import { alsoDated, alsoOn } from '../../../engine/everyday'
import { useFeed } from '../../../engine/feeds'
import { facts } from '../../../engine/links'
import { platform } from '../../../platform'
import { useData } from '../../../store/data'
import { useBrought, useLinks } from '../../../store/links'
import { useSettings } from '../../../store/settings'
import { useThings } from '../../../store/things'
import { cheer, openSettings } from '../../../store/ui'
import { Button, cx, Empty, IconButton, timeOf, useNow } from '../../../ui/kit'
import { Icon } from '../../../ui/Icon'
import { useMine } from '../../options'
import { options } from '../briefing'

const MOST = 6
const Part = ({ name, more, children }: { name: string; more?: number; children: ReactNode }) => <section><h3 className="head">{name}</h3>{children}{!!more && more > 0 && <small className="quiet">and {more} more</small>}</section>

export default function Briefing() {
  const o = useMine(options)
  const { clock24: h24, celsius, place } = useSettings()
  const now = useNow(60e3)
  const cal = useFeed('calendar').data
  const { data: weather, okAt } = useFeed('weather')
  const { tasks, deadlines, toggleTask } = useData()
  const habits = useThings((s) => s.habits)
  // These two are read through the engine below, and drawn again when they change.
  useThings((s) => s.classes); useThings((s) => s.jobs); useBrought(); useLinks((s) => s.links)

  const end = plusDays(now, 1)
  const mine = cal?.events ?? []
  const events = o.events ? [...mine, ...alsoOn(mine)].filter((e) => e.start < end && (e.end > now || (e.allDay && e.end > plusDays(now, 0)))).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start) : []
  const last = plusDays(now, o.ahead)
  const due = o.due ? [
    ...tasks.filter((t) => !t.done && t.due && t.due < last).map((t) => ({ key: `t:${t.id}`, id: t.id, title: t.title, at: t.due!, day: !!t.dueDay, of: '', url: undefined as string | undefined, task: true })),
    ...deadlines.filter((d) => !d.doneAt && d.at < last && d.at > now - 86400e3).map((d) => ({ key: `d:${d.id}`, id: d.id, title: d.title, at: d.at, day: false, of: '', url: undefined, task: false })),
    ...alsoDated().filter((d) => d.at < last && d.at > now - 7 * 86400e3).map((d) => ({ key: `o:${d.id}`, id: d.id, title: d.title, at: d.at, day: 'day' in d, of: d.of ?? d.from, url: d.url, task: false })),
  ].sort((a, b) => a.at - b.at) : []
  const news = o.facts ? facts(now).slice(0, o.facts) : []
  const left = habits.filter((h) => wanted(h, now) && !isDone(h, now))
  const t = (c: number) => `${Math.round(celsius ? c : c * 1.8 + 32)}°`
  const w = o.weather && now - okAt <= STALE ? weather : null
  const wet = w?.hours.find((h) => h.at > now - 3600e3 && h.at < end && h.rain >= 50)
  const code = w && describeWeather(w.now.code)
  const nothing = !events.length && !due.length && !news.length && !left.length
  if (nothing && !w && !cal && !tasks.length && !deadlines.length) return <Empty title="Your day, in one place" action={<Button small onClick={() => openSettings('connections')}>Connect something</Button>}>Add a calendar, your town, a task or a class, and this sums up the day.</Empty>
  const row = (e: (typeof events)[number]) => {
    const live = !e.allDay && e.start <= now
    return <li key={e.uid} className={cx(live && 'live')}><time>{e.allDay ? 'All day' : timeOf(e.start, h24)}</time><span><b>{e.title}</b>{(live || e.location) && <small>{[live && `Until ${timeOf(e.end, h24)}`, e.location].filter(Boolean).join(', ')}</small>}</span></li>
  }
  return (
    <div className="brief">
      <header><h2>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
        {w && code && <p><Icon name={code.icon} size={17} /> <span>{code.text}{place && ` in ${place.name}`}, {t(w.now.temp)} now, {t(w.today.lo)} to {t(w.today.hi)}.{wet ? ` ${wet.at <= now ? 'Rain is likely this hour' : `Rain is likely around ${timeOf(wet.at, h24)}`}.` : ''}</span></p>}</header>
      {nothing && <p className="quiet">Nothing is planned and nothing is due. The rest of the day is yours.</p>}
      {events.length > 0 && <Part name="Still to come" more={events.length - MOST}><ul>{events.slice(0, MOST).map(row)}</ul></Part>}
      {due.length > 0 && <Part name="Due" more={due.length - MOST}><ul>{due.slice(0, MOST).map((d) => (
        <li key={d.key}>
          {d.task ? <button type="button" className="tick" role="checkbox" aria-checked={false} aria-label={d.title} onClick={() => { if (toggleTask(d.id)) cheer() }}><Check size={13} strokeWidth={3} /></button> : <i className="tick flat" aria-hidden />}
          <span><b>{d.title}</b><small className={cx((d.day ? daysTo(d.at, now) < 0 : d.at < now) && 'late')}>{[dueText(d.at, now, { h24, allDay: d.day }), d.of].filter(Boolean).join(', ')}</small></span>
          {d.url && <IconButton label={`Open ${d.title}`} onClick={() => platform.openUrl(d.url!)}><ArrowUpRight size={14} /></IconButton>}
        </li>
      ))}</ul></Part>}
      {left.length > 0 && <Part name="Habits for today"><p>{left.map((h) => h.title).join(', ')}{(() => { const s = Math.max(...left.map((h) => habitStreak(h, now).now)); return s > 1 ? `. ${s} in a row so far.` : '' })()}</p></Part>}
      {news.length > 0 && <Part name="Good to know"><ul>{news.map((f) => <li key={f.id}><span>{f.text}<small>{f.from}</small></span>{f.url && <IconButton label="Open it" onClick={() => platform.openUrl(f.url!)}><ArrowUpRight size={14} /></IconButton>}</li>)}</ul></Part>}
    </div>
  )
}
