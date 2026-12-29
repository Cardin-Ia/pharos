import type { Deadline, Notif, Priority, Reminder, Task } from '../core/types'
import { mix } from '../theme/mix'

/** What the lamp says: the most urgent thing that is open, and what that is in one sentence. */
export interface Light { priority: Priority; text: string }

const DAY = 86400e3
const ORDER: Priority[] = ['urgent', 'high', 'normal', 'low']
export const COLOR_NAME: Record<Priority, string> = { urgent: 'Red', high: 'Orange', normal: 'Blue', low: 'Green' }
/** Calm versions of the colors that lights at sea have. */
const HUE: Record<Priority, string> = { urgent: '#ff5248', high: '#ff7e30', normal: '#76b4ff', low: '#86dfa6' }
const KIND: Record<Priority, string> = { urgent: 'urgent signal', high: 'important signal', normal: 'new signal', low: 'small signal' }
export const OWN_LIGHT = 'Nothing is waiting, so the light has its usual color.'

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

/** The end of the day a task is due, when it was given a day and no time. */
const dueEnd = (t: Pick<Task, 'due' | 'dueDay'>) => (t.dueDay ? new Date(t.due!).setHours(24, 0, 0, 0) : t.due!)
/** Too late, and not so long ago that the lists have dropped it too. */
const late = (at: number, now: number) => at <= now && now - at < DAY

export function lightOf(s: { list: Notif[]; deadlines: Deadline[]; reminders: Reminder[]; tasks: Task[]; /** Do not disturb or quiet hours. */ quiet: boolean }, now: number): Light | null {
  const deadlines = s.deadlines.filter((d) => !d.doneAt && late(d.at, now))
  const tasks = s.tasks.filter((t) => !t.done && t.due && late(dueEnd(t), now))
  /** One that goes by a finished thing has nothing left to say. */
  const over = (r: Reminder) => !!r.before && (r.before.kind === 'task' ? s.tasks.some((t) => t.id === r.before!.id && t.done) : s.deadlines.some((d) => d.id === r.before!.id && d.doneAt))
  const reminders = s.reminders.filter((r) => !r.firedAt && late(r.at, now) && !over(r))
  const counted = new Set([...deadlines, ...tasks, ...reminders].map((x) => x.id))
  // A signal about something that is counted already would make two out of one thing. What quiet holds back stays quiet here too.
  const signals = s.list.filter((n) => !n.read && !n.dismissedAt && !(n.snoozedUntil && n.snoozedUntil > now) && n.held !== 'muted' && !(s.quiet && (n.held === 'dnd' || n.held === 'quiet')) && !(n.about && counted.has(n.about.id)))
  const has = (p: Priority) => signals.filter((n) => n.priority === p).length
  for (const p of ORDER) {
    const parts = [
      ...(has(p) ? [count(has(p), KIND[p])] : []),
      ...(p === 'urgent' && deadlines.length ? [count(deadlines.length, 'overdue deadline')] : []),
      ...(p === 'high' && reminders.length ? [count(reminders.length, 'overdue reminder')] : []),
      ...(p === 'high' && tasks.length ? [count(tasks.length, 'overdue task')] : []),
    ]
    if (parts.length) return { priority: p, text: `${COLOR_NAME[p]}: ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}` }
  }
  return null
}

/** The lamp's color for this priority. A little of the theme's own lamp stays in it, so it still belongs there. */
export const lampHue = (own: string, p: Priority | null | undefined) => (p ? mix(HUE[p], own, 0.1) : own)
