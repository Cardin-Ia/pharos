import { useEffect } from 'react'
import { SOURCES } from '../connect'
import { distinct, isCalendar, type Agenda } from '../connect/calendar'
import { plusDays } from '../core/numbers'
import { broughtBy, useBrought, useLinks } from '../store/links'
import { useLive, type Feed, type LiveState } from '../store/live'
import { allLinks, eventsElsewhere, loadLink } from './links'

const calendars = () => allLinks().filter((l) => l.on && isCalendar(SOURCES[l.source]))
const empty = useLive.getState().calendar
export let localCalendar = empty

/** Keep the file or older calendar link separate. Each refresh replaces only its own part. */
export function setCalendar(patch?: Partial<LiveState['calendar']>) {
  localCalendar = patch ? { ...localCalendar, ...patch } : empty
  publish()
}

/** Every reader of the live calendar, including a buddy in its own window, sees the same events. */
function publish() {
  const feed = localCalendar
  const others = calendars().map((l) => broughtBy(l.id) as Feed<Agenda>)
  const copies = others.flatMap((f) => f.data ? [f.data] : [])
  const busy = feed.busy || others.some((f) => f.busy)
  const error = feed.error || others.find((f) => f.error)?.error || null
  if (!copies.length) {
    useLive.setState({ calendar: others.length ? { ...feed, busy, error } : feed })
    return
  }
  const ranges = feed.data ? [...copies, feed.data] : copies
  const mine = feed.data?.events ?? []
  const events = distinct([...mine, ...eventsElsewhere()])
  const note = [feed.note, ...copies.map((c) => c.limit), error].filter(Boolean).join(' ')
  const from = Math.max(...ranges.map((r) => r.from))
  const to = Math.min(...ranges.map((r) => r.to))
  const at = Math.max(feed.at, ...others.map((f) => f.at))
  const okAt = Math.max(feed.okAt, ...others.map((f) => f.okAt))
  useLive.setState({ calendar: { at, okAt, busy, error: null, note, data: { from, to, events } } })
}
useLinks.subscribe(publish)
useBrought.subscribe((now, before) => {
  if (allLinks().some((l) => SOURCES[l.source]?.events && now[l.id] !== before[l.id])) publish()
})

/** A day beyond the current copy needs a wider read, including in a second tab. */
export function useCalendarDay(day: number) {
  const links = useLinks((s) => s.links)
  useEffect(() => {
    const read = () => {
      if (document.hidden) return
      for (const l of calendars()) {
        const d = broughtBy(l.id).data as Agenda | null
        const outside = !!d && (day < d.from || plusDays(day, 1) > d.to)
        void loadLink(l.id, outside, day)
      }
    }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [links, day])
}
