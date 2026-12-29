import { BellOff, Moon } from 'lucide-react'
import { bySource, heldBack, quietNow } from '../core/notify'
import { clockText } from '../core/when'
import { endQuiet } from '../engine/run'
import { useNotifs } from '../store/notifs'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Button, useNow } from './kit'

/** Which quiet is on, until when, and what it has held so far. */
export function useQuiet() {
  const s = useSettings()
  const now = useNow(5000)
  const list = useNotifs((x) => x.list)
  const q = quietNow(s, new Date(now))
  return q && { ...q, held: heldBack(list), name: q.by === 'dnd' ? 'Do not disturb' : 'Quiet hours', till: q.until ? `until ${clockText(q.until, s.clock24)}` : 'until you turn it off', urgent: s.urgentBreaksThrough }
}

/** Always in sight while something is being held, so nothing goes missing without a word. */
export function QuietBadge() {
  const q = useQuiet()
  if (!q) return null
  const Glyph = q.by === 'dnd' ? BellOff : Moon
  return (
    <button type="button" className="quiet-badge" onClick={() => ui({ sheet: 'signals' })} title="See what is being held">
      <Glyph size={14} aria-hidden /><b>{q.name} on</b><span>{q.till}</span>{q.held.length > 0 && <em>{q.held.length} held</em>}
    </button>
  )
}

/** Says in plain words what is held, what is not, and offers the way out. */
export function QuietPanel() {
  const q = useQuiet()
  if (!q) return null
  return (
    <section className="quiet-panel" aria-label={`${q.name} on`}>
      <b>{q.name} on {q.till}</b>
      <p>{q.held.length ? `Held so far: ${bySource(q.held)}. They are in the list below.` : 'Nothing has been held so far.'} When this ends you get one summary.</p>
      <p>Calendar, mail, GitHub, webhook, deadline and budget signals wait quietly. Reminders and timers you set yourself always ring{q.urgent ? ', and so do urgent signals' : ''}.</p>
      <Button small onClick={endQuiet}>{q.by === 'dnd' ? 'Turn it off' : 'End it for now'}</Button>
    </section>
  )
}
