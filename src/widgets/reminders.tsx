import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { asReminder, parseCapture, unclear } from '../core/capture'
import { ringsAnyway } from '../core/notify'
import { repeatAt } from '../core/repeat'
import { dueText } from '../core/when'
import { useData } from '../store/data'
import { useSettings } from '../store/settings'
import type { Reminder } from '../core/types'
import { toast } from '../store/ui'
import { Button, cx, Empty, IconButton, Menu, useNow } from '../ui/kit'
import { leadText, remindBefore } from '../ui/remind'
import { datedLike, saveCapture } from '../ui/save'
import { HeldRow } from '../ui/HeldRow'
import { reminderMenu } from './rowmenu'

/** Everything that is going to ring, soonest first. */
export function Reminders() {
  const { reminders, tasks, deadlines, removeReminder, editReminder, addReminder } = useData()
  const s = useSettings()
  const now = useNow(30e3)
  const [text, setText] = useState('')
  // One that goes by something that is already done has nothing left to say, unless that is undone.
  const over = (r: Reminder) => r.at < now && !!r.before && (r.before.kind === 'task' ? tasks.some((t) => t.id === r.before!.id && t.done) : deadlines.some((d) => d.id === r.before!.id && d.doneAt))
  const list = reminders.filter((r) => !r.firedAt && !over(r))
  const add = () => {
    const t = text.trim()
    if (!t) return
    const said = asReminder(t)
    const c = parseCapture(said)
    if (c?.kind === 'before') {
      const [x, ...more] = datedLike(c.words)
      if (!x) { toast(c.words ? `Nothing with "${c.words}" has a date ahead.` : 'Nothing with a date is ahead.', 'bad'); return }
      if (more.length) { toast(`That fits ${[x, ...more].map((o) => `"${o.title}"`).join(', ')}. Say which one.`, 'bad'); return }
      if (remindBefore(x, c.ms)) setText('')
      return
    }
    if (c?.kind !== 'reminder') { toast(unclear(said)?.why ?? 'Add a time, like "stretch every 2 hours" or "call mum friday 6pm".', 'bad'); return }
    saveCapture(c)
    setText('')
  }
  const remove = (r: (typeof list)[number]) => { removeReminder(r.id); const { id: _, ...rest } = r; toast(`"${r.title}" will not ring.`, 'info', { label: 'Undo', run: () => addReminder(rest) }) }
  const later = (id: string, ms: number) => () => editReminder(id, { at: Date.now() + ms })
  return (
    <div className="tasks reminders">
      <form onSubmit={(e) => { e.preventDefault(); add() }}><input placeholder="Stretch every 2 hours" aria-label="Add a reminder" value={text} onChange={(e) => setText(e.target.value)} /><IconButton label="Add" type="submit" disabled={!text.trim()}><Plus size={16} /></IconButton></form>
      <ul>{list.map((r) => (
        <HeldRow name={r.title} menu={() => reminderMenu(r, () => remove(r))} give={() => ({ kind: 'text', title: r.title, at: r.at, from: 'reminders' })} key={r.id}>
          <span className="rem-words"><b>{r.title}</b><small className={cx(r.at < now && 'late')}>{dueText(r.at, now, { h24: s.clock24 })}{r.repeat ? `, ${repeatAt(r.repeat, r.at, s.clock24)}` : r.before ? `, ${leadText(r.before.ms)}` : ''}{ringsAnyway(r.at, s) && '. Rings in quiet hours too'}</small></span>
          {!r.before && !r.repeat && <Menu label={`Move ${r.title}`} trigger={<span className="rem-move">Later</span>} items={[{ label: 'In 10 minutes', run: later(r.id, 600e3) }, { label: 'In 1 hour', run: later(r.id, 3600e3) }, { label: 'Same time tomorrow', run: () => { const d = new Date(r.at); d.setDate(d.getDate() + 1); editReminder(r.id, { at: Math.max(d.getTime(), Date.now() + 60e3) }) } }]} />}
          <IconButton label={`Delete ${r.title}`} onClick={() => remove(r)}><X size={14} /></IconButton>
        </HeldRow>
      ))}</ul>
      {!list.length && <Empty title="What should ring?" action={<Button small onClick={(e) => { setText('Stretch every 2 hours'); e.currentTarget.closest('.reminders')?.querySelector('input')?.focus() }}>Try stretch every 2 hours</Button>}>Type what and when, like "call mum friday 6pm", and it rings then. Say "every 2 hours" and it keeps coming back.</Empty>}
    </div>
  )
}
