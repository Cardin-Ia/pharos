import { AlarmClock, Bell } from 'lucide-react'
import type { Reminder } from '../core/types'
import { dueWordsAt } from '../core/when'
import { ringsAnyway } from '../core/notify'
import { useData } from '../store/data'
import { settings } from '../store/settings'
import { calendarFile } from './toCalendar'
import { toast } from '../store/ui'
import { Menu, type MenuItem } from './kit'

export const LEADS: [ms: number, name: string][] = [[0, 'When it is due'], [10 * 60e3, '10 minutes before'], [3600e3, '1 hour before'], [2 * 3600e3, '2 hours before'], [86400e3, '1 day before'], [3 * 86400e3, '3 days before']]
export const leadText = (ms: number) => LEADS.find(([x]) => x === ms)?.[1].toLowerCase() ?? (ms < 3600e3 ? `${Math.round(ms / 60e3)} minutes before` : ms < 2 * 86400e3 ? `${+(ms / 3600e3).toFixed(1)} hours before` : `${+(ms / 86400e3).toFixed(1)} days before`)

/** Sets a reminder that goes by a due date and moves along with it. False when that moment has already passed. */
export function remindBefore(x: { kind: 'task' | 'deadline'; id: string; title: string; at: number }, ms: number): boolean {
  const at = x.at - ms
  const s = settings()
  if (at <= Date.now()) { toast(`${leadText(ms)[0]!.toUpperCase()}${leadText(ms).slice(1)} it is due has already passed. Pick a shorter time.`, 'bad'); return false }
  const d = useData.getState()
  if (d.reminders.some((r) => r.before?.id === x.id && r.before.ms === ms && !r.firedAt)) { toast('That reminder is already set.'); return true }
  d.addReminder({ title: x.title, at, priority: 'high', before: { kind: x.kind, id: x.id, ms } })
  const quiet = ringsAnyway(at, s)
  toast(`Will remind you ${dueWordsAt(at, Date.now(), { h24: s.clock24 })}.${quiet && ` ${quiet}`} It moves along if the date does.`, 'good')
  return true
}

/** The bell next to anything with a date. */
export function RemindMenu({ of, size = 14 }: { of: { kind: 'task' | 'deadline'; id: string; title: string; at: number }; size?: number }) {
  const all = useData((s) => s.reminders)
  const mine = all.filter((r: Reminder) => r.before?.id === of.id && !r.firedAt)
  const now = Date.now()
  const items: (MenuItem | 'line')[] = LEADS.map(([ms, name]) => {
    const set = mine.find((r) => r.before!.ms === ms)
    return { label: name, checked: !!set, disabled: !set && of.at - ms <= now, run: () => { if (set) { useData.getState().removeReminder(set.id); toast('Reminder taken away.') } else remindBefore(of, ms) } }
  })
  // Pharos cannot ring once it is closed. A calendar can.
  items.push('line', { label: 'Put it in my calendar', run: () => { const d = useData.getState(); void calendarFile({ reminders: mine, tasks: d.tasks.filter((t) => t.id === of.id), deadlines: d.deadlines.filter((t) => t.id === of.id) }, { leads: [1440, 60] }) } })
  return <Menu label={mine.length ? `Reminders for ${of.title}: ${mine.map((r) => leadText(r.before!.ms)).join(', ')}` : `Remind me about ${of.title}`} className={mine.length ? 'has-reminder' : undefined} trigger={mine.length ? <AlarmClock size={size} /> : <Bell size={size} />} items={items} />
}
