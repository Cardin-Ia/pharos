import { Bell, BellOff, Command, LayoutDashboard, Pause, Play, Square, Timer as TimerIcon, X } from 'lucide-react'
import { animate, AnimatePresence, motion, useMotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Arrival } from '../app/Arrivals'
import { useUnread } from '../app/Bars'
import { needsDesktop } from '../core/actions'
import { runAction, setMode, toggleDnd } from '../engine/run'
import { caps, platform } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { useArrivals } from '../ui/Beam'
import { DeckKey } from '../ui/Deck'
import { useCalm } from '../ui/calm'
import { cx, Digits, IconButton, timeOf } from '../ui/kit'
import { Mark } from '../ui/Mark'
import { SignalList } from '../ui/Signals'
import { useNext } from './next'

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
  const alone = platform.role === 'island'
  const box = useRef<HTMLDivElement>(null)
  const view = open ? 'open' : n ? 'signal' : 'rest'
  useEffect(() => {
    if (!open) return
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.menu, dialog')) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) { e.preventDefault(); e.stopPropagation(); setOpen(false); box.current?.focus() } }
    addEventListener('pointerdown', off, true)
    addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', esc, true) }
  }, [open])
  return (
    <Morph boxRef={box} className={cx('island', view, n?.priority)} id={view === 'signal' ? n!.id : view} onSolid={alone ? platform.solid : undefined}
      drag={view === 'open'} onFlick={() => setOpen(false)}>
      {view === 'rest' && <Rest open={() => setOpen(true)} />}
      {view === 'signal' && <Arrival n={n!} done={() => drop(n!.id)} />}
      {view === 'open' && <Panel close={() => setOpen(false)} />}
    </Morph>
  )
}

/** Measures what is inside and springs its own width and height to match. */
function Morph({ id, className, children, boxRef, onSolid, drag, onFlick }: { id: string; className: string; children: ReactNode; boxRef: React.RefObject<HTMLDivElement | null>; onSolid?: (on: boolean) => void; drag: boolean; onFlick: () => void }) {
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
    <motion.div ref={boxRef} tabIndex={-1} className={className} style={{ width, height }} onPointerEnter={() => onSolid?.(true)} onPointerLeave={() => onSolid?.(false)}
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

export function Panel({ close }: { close: () => void }) {
  const { now, list, timer } = useNext(2)
  const { clock24, dnd, focus } = useSettings()
  const { startTimer, pauseTimer, resumeTimer, stopTimer } = useData()
  const deck = useDeck()
  const keys = (deck.boards[deck.pages[0]!]?.slots ?? []).filter((s) => s.kind === 'action' && isTrusted(s.action) && (caps.commands || !needsDesktop(s.action))).slice(0, 5)
  // In the desktop app the palette and the dashboard live in the main window, so the island and the tray ask for that window.
  const inMain = (fn: () => void) => () => { if (platform.role !== 'main') platform.win('show'); else fn(); close() }
  return (
    <div className="island-panel" role="dialog" aria-label="Pharos">
      <header><Mark size={24} /><b>{timeOf(now, clock24)}</b><span>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span><IconButton label="Close" onClick={close}><X size={16} /></IconButton></header>
      <div className="island-do">
        {timer
          ? <><button type="button" className="on" onClick={timer.running ? pauseTimer : resumeTimer}>{timer.running ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}<small>{timer.text}</small></button><button type="button" onClick={stopTimer}><Square size={17} aria-hidden /><small>Stop</small></button></>
          : <button type="button" onClick={() => startTimer(focus.work, 'work')}><TimerIcon size={18} aria-hidden /><small>{focus.work} min</small></button>}
        <button type="button" aria-pressed={dnd} className={cx(dnd && 'on')} onClick={() => toggleDnd('toggle')}>{dnd ? <BellOff size={18} aria-hidden /> : <Bell size={18} aria-hidden />}<small>{dnd ? 'Quiet' : 'Sound'}</small></button>
        {platform.role === 'main' && <button type="button" onClick={inMain(() => ui({ palette: true }))}><Command size={18} aria-hidden /><small>Commands</small></button>}
        <button type="button" onClick={inMain(() => setMode('dashboard'))}><LayoutDashboard size={18} aria-hidden /><small>Dashboard</small></button>
      </div>
      {list.length > 0 && <ul className="island-list">{list.map((x) => <li key={x.id}><b>{x.title}</b><small>{x.when}</small></li>)}</ul>}
      {keys.length > 0 && <div className="island-keys">{keys.map((s) => <DeckKey key={s.id} slot={s} onPress={() => { if (s.kind === 'action') void runAction(s.action.id) }} />)}</div>}
      <div className="island-signals"><SignalList limit={3} /></div>
    </div>
  )
}
