import { dayKey, focusDays, plusDays, sumDays, taskDays, weekStartOf, type Days, type Kept } from './numbers'

export type GoalFrom = 'hand' | 'focus' | 'tasks'
export type GoalSpan = 'ever' | 'day' | 'week' | 'month'
export interface Goal { id: string; title: string; target: number; unit?: string; from: GoalFrom; span: GoalSpan; /** Counted from this day on. */ since: number; /** To be reached by this day. Only for one that does not start over. */ by?: string; /** How much one press adds. */ step: number; /** What was added by hand, per day. */ days: Record<string, number> }

export const GOAL_FROM: Record<GoalFrom, string> = { hand: 'I add it myself', focus: 'Focus minutes', tasks: 'Tasks I finish' }
export const GOAL_SPAN: Record<GoalSpan, string> = { ever: 'Once', day: 'Every day', week: 'Every week', month: 'Every month' }
export const unitOf = (g: Pick<Goal, 'from' | 'unit'>) => (g.from === 'focus' ? 'min' : g.from === 'tasks' ? 'tasks' : (g.unit ?? ''))

/** The stretch of time that counts right now. */
export function spanOf(g: Pick<Goal, 'span' | 'since'>, now: number): { from: number; to: number } {
  const d = new Date(now)
  const start = g.span === 'day' ? plusDays(now, 0) : g.span === 'week' ? weekStartOf(now) : g.span === 'month' ? new Date(d.getFullYear(), d.getMonth(), 1).getTime() : 0
  const to = g.span === 'day' ? plusDays(now, 1) : g.span === 'week' ? plusDays(start, 7) : g.span === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() : Infinity
  // One that starts over counts its whole first stretch, or a goal made on a Friday could never show the week.
  return { from: g.span === 'ever' ? plusDays(g.since, 0) : start, to }
}

export interface Standing { n: number; part: number; done: boolean; /** How much a day it takes to get there in time. */ perDay?: number; daysLeft?: number }
export function standing(g: Goal, k: Kept, now: number): Standing {
  const { from, to } = spanOf(g, now)
  const days: Days = g.from === 'focus' ? focusDays(k) : g.from === 'tasks' ? taskDays(k) : new Map(Object.entries(g.days))
  // By hand it can also be taken back, so everything since the start counts, whatever day it was put down for.
  const n = Math.max(0, tidy(g.from === 'hand' && g.span === 'ever' ? [...days.values()].reduce((a, b) => a + b, 0) : sumDays(days, from, Math.min(to, plusDays(now, 1)))))
  const end = g.span === 'ever' ? (g.by ? plusDays(new Date(`${g.by}T12:00`).getTime(), 1) : undefined) : to
  const daysLeft = end === undefined ? undefined : Math.max(0, Math.round((end - plusDays(now, 0)) / 86400e3))
  const left = g.target - n
  return { n, part: Math.min(1, n / g.target), done: left <= 0, ...(daysLeft !== undefined && { daysLeft, ...(left > 0 && daysLeft > 0 && { perDay: left / daysLeft }) }) }
}
const tidy = (n: number) => Math.round(n * 1000) / 1000

/** Adds to what was put down for a day. */
export const addTo = (g: Goal, n: number, now: number): Goal => { const k = dayKey(now); const v = tidy((g.days[k] ?? 0) + n); const { [k]: _, ...rest } = g.days; return { ...g, days: v ? { ...rest, [k]: v } : rest } }
