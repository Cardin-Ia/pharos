import { ArrowUpRight, ChevronLeft, ChevronRight, CircleDot, GitCommitHorizontal, GitFork, GitPullRequest, MapPin, MessageSquare, Pause, Play, Plus, SkipBack, SkipForward, Star, Tag } from 'lucide-react'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Command } from '../core/playback'
import { playback, reachTo, useFeed } from '../engine/feeds'
import { caps, platform } from '../platform'
import { isDemo } from '../platform/storage'
import { useLive } from '../store/live'
import { useSettings } from '../store/settings'
import { ago, bytes, chartKeys, cx, IconButton, timeOf, useNow } from '../ui/kit'
import { useOptions } from './options'
import { FeedView } from './parts'

const sameDay = (a: number, b: Date) => new Date(a).toDateString() === b.toDateString()
const midnight = (off = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + off); return d }

export function Calendar() {
  const o = useOptions('calendar')
  const feed = useFeed('calendar')
  const { clock24 } = useSettings()
  const now = useNow(30e3)
  const [off, setOff] = useState(0)
  const day = midnight(off)
  const go = (to: number) => { setOff(to); reachTo(midnight(to).getTime()) }
  return (
    <FeedView feed={feed} name="calendar" tab="connections" connect={{ title: 'Your calendar goes here', text: caps.desktop ? 'Paste your private iCal link and events show up on this day view.' : 'Add an .ics file from your calendar. A private iCal link works too, if your calendar lets browsers read it.', button: 'Connect a calendar' }}>
      {({ events: all, from, to }) => {
        // Days are 23 or 25 hours long twice a year, so a day ends at the next midnight and not 24 hours later.
        const during = (o: number) => { const a = midnight(o).getTime(); const b = midnight(o + 1).getTime(); return all.filter((e) => e.start < b && (e.end > a || sameDay(e.start, new Date(a)))) }
        const events = during(off).filter((e) => (o.allDay || !e.allDay) && (o.past || off !== 0 || e.allDay || e.end > now))
        const loaded = day.getTime() >= from && midnight(off + 1).getTime() <= to
        const timed = events.filter((e) => !e.allDay)
        return (
          <div className="cal">
            {o.week && <div className="week">
              <IconButton label="Earlier" onClick={() => go(off - 7)}><ChevronLeft size={15} /></IconButton>
              {Array.from({ length: 7 }, (_, i) => {
                const o = off - ((midnight(off).getDay() + 6) % 7) + i
                const d = midnight(o)
                const n = during(o).length
                return <button key={i} type="button" aria-pressed={o === off} className={cx(o === 0 && 'today')} onClick={() => go(o)} aria-label={`${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}, ${n} events`}><small>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</small><b>{d.getDate()}</b><i>{'•'.repeat(Math.min(3, n))}</i></button>
              })}
              <IconButton label="Later" onClick={() => go(off + 7)}><ChevronRight size={15} /></IconButton>
            </div>}
            <ul className="agenda">
              {events.filter((e) => e.allDay).map((e) => <li key={e.uid} className="allday">{e.title}</li>)}
              {timed.map((e, i) => {
                const live = e.start <= now && e.end > now
                const line = off === 0 && now < e.start && (i === 0 || timed[i - 1]!.start <= now)
                return (
                  <li key={e.uid} className={cx(e.end < now && 'past', live && 'live')}>
                    {line && <span className="nowline" role="img" aria-label={`Now, ${timeOf(now, clock24)}`} />}
                    <time>{timeOf(e.start, clock24)}</time>
                    <span><b>{e.title}</b><small>{live ? `Until ${timeOf(e.end, clock24)}` : `${Math.round((e.end - e.start) / 60e3)} min`}{e.location && <> <MapPin size={10} aria-hidden /> {e.location}</>}</small></span>
                    {e.url && /^https?:/.test(e.url) && <IconButton label={`Open ${e.title}`} onClick={() => platform.openUrl(e.url!)}><ArrowUpRight size={14} /></IconButton>}
                  </li>
                )
              })}
              {!loaded ? <li className="quiet">{feed.busy ? 'Looking further ahead' : 'This day has not been loaded.'}</li> : !events.length && <li className="quiet">Open water. Nothing planned{off === 0 ? ' today' : ''}.</li>}
            </ul>
          </div>
        )
      }}
    </FeedView>
  )
}

