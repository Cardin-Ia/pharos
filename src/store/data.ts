import type { Deadline, Note, Reminder, Task } from '../core/types'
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
  timer: Timer | null
  addTask: (title: string, due?: number, dueDay?: boolean) => void
  toggleTask: (id: string) => boolean
  editTask: (id: string, patch: Partial<Task>) => void
  removeTask: (id: string) => void
  clearDone: () => void
  addDeadline: (d: Omit<Deadline, 'id' | 'createdAt'>) => void
  editDeadline: (id: string, patch: Partial<Deadline>) => void
  removeDeadline: (id: string) => void
  addNote: (text?: string) => string
  editNote: (id: string, patch: Partial<Note>) => void
  removeNote: (id: string) => void
  addReminder: (r: Omit<Reminder, 'id'>) => void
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
}
/** Big things that rarely change, saved apart so that ticking off a task does not write megabytes. */
export const useBulk = saved<Bulk>('bulk', () => ({ icsFile: null, imported: null }))

export const useData = saved<DataState>('data', (set, get) => ({
  tasks: [], deadlines: [], notes: [], reminders: [], focusLog: [], timer: null,
  addTask: (title, due, dueDay) => { const t = { id: uid(), title, done: false, createdAt: Date.now(), due, ...(due && dueDay && { dueDay }) }; set((s) => ({ tasks: [t, ...s.tasks] })) },
  toggleTask: (id) => {
    const done = !get().tasks.find((t) => t.id === id)?.done
    const now = Date.now()
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, done, doneAt: done ? now : undefined } : t)) }))
    return done
  },
  editTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
  removeTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
  clearDone: () => set((s) => ({ tasks: s.tasks.filter((t) => !t.done) })),
  addDeadline: (d) => { const x = { ...d, id: uid(), createdAt: Date.now() }; set((s) => ({ deadlines: [...s.deadlines, x].sort((a, b) => a.at - b.at) })) },
  editDeadline: (id, patch) => set((s) => ({ deadlines: s.deadlines.map((d) => (d.id === id ? { ...d, ...patch } : d)).sort((a, b) => a.at - b.at) })),
  removeDeadline: (id) => set((s) => ({ deadlines: s.deadlines.filter((d) => d.id !== id) })),
  addNote: (text = '') => {
    const id = uid()
    const now = Date.now()
    set((s) => ({ notes: [{ id, text, updatedAt: now, tint: s.notes.length % 6 }, ...s.notes] }))
    return id
  },
  editNote: (id, patch) => { const now = Date.now(); set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: now } : n)) })) },
  removeNote: (id) => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),
  addReminder: (r) => { const x = { ...r, id: uid() }; set((s) => ({ reminders: [...s.reminders, x].sort((a, b) => a.at - b.at) })) },
  removeReminder: (id) => set((s) => ({ reminders: s.reminders.filter((r) => r.id !== id) })),
  startTimer: (minutes, kind = 'timer', label) => set({ timer: { id: uid(), kind, label, total: minutes * 60e3, endsAt: Date.now() + minutes * 60e3 } }),
  pauseTimer: () => { const now = Date.now(); const id = get().timer?.id; set((s) => (s.timer?.endsAt && s.timer.id === id ? { timer: { ...s.timer, left: Math.max(0, s.timer.endsAt - now), endsAt: undefined } } : {})) },
  resumeTimer: () => { const now = Date.now(); const id = get().timer?.id; set((s) => (s.timer?.left && s.timer.id === id ? { timer: { ...s.timer, endsAt: now + s.timer.left, left: undefined } } : {})) },
  // Only the timer that was on screen: another window may have started a new one since.
  stopTimer: () => { const id = get().timer?.id; set((s) => (s.timer?.id === id ? { timer: null } : {})) },
}))
