import { Bell, BellOff, LayoutDashboard, Moon, Pause, Play, Timer as TimerIcon } from 'lucide-react'
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react'
import { useRef, type ReactNode } from 'react'
import { useUnread } from '../app/Bars'
import { setMode } from '../engine/run'
import { runAction } from '../engine/run'
import { platform } from '../platform'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { useCalm } from '../ui/calm'
import { DeckKey } from '../ui/Deck'
import { cx } from '../ui/kit'
import { Mark } from '../ui/Mark'
import { useQuiet } from '../ui/Quiet'
import { Ring } from './Island'
import { useNext } from './next'

const REACH = 120
/** Grows as the pointer comes near, like a lens passing over the strip. */
function Near({ y, label, children, className }: { y: MotionValue<number>; label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const calm = useCalm()
  const far = useTransform(y, (v) => { const r = ref.current?.getBoundingClientRect(); return r ? v - r.top - r.height / 2 : Infinity })
  const scale = useSpring(useTransform(far, [-REACH, 0, REACH], calm ? [1, 1, 1] : [1, 1.28, 1]), { stiffness: 320, damping: 26, mass: 0.4 })
  return <motion.div ref={ref} className={cx('dock-item', className)} style={{ scale }} data-tip={label}>{children}</motion.div>
}

export function Dock() {
  const y = useMotionValue(Infinity)
  const { dockSide, dnd, clock24, focus } = useSettings()
  const { now, timer } = useNext(1)
  const { startTimer, pauseTimer, resumeTimer } = useData()
  const n = useUnread()
  const deck = useDeck()
  const alone = platform.role === 'dock'
  const slots = (deck.boards[deck.pages[0]!]?.slots ?? []).filter((s) => s.kind === 'action').slice(0, 7)
  const d = new Date(now)
  const h = clock24 ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12)
  const quiet = useQuiet()
  return (
    <motion.nav className="dock" data-side={dockSide} aria-label="Dock" initial={{ x: dockSide === 'right' ? 90 : -90 }} animate={{ x: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}
      onPointerMove={(e) => y.set(e.clientY)} onPointerLeave={() => { y.set(Infinity); if (alone) platform.solid(false) }} onPointerEnter={() => { if (alone) platform.solid(true) }}>
      <Near y={y} label="Dashboard" className="dock-home"><button type="button" aria-label="Open the dashboard" onClick={() => (alone ? platform.win('show') : setMode('dashboard'))}><Mark size={30} /></button></Near>
      <time className="dock-clock" aria-label={d.toLocaleTimeString()}><b>{h}:{String(d.getMinutes()).padStart(2, '0')}</b><small>{clock24 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.getHours() < 12 ? 'AM' : 'PM'}</small></time>
      <Near y={y} label={quiet ? `${quiet.name} on ${quiet.till}` : n ? `${n} new signals` : 'Signals'}><button type="button" className={cx('dock-btn', n > 0 && 'lit')} aria-label={`Signals${n ? `, ${n} unread` : ''}${quiet ? `, ${quiet.name.toLowerCase()} on ${quiet.till}` : ''}`} onClick={() => (alone ? platform.win('show') : ui({ sheet: 'signals' }))}>{dnd ? <BellOff size={20} /> : quiet ? <Moon size={20} /> : <Bell size={20} />}{n > 0 && <span className="count">{n > 99 ? '99+' : n}</span>}</button></Near>
      <Near y={y} label={timer ? `${timer.text} left` : `Focus for ${focus.work} minutes`}>
        <button type="button" className={cx('dock-btn', timer && 'on')} aria-label={timer ? `${timer.text} left. ${timer.running ? 'Pause' : 'Resume'}` : `Start ${focus.work} minutes of focus`} onClick={() => (timer ? (timer.running ? pauseTimer() : resumeTimer()) : startTimer(focus.work, 'work'))}>
          {timer ? <><Ring part={timer.part} size={40} /><span className="over">{timer.running ? <Pause size={14} /> : <Play size={14} />}</span></> : <TimerIcon size={20} />}
        </button>
      </Near>
      {slots.length > 0 && <hr />}
      {slots.map((s) => s.kind === 'action' && <Near key={s.id} y={y} label={s.action.label} className="dock-key"><DeckKey slot={s} onPress={() => void runAction(s.action.id)} /></Near>)}
      {!alone && <><hr /><Near y={y} label="All widgets"><button type="button" className="dock-btn" aria-label="All widgets" onClick={() => setMode('dashboard')}><LayoutDashboard size={19} /></button></Near></>}
    </motion.nav>
  )
}
