import { useData } from '../store/data'
import { useFeed } from '../engine/feeds'
import { timeOf, useNow } from '../ui/kit'
import { useSettings } from '../store/settings'

const DAY = 86400e3
/** The nearest things ahead: today's events, dated tasks and deadlines, soonest first. */
export function useNext(count = 3) {
  const { deadlines, tasks, timer } = useData()
  const cal = useFeed('calendar')
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(1000)
  const left = (t: number) => { const m = Math.round((t - now) / 60e3); return m < 1 ? 'now' : m < 90 ? `in ${m} min` : t - now < DAY && new Date(t).getDate() === new Date(now).getDate() ? `at ${timeOf(t, h24)}` : t - now < 6 * DAY ? `${new Date(t).toLocaleDateString(undefined, { weekday: 'long' })} ${timeOf(t, h24)}` : `in ${Math.round((t - now) / DAY)} days` }
  const list = [
    ...(cal.data?.events ?? []).filter((e) => !e.allDay && e.end > now && e.start < now + 2 * DAY).map((e) => ({ id: e.uid, title: e.title, at: e.start, kind: 'event' as const, live: e.start <= now })),
    ...deadlines.filter((d) => !d.doneAt && d.at > now).map((d) => ({ id: d.id, title: d.title, at: d.at, kind: 'deadline' as const, live: false })),
    ...tasks.filter((t) => !t.done && t.due && t.due > now).map((t) => ({ id: t.id, title: t.title, at: t.due!, kind: 'task' as const, live: false })),
  ].sort((a, b) => a.at - b.at).slice(0, count).map((x) => ({ ...x, when: x.live ? 'on now' : left(x.at) }))
  const ms = timer ? (timer.endsAt ? Math.max(0, timer.endsAt - now) : (timer.left ?? 0)) : 0
  const clock = `${Math.floor(ms / 60e3)}:${String(Math.floor((ms % 60e3) / 1000)).padStart(2, '0')}`
  return { now, list, open: tasks.filter((t) => !t.done).length, timer: timer && { ...timer, text: clock, part: 1 - ms / timer.total, running: !!timer.endsAt } }
}
