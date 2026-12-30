import { spanOf, type Goal } from '../core/goals'
import { archived, focusDays, taskDays, type Days, type Kept } from '../core/numbers'
import type { CalEvent, Notif } from '../core/types'

type Mail = Pick<Notif, 'read' | 'dismissedAt' | 'snoozedUntil'>
type Departure = Pick<CalEvent, 'title' | 'start' | 'allDay' | 'uid'>

// A recurring goal keeps its decoration after the period rolls over.
function reached(g: Goal, days: Days, now: number) {
  const totals = new Map<number, number>()
  const first = spanOf(g, g.since).from
  for (const [day, n] of days) {
    const at = new Date(day + 'T00:00').getTime()
    if (at > now || at < first) continue
    const period = spanOf(g, at).from
    totals.set(period, (totals.get(period) ?? 0) + n)
  }
  return [...totals.values()].some((n) => Math.round(n * 1000) / 1000 >= g.target)
}

export function harborOf(data: Kept, goals: Goal[], list: Mail[], events: Departure[], now: number) {
  const tasks = taskDays(data), focus = focusDays(data)
  const minutes = data.focusLog.reduce((n, f) => n + f.minutes, 0)
  const ships = data.tasks.filter((t) => t.done).length + archived(data).filter((d) => d.kind === 'task').length
  const flags = goals.filter((g) => reached(g, g.from === 'hand' ? new Map(Object.entries(g.days)) : g.from === 'tasks' ? tasks : focus, now)).length
  const mail = list.filter((n) => !n.read && !n.dismissedAt && (n.snoozedUntil ?? 0) <= now).length
  const departures = events.filter((e) => e.start > now).sort((a, b) => a.start - b.start)
  const stages = Array.from({ length: 5 }, (_, i) => Math.min(3, Math.floor((minutes / 25 + 4 - i) / 5)))
  return { minutes, ships, flags, mail, departures, stages }
}
