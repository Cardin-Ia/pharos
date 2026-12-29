import { useEffect, useMemo } from 'react'
import { SOURCES } from '../connect'
import { isCalendar } from '../connect/calendar'
import { plusDays } from '../core/numbers'
import type { CalEvent } from '../core/types'
import { useCalendarDay } from '../engine/calendars'
import { alsoDated, classEvents } from '../engine/everyday'
import { reachTo, useFeed } from '../engine/feeds'
import { eventsElsewhere } from '../engine/links'
import { useData } from '../store/data'
import { useBrought, useLinks } from '../store/links'
import type { CalendarData } from '../store/live'
import { useThings } from '../store/things'
import { useNow } from '../ui/kit'
import { buildDay, type Day } from './day'
import { usePlans } from './plan'

export type Gap = 'loading' | 'missing' | null
/** Everything a day is made of, and a way to put any day together from it. */
export function useDays(looking = 0) {
  const now = useNow(20e3)
  const minute = Math.floor(now / 60e3)
  const feed = useFeed('calendar')
  const cal = feed.data as CalendarData | null
  const { tasks, deadlines, reminders, focusLog, timer } = useData()
  const plans = usePlans((s) => s.plans)
  const classes = useThings((s) => s.classes), jobs = useThings((s) => s.jobs)
  const brought = useBrought(), links = useLinks((s) => s.links)
  useCalendarDay(looking || plusDays(now, 0))
  // The same for a calendar from a file or a link.
  useEffect(() => { if (looking) reachTo(looking) }, [looking])
  const of = useMemo(() => {
    const mine = cal?.events ?? []
    const known: CalEvent[] = [...mine, ...eventsElsewhere(mine)]
    const dates = alsoDated().map((d) => ({ id: d.id, title: d.title, at: d.at, from: d.from, of: d.of, url: d.url, day: 'day' in d }))
    const kept = new Map<number, Day>()
    return (day: number) => {
      const key = plusDays(day, 0)
      let d = kept.get(key)
      if (!d) kept.set(key, d = buildDay({ day, now, events: [...known, ...classEvents(key, known, 1)], tasks, deadlines, dates, reminders, focusLog, plans, timer }))
      return d
    }
    // The rest is read through the engine, and is new when one of these is. A day is put together again once a minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minute, cal, tasks, deadlines, reminders, focusLog, timer, plans, classes, jobs, brought, links])
  /** Whether the calendar knows this day. */
  const knows = (day: number) => !!cal && plusDays(day, 0) >= cal.from && plusDays(day, 1) <= cal.to
  /** Why a day may have more in it than shows here. Null when all of it is known, or when there is no calendar. */
  const gap = (day: number): Gap => (knows(day) || (!cal && !feed.error && !(feed.busy && links.some((l) => l.on && isCalendar(SOURCES[l.source])))) ? null : feed.busy ? 'loading' : 'missing')
  return { now, of, feed, knows, gap }
}
