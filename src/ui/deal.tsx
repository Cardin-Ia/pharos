import { Check, Play, Timer, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { findAction, needsDesktop } from '../core/actions'
import type { Notif } from '../core/types'
import { runAction } from '../engine/run'
import { caps } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useNotifs } from '../store/notifs'
import { settings } from '../store/settings'
import { cheer, toast, ui } from '../store/ui'

export interface Deal { id: string; label: string; icon: ReactNode; run: () => void }

/** What can be done about a signal right where it shows. Only things in the app, or a button the person saved. */
export function dealsFor(n: Notif): Deal[] {
  const d = useData.getState()
  const over = () => useNotifs.getState().dismiss([n.id])
  const out: Deal[] = []
  const a = n.about
  const task = a?.kind === 'task' ? d.tasks.find((t) => t.id === a.id && !t.done) : undefined
  const dl = a?.kind === 'deadline' ? d.deadlines.find((x) => x.id === a.id && !x.doneAt) : undefined
  if (task) out.push({ id: 'done', label: 'Done', icon: <Check size={14} />, run: () => { if (useData.getState().tasks.some((t) => t.id === task.id && !t.done)) { d.toggleTask(task.id); cheer() } over() } })
  if (dl) out.push({ id: 'done', label: 'Handed in', icon: <Check size={14} />, run: () => { if (useData.getState().deadlines.some((x) => x.id === dl.id && !x.doneAt)) { d.toggleDeadline(dl.id); cheer() } over() } })
  if (a?.kind === 'reminder') out.push({ id: 'done', label: 'Done', icon: <Check size={14} />, run: over })
  if (task || dl) out.push({ id: 'focus', label: 'Start focus', icon: <Timer size={14} />, run: () => { d.startTimer(settings().focus.work, 'work', (task ?? dl)!.title.slice(0, 80)); toast(`${settings().focus.work} minutes on ${(task ?? dl)!.title}`, 'good'); over() } })
  if (n.source === 'Focus' && n.kind === 'focus') out.push({ id: 'again', label: n.title === 'Break is over' ? 'Start focus' : 'Take a break', icon: <Play size={14} />, run: () => { const f = settings().focus; if (n.title === 'Break is over') d.startTimer(f.work, 'work'); else d.startTimer(f.short, 'break'); over() } })
  const b = n.button ? findAction(useDeck.getState(), n.button) : undefined
  if (b && (caps.commands || !needsDesktop(b)) && !isTrusted(b)) out.push({ id: 'review', label: `Look at "${b.label}"`, icon: <Zap size={14} />, run: () => ui({ sheet: 'review' }) })
  else if (b && (caps.commands || !needsDesktop(b))) out.push({ id: 'button', label: b.label, icon: <Zap size={14} />, run: () => { void runAction(b.id, 'signal'); over() } })
  return out
}

export function Deals({ n, done }: { n: Notif; done?: () => void }) {
  // Looked up again when a task, a deadline or a button changes somewhere else.
  useData((s) => s.tasks); useData((s) => s.deadlines); useDeck((s) => s.boards); useDeck((s) => s.trusted)
  const list = dealsFor(n)
  if (!list.length) return null
  return <div className="deals">{list.map((x) => <button key={x.id} type="button" className="btn small plain" onClick={() => { x.run(); done?.() }}>{x.icon}{x.label}</button>)}</div>
}