const TYPE: Record<string, ReactNode> = {
  push: <GitCommitHorizontal size={15} />, pr: <GitPullRequest size={15} />, review: <MessageSquare size={15} />, comment: <MessageSquare size={15} />, issue: <CircleDot size={15} />,
  release: <Tag size={15} />, star: <Star size={15} />, fork: <GitFork size={15} />, create: <Plus size={15} />,
}
export function GitHub() {
  const o = useOptions('github')
  const feed = useFeed('github')
  const now = useNow(60e3)
  const [tip, setTip] = useState<number | null>(null)
  return (
    <FeedView feed={feed} name="github" tab="connections" connect={{ title: 'See what you shipped', text: 'A username shows public activity. A token adds private work and your unread count.', button: 'Connect GitHub' }}>
      {(g) => {
        const max = Math.max(1, ...g.days.map((d) => d.count))
        const d = tip === null ? null : g.days[tip]!
        const sum = g.days.reduce((a, x) => a + x.count, 0)
        return (
          <div className="gh">
            {o.chart && <div className="gh-top">
              <div className="spark" role="group" aria-roledescription="chart" aria-label={`${g.partial ? 'At least ' : ''}${sum} events in 28 days. Arrow keys read each day.`} onPointerLeave={() => setTip(null)} {...chartKeys(g.days.length, tip, setTip)}>{g.days.map((x, i) => <span key={x.day} onPointerEnter={() => setTip(i)}><i style={{ height: `${Math.max(4, (x.count / max) * 100)}%`, opacity: x.count ? 1 : 0.3 }} /></span>)}</div>
              <small className="quiet" aria-live="polite">{d ? `${new Date(`${d.day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${d.count} event${d.count === 1 ? '' : 's'}` : <>{g.login}, {g.partial ? `the last ${sum} events GitHub shares` : 'last 28 days'}{g.unread !== null && <> · <button type="button" className="link" onClick={() => platform.openUrl('https://github.com/notifications')}>{g.unread}{g.unreadMore && '+'} unread</button></>}</>}</small>
            </div>}
            <ul className="rows">
              {g.items.map((i) => <li key={i.id}><button type="button" onClick={() => platform.openUrl(i.url)}><span className="glyph">{TYPE[i.type]}</span><span><b>{i.title}</b><small>{i.repo}</small></span><time>{ago(i.at, now)}</time></button></li>)}
              {!g.items.length && <li className="quiet">No recent activity.</li>}
            </ul>
          </div>
        )
      }}
    </FeedView>
  )
}

export function Inbox() {
  const feed = useFeed('mail')
  const now = useNow(60e3)
  return (
    <FeedView feed={feed} name="mail" tab="connections" supported={caps.gmail || isDemo} connect={{ title: 'Watch for replies', text: 'A read-only Gmail connection that looks for internship and application replies.', button: 'Set up Gmail' }} desktopNote="Gmail replies can be watched from the desktop app, with read-only access.">
      {(m) => (
        <ul className="rows mail">
          {m.map((x) => <li key={x.id} className={cx(x.unread && 'unread')}><button type="button" onClick={() => platform.openUrl(x.url)}><span className="avatar" aria-hidden>{x.from.replace(/["']/g, '').trim()[0]?.toUpperCase()}</span><span><b>{x.from}</b><em>{x.subject}</em><small>{x.snippet}</small></span><time>{ago(x.at, now)}</time></button></li>)}
          {!m.length && <li className="quiet">No replies match your search yet.</li>}
        </ul>
      )}
    </FeedView>
  )
}

const line = (v: number[], h: number) => v.map((y, i) => `${i ? 'L' : 'M'}${((60 - v.length + i) / 59) * 100},${h - Math.min(1, y) * h}`).join('')
export function Stats() {
  const feed = useFeed('stats')
  const hist = useLive((s) => s.history)
  return (
    <FeedView feed={feed} name="stats" tab="connections" supported={caps.stats || isDemo} connect={{ title: 'System stats', text: '', button: '' }} desktopNote="A browser cannot see your computer's processor or memory.">
      {(s) => (
        <div className="stats">
          {([['Processor', s.cpu, `${Math.round(s.cpu * 100)}%`, hist.cpu], ['Memory', s.memUsed / s.memTotal, `${bytes(s.memUsed)} of ${bytes(s.memTotal)}`, hist.mem]] as const).map(([name, v, text, h]) => (
            <div key={name} className="stat"><span><small>{name}</small><b>{text}</b></span>
              <svg viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={`${name} over the last two minutes, now ${Math.round(v * 100)}%`}><path d={`${line(h, 28)}L100,30L${((60 - h.length) / 59) * 100},30Z`} className="area" /><path d={line(h, 28)} className="line" vectorEffect="non-scaling-stroke" /></svg></div>
          ))}
          <div className="stat disk"><span><small>Disk</small><b>{bytes(s.diskTotal - s.diskUsed)} free</b></span><i className="meter"><i style={{ width: `${(s.diskUsed / s.diskTotal) * 100}%` }} /></i></div>
          <small className="quiet">Up {Math.floor(s.uptime / 86400) > 0 && `${Math.floor(s.uptime / 86400)}d `}{Math.floor((s.uptime % 86400) / 3600)}h. Pharos itself: {(s.self.cpu * 100).toFixed(1)}% and {bytes(s.self.mem)}</small>
        </div>
      )}
    </FeedView>
  )
}

export function Media() {
  const feed = useFeed('media')
  const { pending, trouble } = useSyncExternalStore(playback.subscribe, playback.get)
  if (!caps.nowPlaying && !isDemo) return <FeedView feed={feed} name="media" tab="" supported={false} connect={{ title: 'Now playing', text: '', button: '' }} desktopNote="The desktop app can show and control what is playing.">{() => null}</FeedView>
  if (feed.error && !(pending && feed.data)) return <div className="empty"><b>Now playing is not available</b><p>{feed.error}</p></div>
  const m = feed.data
  // Until the player has answered, the buttons wait and keep showing what is really going on.
  const key = (c: Command) => ({ onClick: () => void playback.press(c), 'aria-disabled': !!pending, 'aria-busy': pending === c, style: { opacity: pending ? 0.5 : 1, transition: 'background var(--t), color var(--t), opacity 0.15s 0.1s' } })
  return (
    <div className={cx('media', m?.playing && 'playing')}>
      <div className="disc" aria-hidden><i /></div>
      <div className="media-words"><b>{m?.title || 'Nothing playing'}</b>{trouble ? <small role="status">{trouble}</small> : <small>{m ? [m.artist, m.app].filter(Boolean).join(' · ') : 'Start something and it shows up here.'}</small>}</div>
      {m && <div className="btn-line"><IconButton label="Previous" {...key('previous')}><SkipBack size={16} /></IconButton><IconButton label={m.playing ? 'Pause' : 'Play'} className="main" {...key('toggle')}>{m.playing ? <Pause size={18} /> : <Play size={18} />}</IconButton><IconButton label="Next" {...key('next')}><SkipForward size={16} /></IconButton></div>}
    </div>
  )
}
