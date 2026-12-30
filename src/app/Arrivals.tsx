import { AlarmClock, ArrowUpRight, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import type { Notif } from '../core/types'
import { platform } from '../platform'
import { useNotifs } from '../store/notifs'
import { useSettings } from '../store/settings'
import { useArrivals } from '../ui/Beam'
import { cx, IconButton, Menu } from '../ui/kit'
import { Deals } from '../ui/deal'
import { KIND_ICON, snoozeItems } from '../ui/Signals'

/** What a signal looks like when it lands. The buddy, the island and the corner stack all show this same card. */
/** `says` is how the buddy that brings it puts it. */
export function Arrival({ n, done, says }: { n: Notif; done: () => void; says?: string }) {
  const { dismiss } = useNotifs()
  return (
    <div className={cx('arrival', n.priority)}>
      <span className="glyph" aria-hidden>{KIND_ICON[n.kind]}</span>
      <div className="arrival-words">{says && <q>{says}</q>}<b>{n.title}</b>{n.body && <p>{n.body}</p>}<small>{n.priority === 'urgent' ? 'Urgent, from ' : ''}{n.source}</small><Deals n={n} done={done} /></div>
      <div className="arrival-do">
        {n.url && <IconButton label="Open link" onClick={() => { platform.openUrl(n.url!); dismiss([n.id]); done() }}><ArrowUpRight size={16} /></IconButton>}
        <Menu label="Snooze" trigger={<AlarmClock size={16} />} items={snoozeItems(n).map((x) => ({ ...x, run: () => { x.run(); done() } }))} />
        <IconButton label="Dismiss" onClick={() => { dismiss([n.id]); done() }}><X size={16} /></IconButton>
      </div>
    </div>
  )
}

/** New signals pile up like cards in the corner. Pointing at the pile, or tabbing into it, fans it out. */
export function Arrivals() {
  const [list, drop] = useArrivals(4)
  const [fan, setFan] = useState(false)
  const flat = useSettings((s) => s.depth === '2d')
  return (
    <ol className={cx('arrivals', fan && 'fan')} aria-live="polite" aria-label="New signals" onPointerEnter={() => setFan(true)} onPointerLeave={() => setFan(false)} onFocus={() => setFan(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFan(false) }}>
      <AnimatePresence initial={false}>
        {list.map((n, i) => (
          <motion.li key={n.id} layout style={{ zIndex: 10 - i }} initial={{ opacity: 0, y: -70, rotateX: flat ? 0 : 50, scale: 0.9 }}
            animate={{ opacity: fan || i < 3 ? 1 : 0, y: 0, rotateX: 0, scale: fan ? 1 : 1 - i * 0.05 }} exit={{ opacity: 0, x: 120, transition: { duration: 0.2 } }} transition={{ type: 'spring', stiffness: 340, damping: 30 }}
            drag="x" dragSnapToOrigin dragElastic={{ left: 0.1, right: 0.8 }} dragConstraints={{ left: 0, right: 0 }} onDragEnd={(_, d) => { if (d.offset.x > 110 || d.velocity.x > 600) { useNotifs.getState().dismiss([n.id]); drop(n.id) } }}
            aria-hidden={!fan && i > 0}>
            <Arrival n={n} done={() => drop(n.id)} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  )
}
