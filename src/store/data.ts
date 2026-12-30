import type { CloudUse } from '../core/tokens/cloud'
import type { Deadline, DoneEntry, Note, Reminder, Task } from '../core/types'
import type { UsageBucket } from '../core/tokens/types'
import { saved, uid } from './persist'

export interface Timer {
  id?: string
  kind: 'work' | 'break' | 'timer'
  label?: string
  total: number
  /** Set while running. */
  endsAt?: number
  /** Set while paused. */
  left?: number
}
export interface FocusEntry { at: number; minutes: number; label?: string }

export interface DataState {
  tasks: Task[]
  deadlines: Deadline[]
  notes: Note[]
  reminders: Reminder[]
  focusLog: FocusEntry[]
  /** Finished things that were cleared away. What is still on the lists is not in here. */
  doneLog: DoneEntry[]
  timer: Timer | null
  addTask: (title: string, due?: number, dueDay?: boolean) => string
  toggleTask: (id: string) => boolean
  editTask: (id: string, patch: Partial<Task>) => void
  removeTask: (id: string) => void
  clearDone: () => void
  addDeadline: (d: Omit<Deadline, 'id' | 'createdAt'>) => string
  editDeadline: (id: string, patch: Partial<Deadline>) => void
  removeDeadline: (id: string) => void
  /** Marks it as handed in, or takes that back. Gives the new state. */
  toggleDeadline: (id: string) => boolean
  addNote: (text?: string) => string
  editNote: (id: string, patch: Partial<Note>) => void
  removeNote: (id: string) => void
  addReminder: (r: Omit<Reminder, 'id'>) => void
  editReminder: (id: string, patch: Partial<Reminder>) => void
  removeReminder: (id: string) => void
  startTimer: (minutes: number, kind?: Timer['kind'], label?: string) => void
  pauseTimer: () => void
  resumeTimer: () => void
  stopTimer: () => void
}

export interface Bulk {
  /** Text of an .ics file added by hand. */
  icsFile: { name: string; text: string } | null
  /** Usage read from log files added by hand, for the browser version. */
  imported: { buckets: UsageBucket[]; files: number; at: number; /** Grok files without their session's summary. */ looseGrok?: number } | null
  /** Use of cloud sessions, one entry each. Counted on top of the rest. */
  cloud?: CloudUse[]
}
/** Big things that rarely change, saved apart so that ticking off a task does not write megabytes. */
export const useBulk = saved<Bulk>('bulk', () => ({ icsFile: null, imported: null }))

const doneTask = (t: Task): DoneEntry => ({ id: t.id, kind: 'task', title: t.title, at: t.doneAt!, ...(t.due && { due: t.due }) })
const kept = (s: DataState, more: DoneEntry[]) => (more.length ? { doneLog: [...(s.doneLog ?? []), ...more].slice(-5000) } : {})
/** A reminder that goes by something that is gone has nothing to go by. */
/** Moves the reminders along with the date they go by. One that already rang rings again when there is time for it. */
const follow = (all: Reminder[], id: string, due: number | undefined, now: number) => all.some((r) => r.before?.id === id)
  ? all.flatMap((r) => (r.before?.id !== id ? r : due ? { ...r, at: due - r.before.ms, firedAt: due - r.before.ms > now ? undefined : r.firedAt } : [])).sort((a, b) => a.at - b.at) : all
const loose = (all: Reminder[], id: string) => all.filter((r) => r.before?.id !== id)

export const useData = saved<DataState>('data', (set, get) => ({
  tasks: [], deadlines: [], notes: [], reminders: [], focusLog: [], doneLog: [], timer: null,
  addTask: (title, due, dueDay) => { const t = { id: uid(), title, done: false, createdAt: Date.now(), due, ...(due && dueDay && { dueDay }) }; set((s) => ({ tasks: [t, ...s.tasks] })); return t.id },
  toggleTask: (id) => {
    const done = !get().tasks.find((t) => t.id === id)?.done
    const now = Date.now()
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, done, doneAt: done ? now : undefined } : t)) }))
    return done
  },
  editTask: (id, patch) => { const now = Date.now(); set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)), ...('due' in patch && { reminders: follow(s.reminders, id, patch.due, now) }) })) },
  removeTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id), reminders: loose(s.reminders, id), ...kept(s, s.tasks.filter((t) => t.id === id && t.done && t.doneAt).map(doneTask)) })),
  clearDone: () => set((s) => { const gone = s.tasks.filter((t) => t.done); return { tasks: s.tasks.filter((t) => !t.done), reminders: s.reminders.filter((r) => !gone.some((t) => t.id === r.before?.id)), ...kept(s, gone.filter((t) => t.doneAt).map(doneTask)) } }),
  addDeadline: (d) => { const x = { ...d, id: uid(), createdAt: Date.now() }; set((s) => ({ deadlines: [...s.deadlines, x].sort((a, b) => a.at - b.at) })); return x.id },
  editDeadline: (id, patch) => { const now = Date.now(); set((s) => ({ deadlines: s.deadlines.map((d) => (d.id === id ? { ...d, ...patch } : d)).sort((a, b) => a.at - b.at), ...('at' in patch && { reminders: follow(s.reminders, id, patch.at, now) }) })) },
  removeDeadline: (id) => set((s) => ({ deadlines: s.deadlines.filter((d) => d.id !== id), reminders: loose(s.reminders, id), ...kept(s, s.deadlines.filter((d) => d.id === id && d.doneAt).map((d) => ({ id: d.id, kind: 'deadline', title: d.title, at: d.doneAt!, due: d.at }))) })),
  toggleDeadline: (id) => {
    const doneAt = get().deadlines.find((d) => d.id === id)?.doneAt ? undefined : Date.now()
    set((s) => ({ deadlines: s.deadlines.map((d) => (d.id === id ? { ...d, doneAt } : d)) }))
    return !!doneAt
  },
  addNote: (text = '') => {
    const id = uid()
    const now = Date.now()
    set((s) => ({ notes: [{ id, text, updatedAt: now, tint: s.notes.length % 6 }, ...s.notes] }))
    return id
  },
  editNote: (id, patch) => { const now = Date.now(); set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: now } : n)) })) },
  removeNote: (id) => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
  addReminder: (r) => { const x = { ...r, id: uid() }; set((s) => ({ reminders: [...s.reminders, x].sort((a, b) => a.at - b.at) })) },
  editReminder: (id, patch) => set((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)).sort((a, b) => a.at - b.at) })),
  removeReminder: (id) => set((s) => ({ reminders: s.reminders.filter((r) => r.id !== id) })),
  startTimer: (minutes, kind = 'timer', label) => set({ timer: { id: uid(), kind, label, total: minutes * 60e3, endsAt: Date.now() + minutes * 60e3 } }),
  pauseTimer: () => { const now = Date.now(); const id = get().timer?.id; set((s) => (s.timer?.endsAt && s.timer.id === id ? { timer: { ...s.timer, left: Math.max(0, s.timer.endsAt - now), endsAt: undefined } } : {})) },
  resumeTimer: () => { const now = Date.now(); const id = get().timer?.id; set((s) => (s.timer?.left && s.timer.id === id ? { timer: { ...s.timer, endsAt: now + s.timer.left, left: undefined } } : {})) },
  // Only the timer that was on screen: another window may have started a new one since.
  stopTimer: () => { const id = get().timer?.id; set((s) => (s.timer?.id === id ? { timer: null } : {})) },
}))
