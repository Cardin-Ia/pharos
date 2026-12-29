import { plusDays } from '../core/numbers'
import type { Task } from '../core/types'
import { dueWordsAt } from '../core/when'
import { useData } from '../store/data'
import { settings } from '../store/settings'
import { cheer, toast } from '../store/ui'
import { saveCapture } from '../ui/save'
import type { Add, Row } from './day'
import { addPlan, dropPlan, movePlan, returnPlan, usePlans } from './plan'

/** What can be done from a day. Everything that moves something offers the way back. */
const words = (at: number, allDay = false) => dueWordsAt(at, Date.now(), { h24: settings().clock24, allDay })
const back = (run: () => void) => ({ label: 'Undo', run })

export function tick(id: string) {
  const d = useData.getState()
  if (d.toggleTask(id)) cheer()
}
export function handIn(id: string, title: string) {
  const d = useData.getState()
  if (d.toggleDeadline(id)) { cheer(); toast(`"${title}" is handed in.`, 'good', back(() => { d.toggleDeadline(id) })) }
}

type Thing = Pick<Row, 'kind' | 'id' | 'title'>
/** Which ones can be given another time from here. Deadlines and events are not ours to move. */
export const movable = (r: Pick<Row, 'kind' | 'repeats' | 'done'>) => !r.done && !r.repeats && (r.kind === 'task' || r.kind === 'plan' || r.kind === 'reminder')

/** Gives something a time, or another day when it has none. */
export function moveTo(x: Thing, at: number, allDay = false) {
  const d = useData.getState()
  if (x.kind === 'task') {
    const old = d.tasks.find((t) => t.id === x.id)
    if (!old) return
    d.editTask(x.id, { due: at, dueDay: allDay || undefined })
    toast(`"${x.title}" is ${words(at, allDay)}.`, 'good', back(() => d.editTask(x.id, { due: old.due, dueDay: old.dueDay })))
  } else if (x.kind === 'plan') {
    const old = usePlans.getState().plans.find((p) => p.id === x.id)
    if (!old) return
    movePlan(x.id, at)
    toast(`Focus is planned ${words(at)}.`, 'good', back(() => movePlan(x.id, old.at)))
  } else if (x.kind === 'reminder') {
    const old = d.reminders.find((r) => r.id === x.id)
    if (!old) return
    d.editReminder(x.id, { at, firedAt: undefined })
    toast(`Will remind you ${words(at)}.`, 'good', back(() => d.editReminder(x.id, { at: old.at, firedAt: old.firedAt })))
  }
}
export const noTime = (t: Pick<Task, 'id' | 'title'>, day: number) => moveTo({ kind: 'task', id: t.id, title: t.title }, plusDays(day, 0), true)

/** Everything from the days before goes to one day at once, and back at once. */
export function carry(left: Row[], day: number) {
  const d = useData.getState()
  const tasks = left.filter((r) => r.kind === 'task').flatMap((r) => d.tasks.find((t) => t.id === r.id) ?? [])
  if (!tasks.length) return
  const to = plusDays(day, 0)
  for (const t of tasks) d.editTask(t.id, { due: to, dueDay: true })
  toast(`${tasks.length} task${tasks.length === 1 ? ' is' : 's are'} for ${words(to, true).replace(/^on /, '')} now.`, 'good', back(() => { for (const t of tasks) d.editTask(t.id, { due: t.due, dueDay: t.dueDay }) }))
}

export function focusOn(minutes: number, label?: string): boolean {
  const d = useData.getState()
  if (d.timer) { toast('A timer is already on. Stop that one first.', 'bad'); return false }
  d.startTimer(minutes, 'work', label)
  toast(`${minutes} minutes of focus${label ? ` on ${label}` : ''}`, 'good')
  return true
}
export function startPlan(id: string) {
  const p = usePlans.getState().plans.find((x) => x.id === id)
  if (p && focusOn(p.minutes, p.label)) dropPlan(id)
}
export function forgetPlan(id: string) {
  const p = usePlans.getState().plans.find((x) => x.id === id)
  if (!p) return
  dropPlan(id)
  toast('Taken off the plan.', 'info', back(() => returnPlan(p)))
}
export function planFocus(at: number, o: { minutes?: number; label?: string; task?: string } = {}) {
  const p = addPlan(at, o)
  toast(`${p.minutes} minutes of focus planned ${words(at)}.`, 'good', back(() => dropPlan(p.id)))
}
export function dropReminder(id: string) {
  const d = useData.getState()
  const r = d.reminders.find((x) => x.id === id)
  if (!r) return
  d.removeReminder(id)
  toast('Reminder taken away.', 'info', back(() => useData.setState((s) => (s.reminders.some((x) => x.id === id) ? {} : { reminders: [...s.reminders, r].sort((a, b) => a.at - b.at) }))))
}
export function add(a: Add) { if (a.kind === 'plan') planFocus(a.at, a); else saveCapture(a) }
