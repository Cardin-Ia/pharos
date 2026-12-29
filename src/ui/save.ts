import type { Capture } from '../core/capture'
import { ringsAnyway } from '../core/notify'
import { repeatAt } from '../core/repeat'
import { dueWordsAt } from '../core/when'
import { useData } from '../store/data'
import { settings } from '../store/settings'
import { toast } from '../store/ui'
import { leadText, remindBefore } from './remind'

export const when = (t: number, allDay?: boolean) => dueWordsAt(t, Date.now(), { h24: settings().clock24, allDay })
/** Said whenever something is set for a quiet moment, so nobody has to wonder. */
const rings = (t: number) => { const s = ringsAnyway(t, settings()); return s && ` ${s}` }

/** Something with a date that a reminder can go by. */
export interface Dated { kind: 'task' | 'deadline'; id: string; title: string; at: number }
/** What "before the essay is due" can mean, best match first. Without words it is anything still ahead, soonest first. */
export function datedLike(words: string, now = Date.now()): Dated[] {
  const d = useData.getState()
  const all: Dated[] = [
    ...d.tasks.filter((t) => !t.done && t.due && t.due > now).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, at: t.due! })),
    ...d.deadlines.filter((x) => !x.doneAt && x.at > now).map((x) => ({ kind: 'deadline' as const, id: x.id, title: x.title, at: x.at })),
  ].sort((a, b) => a.at - b.at)
  const want = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1)
  if (!want.length) return all.slice(0, 5)
  const score = (t: string) => want.filter((w) => t.toLowerCase().includes(w)).length
  const best = Math.max(0, ...all.map((x) => score(x.title)))
  return best ? all.filter((x) => score(x.title) === best).slice(0, 5) : []
}

export function saveCapture(c: Exclude<Capture, { kind: 'before' }>) {
  const d = useData.getState()
  switch (c.kind) {
    case 'task': { const id = d.addTask(c.title, c.due, c.dueDay); if (!(c.remind && c.due && remindBefore({ kind: 'task', id, title: c.title, at: c.due }, c.remind))) toast(c.due ? `Task added, due ${when(c.due, c.dueDay)}` : 'Task added', 'good'); break }
    case 'note': d.addNote(c.text); toast('Note saved', 'good'); break
    case 'reminder': d.addReminder({ title: c.title, at: c.at, priority: c.priority, ...(c.repeat && { repeat: c.repeat }) }); toast(`Will remind you ${c.repeat ? `${repeatAt(c.repeat, c.at, settings().clock24)}, first ${when(c.at)}` : when(c.at)}.${rings(c.at)}`, 'good'); break
    case 'deadline': { const id = d.addDeadline({ title: c.title, at: c.at }); if (!(c.remind && remindBefore({ kind: 'deadline', id, title: c.title, at: c.at }, c.remind))) toast(`Deadline set ${when(c.at)}`, 'good'); break }
    case 'timer': d.startTimer(c.minutes, c.work ? 'work' : 'timer', c.label); toast(`${c.minutes} minute ${c.work ? 'focus block' : 'timer'} started.${rings(Date.now() + c.minutes * 60e3)}`, 'good')
  }
}
const ahead = (ms?: number) => (ms ? `, and remind you ${leadText(ms)}` : '')
export function describe(c: Capture): string {
  switch (c.kind) {
    case 'task': return `Add task: ${c.title}${c.due ? `, due ${when(c.due, c.dueDay)}` : ''}${ahead(c.remind)}`
    case 'note': return `Save note: ${c.text}`
    case 'reminder': return `Remind me: ${c.title}, ${c.repeat ? `${repeatAt(c.repeat, c.at, settings().clock24)}, first ${when(c.at)}` : when(c.at)}`
    case 'deadline': return `Deadline: ${c.title}, ${when(c.at)}${ahead(c.remind)}`
    case 'timer': return `Start ${c.minutes} minutes${c.work ? ' of focus' : ''}${c.label ? ` for ${c.label}` : ''}`
    case 'before': return `Remind me ${leadText(c.ms)} ${c.words || 'it'} is due`
  }
}
