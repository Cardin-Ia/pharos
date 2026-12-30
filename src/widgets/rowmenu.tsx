import { AlarmClock, CalendarClock, Check, ExternalLink, Link as LinkIcon, ListPlus, Pencil, RotateCcw, Timer, Trash2 } from 'lucide-react'
import { dayKey, plusDays } from '../core/numbers'
import type { Deadline, Reminder } from '../core/types'
import { platform } from '../platform'
import { useData, type DataState } from '../store/data'
import { cheer, toast } from '../store/ui'
import { focusOn, noTime } from '../today/do'
import type { MenuItem } from '../ui/kit'
import { copy } from './more/views/bits'

type Items = (MenuItem | 'line')[]
/** Deletes something and offers the way back: it returns as it was, with the reminders that went by it. */
export function takeAway<K extends 'tasks' | 'deadlines' | 'notes'>(where: K, x: DataState[K][number], remove: (id: string) => void) {
  const bells = useData.getState().reminders.filter((r) => r.before?.id === x.id)
  remove(x.id)
  const name = 'title' in x ? x.title : x.text.trim().split('\n')[0]!.slice(0, 40) || 'Empty note'
  toast(`"${name}" deleted.`, 'info', { label: 'Undo', run: () => useData.setState((s) => {
    const list = s[where] as (typeof x)[]
    return {
      ...(!list.some((o) => o.id === x.id) && { [where]: [x, ...list].sort((a, b) => ('at' in a && 'at' in b ? a.at - b.at : 0)) }),
      reminders: [...s.reminders, ...bells.filter((r) => !s.reminders.some((o) => o.id === r.id))].sort((a, b) => a.at - b.at), doneLog: (s.doneLog ?? []).filter((d) => d.id !== x.id),
    } as Partial<DataState>
  }) })
}

/** Several places in one menu, each on a line of its own. */
export type Moves = [name: string, run: () => void][]
const toLines = (moves: Moves = []): Items => (moves.length ? ['line', ...moves.map(([n, run]) => ({ label: `Move to ${n}`, run }))] : [])
export const changeLine = (run: () => void, label = 'Change it'): MenuItem => ({ label, icon: <Pencil size={16} />, run })
export const removeLine = (run: () => void, label = 'Remove'): MenuItem => ({ label, icon: <Trash2 size={16} />, danger: true, run })

/** The same for a task wherever it stands. */
export function taskMenu(id: string, o: { change?: () => void; moves?: Moves; remove?: () => void } = {}): Items {
  const t = useData.getState().tasks.find((x) => x.id === id), now = Date.now()
  if (!t) return []
  const tick = () => { const d = useData.getState(); if (d.toggleTask(id)) cheer() }
  const on = t.due ? dayKey(t.due) : ''
  return [
    { label: t.done ? 'Not done yet' : 'Done', icon: t.done ? <RotateCcw size={16} /> : <Check size={16} />, run: tick },
    ...(t.done ? [] : [
      { label: 'Focus on it for 25 minutes', icon: <Timer size={16} />, run: () => { focusOn(25, t.title) } },
      ...(on === dayKey(now) ? [] : [{ label: 'Do it today', icon: <CalendarClock size={16} />, run: () => noTime(t, now) }]),
      ...(on === dayKey(plusDays(now, 1)) ? [] : [{ label: 'Do it tomorrow', icon: <CalendarClock size={16} />, run: () => noTime(t, plusDays(now, 1)) }]),
    ]),
    ...(o.change ? [changeLine(o.change)] : []),
    ...toLines(o.moves), 'line',
    removeLine(o.remove ?? (() => takeAway('tasks', t, useData.getState().removeTask))),
  ]
}
export const deadlineMenu = (x: Deadline, change: () => void): Items => {
  const d = useData.getState(), turn = () => d.toggleDeadline(x.id)
  return [
    { label: 'Handed in', icon: <Check size={16} />, run: () => { turn(); cheer(); toast(`"${x.title}" is handed in.`, 'good', { label: 'Undo', run: () => { turn() } }) } },
    { label: 'Focus on it for 25 minutes', icon: <Timer size={16} />, run: () => { focusOn(25, x.title) } },
    changeLine(change), 'line', removeLine(() => takeAway('deadlines', x, d.removeDeadline)),
  ]
}
export function reminderMenu(r: Reminder, remove: () => void): Items {
  const to = (at: number) => () => { const { editReminder } = useData.getState(); editReminder(r.id, { at }); toast(`"${r.title}" rings later.`, 'good', { label: 'Undo', run: () => editReminder(r.id, { at: r.at }) }) }
  const day = new Date(r.at); day.setDate(day.getDate() + 1)
  const own = !r.before && !r.repeat, icon = <AlarmClock size={16} />
  return [...(own ? [{ label: 'In 10 minutes', icon, run: to(Date.now() + 600e3) }, { label: 'In 1 hour', icon, run: to(Date.now() + 3600e3) }, { label: 'Same time tomorrow', icon, run: to(Math.max(day.getTime(), Date.now() + 60e3)) }, 'line' as const] : []), removeLine(remove)]
}
/** For something that lies on the web, like a message, an article or an assignment. */
export function webMenu(x: { title: string; url?: string; due?: number }): Items {
  const { url } = x
  return [
    ...(url ? [{ label: 'Open', icon: <ExternalLink size={16} />, run: () => void platform.openUrl(url) }, { label: 'Copy the link', icon: <LinkIcon size={16} />, run: () => void copy(url, 'Link copied') }] : []),
    { label: 'Make it a task', icon: <ListPlus size={16} />, run: () => { const d = useData.getState(), id = d.addTask(x.title.slice(0, 300), x.due); toast('Task added.', 'good', { label: 'Undo', run: () => d.removeTask(id) }) } },
  ]
}
