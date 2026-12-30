import { animate, AnimatePresence, motion, useMotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Arrival } from '../app/Arrivals'
import { useUnread } from '../app/Bars'
import { useSettings } from '../store/settings'
import { useArrivals } from '../ui/Beam'
import { useCalm } from '../ui/calm'
import { cx, Digits, timeOf } from '../ui/kit'
import { Mark } from '../ui/Mark'
import { useDuck } from './duck'
import { useNext } from './next'
import { Panel } from './Parts'

const spring = { type: 'spring', stiffness: 420, damping: 34, mass: 0.9 } as const

/**
 * One pill that changes shape: at rest it shows the time and what is next, a running timer takes it over,
 * a signal stretches it, and a click opens the controls. The shape follows the size of what is inside,
 * so nothing gets squashed on the way.
 */
export function Island() {
  const [open, setOpen] = useState(false)
  const [arrivals, drop] = useArrivals(1, 6500)
  const n = arrivals[0]
  const box = useRef<HTMLDivElement>(null)
  const view = open ? 'open' : n ? 'signal' : 'rest'
  const down = useDuck(box, !open)
  useEffect(() => {
    if (!open) return
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.menu, dialog, .toasts')) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) { e.preventDefault(); e.stopPropagation(); setOpen(false); box.current?.focus() } }
    addEventListener('pointerdown', off, true)
    addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', esc, true) }
  }, [open])
  return (
    <Morph boxRef={box} className={cx('island', view, n?.priority, down && 'down')} id={view === 'signal' ? n!.id : view}
      drag={view === 'open'} onFlick={() => setOpen(false)}>
      {view === 'rest' && <Rest open={() => setOpen(true)} />}
      {view === 'signal' && <Arrival n={n!} done={() => drop(n!.id)} />}
      {view === 'open' && <Panel close={() => setOpen(false)} />}
    </Morph>
  )
}

/** Measures what is inside and springs its own width and height to match. */
function Morph({ id, className, children, boxRef, drag, onFlick }: { id: string; className: string; children: ReactNode; boxRef: React.RefObject<HTMLDivElement | null>; drag: boolean; onFlick: () => void }) {
  const inner = useRef<HTMLDivElement>(null)
  const width = useMotionValue(0)
  const height = useMotionValue(0)
  const calm = useCalm()
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const go = (v: typeof width, to: number) => { if (calm || !v.get()) v.set(to); else animate(v, to, spring) }
    const read = () => { go(width, el.offsetWidth); go(height, el.offsetHeight) }
    read()
    const o = new ResizeObserver(read)
    o.observe(el)
    return () => o.disconnect()
  }, [id, calm, width, height])
  return (
    <motion.div ref={boxRef} tabIndex={-1} className={className} style={{ width, height }}
      drag={drag ? 'y' : false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.3, bottom: 0.05 }} dragSnapToOrigin onDragEnd={(_, d) => { if (d.offset.y < -40 || d.velocity.y < -500) onFlick() }}>
      <AnimatePresence initial={false}>
        <motion.div key={id} ref={inner} className="island-in" initial={{ opacity: 0, filter: 'blur(8px)', scale: 0.94 }} animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }} exit={{ opacity: 0, filter: 'blur(8px)', scale: 0.94, transition: { duration: 0.12 } }} transition={{ duration: 0.24, delay: 0.04 }}>{children}</motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

export const Ring = ({ part, size = 22 }: { part: number; size?: number }) => (
  <svg className="timer-ring" viewBox="0 0 24 24" width={size} height={size} aria-hidden><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="9" pathLength={100} strokeDasharray={`${part * 100} 100`} transform="rotate(-90 12 12)" /></svg>
)

function Rest({ open }: { open: () => void }) {
  const { now, list, timer } = useNext(1)
  const h24 = useSettings((s) => s.clock24)
  const n = useUnread()
  const next = list[0]
  return (
    <button type="button" className="island-rest" onClick={open} aria-expanded={false} aria-label={`${timeOf(now, h24)}${timer ? `, ${timer.text} left` : next ? `, ${next.title} ${next.when}` : ''}${n ? `, ${n} new signals` : ''}. Open`}>
      {timer ? <Ring part={timer.part} /> : <Mark size={20} />}
      <b>{timer ? <Digits>{timer.text}</Digits> : timeOf(now, h24)}</b>
      {!timer && next && <span className="island-next">{next.title} <em>{next.when}</em></span>}
      {n > 0 && <span className="count">{n > 99 ? '99+' : n}</span>}
    </button>
  )
}
