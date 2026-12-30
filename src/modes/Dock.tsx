import { Bell, BellOff, LayoutDashboard, Moon, Pause, Play, Timer as TimerIcon } from 'lucide-react'
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react'
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useUnread } from '../app/Bars'
import { describeWeather } from '../core/weather'
import { useFeed } from '../engine/feeds'
import { runAction, setMode } from '../engine/run'
import { platform } from '../platform'
import { isBlock, partsOf, useContents, type Part } from '../store/contents'
import { useData } from '../store/data'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { useCalm } from '../ui/calm'
import { DeckKey } from '../ui/Deck'
import { Icon } from '../ui/Icon'
import { cx } from '../ui/kit'
import { Mark } from '../ui/Mark'
import { useQuiet } from '../ui/Quiet'
import { Ring } from './Island'
import { WidgetCard } from '../ui/WidgetCard'
import { infoOf } from './blocks'
import { useNext } from './next'
import { setOf, useButtons, useKeys } from './Parts'

const REACH = 120
/** Grows as the pointer comes near, like a lens passing over the strip. */
function Near({ y, label, children, className }: { y: MotionValue<number>; label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const calm = useCalm()
  const far = useTransform(y, (v) => { const r = ref.current?.getBoundingClientRect(); return r ? v - r.top - r.height / 2 : Infinity })
  const scale = useSpring(useTransform(far, [-REACH, 0, REACH], calm ? [1, 1, 1] : [1, 1.28, 1]), { stiffness: 320, damping: 26, mass: 0.4 })
  return <motion.div ref={ref} className={cx('dock-item', className)} style={{ scale }} data-tip={label}>{children}</motion.div>
}

/** A widget has no room on the strip. Its button opens it next to it. */
function Fly({ w, at, side, close }: { w: Part; at: number; side: 'left' | 'right'; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    // Level with its button, as far as the screen allows.
    el.style.top = `${Math.max(12, Math.min(innerHeight - el.offsetHeight - 12, at - el.offsetHeight / 2))}px`
    el.focus()
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.dock-fly, .dock-widget, .menu, dialog, .toasts')) close() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) { e.preventDefault(); e.stopPropagation(); close() } }
    addEventListener('pointerdown', off, true); addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', esc, true) }
  }, [at, close, w.size])
  return <motion.div ref={box} tabIndex={-1} className={cx('dock-fly', `fly-${w.size}`)} data-side={side} role="dialog" aria-label={infoOf(w.type)?.name} initial={{ opacity: 0, x: side === 'right' ? 14 : -14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}><WidgetCard w={w} /></motion.div>
}

/** What a widget says on its button, for the ones that fit in two words. */
function Face({ type, icon }: { type: string; icon: string }) {
  const weather = useFeed('weather').data
  const celsius = useSettings((s) => s.celsius)
  const { now, list } = useNext(1)
  const open = useData((s) => s.tasks.filter((t) => !t.done).length)
  const c = type === 'weather' && weather ? weather.now : null
  const n = type === 'today' || type === 'calendar' ? list[0] : undefined
  const min = n ? Math.round((n.at - now) / 60e3) : 0
  const says = c ? `${Math.round(celsius ? c.temp : c.temp * 1.8 + 32)}°` : n ? (min <= 0 ? 'now' : min < 90 ? `${min} min` : min < 1440 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`) : type === 'tasks' && open ? `${open}` : ''
  return <><Icon name={c ? describeWeather(c.code).icon : icon} size={says ? 17 : 20} />{says && <small className="dock-says">{says}</small>}</>
}

export function Dock() {
  const y = useMotionValue(Infinity)
  const { dockSide, dnd, clock24, focus } = useSettings()
  const { now, timer } = useNext(1)
  const { startTimer, pauseTimer, resumeTimer } = useData()
  const n = useUnread()
  const list = useContents((s) => partsOf(s, 'dock'))
  const keys = useKeys(true)
  const buttons = useButtons(() => {})
  const [fly, setFly] = useState<{ id: string; at: number } | null>(null)
  const from = useRef<HTMLElement | null>(null)
  const closeFly = useCallback(() => { setFly(null); from.current?.focus() }, [])
  const alone = platform.role === 'dock'
  const d = new Date(now)
  const h = clock24 ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12)
  const quiet = useQuiet()
  const draw = (p: Part): ReactNode => {
    if (p.type === '@clock') return <time className="dock-clock" aria-label={d.toLocaleTimeString()}><b>{h}:{String(d.getMinutes()).padStart(2, '0')}</b><small>{clock24 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.getHours() < 12 ? 'AM' : 'PM'}</small></time>
    if (p.type === '@signals') return <Near y={y} label={quiet ? `${quiet.name} on ${quiet.till}` : n ? `${n} new signals` : 'Signals'}><button type="button" className={cx('dock-btn', n > 0 && 'lit')} aria-label={`Signals${n ? `, ${n} unread` : ''}${quiet ? `, ${quiet.name.toLowerCase()} on ${quiet.till}` : ''}`} onClick={() => (alone ? platform.win('show') : ui({ sheet: 'signals' }))}>{dnd ? <BellOff size={20} /> : quiet ? <Moon size={20} /> : <Bell size={20} />}{n > 0 && <span className="count">{n > 99 ? '99+' : n}</span>}</button></Near>
    if (p.type === '@timer') {
      const min = setOf(p).minutes || focus.work
      return (
        <Near y={y} label={timer ? `${timer.text} left` : `Focus for ${min} minutes`}>
          <button type="button" className={cx('dock-btn', timer && 'on')} aria-label={timer ? `${timer.text} left. ${timer.running ? 'Pause' : 'Resume'}` : `Start ${min} minutes of focus`} onClick={() => (timer ? (timer.running ? pauseTimer() : resumeTimer()) : startTimer(min, 'work'))}>
            {timer ? <><Ring part={timer.part} size={40} /><span className="over">{timer.running ? <Pause size={14} /> : <Play size={14} />}</span></> : <TimerIcon size={20} />}
          </button>
        </Near>
      )
    }
    if (p.type === '@dashboard') return <Near y={y} label="All widgets"><button type="button" className="dock-btn" aria-label="All widgets" onClick={buttons(p)[0]!.run}><LayoutDashboard size={19} /></button></Near>
    if (p.type === '@keys') { const k = keys(p, 5); return k.length ? k.map((s) => <Near key={s.id} y={y} label={s.action.label} className="dock-key"><DeckKey slot={s} onPress={() => void runAction(s.action.id)} /></Near>) : null }
    if (isBlock(p.type)) return buttons(p).map((b) => <Near key={b.key} y={y} label={b.text}><button type="button" className={cx('dock-btn', b.on && 'on')} aria-label={b.text} aria-pressed={b.pressed} onClick={b.run}>{b.icon}</button></Near>)
    const info = infoOf(p.type)
    const name = (typeof p.set?.title === 'string' && p.set.title.trim()) || info?.name || ''
    return info && <Near y={y} label={name} className="dock-widget"><button type="button" className={cx('dock-btn', fly?.id === p.id && 'on')} aria-label={name} aria-expanded={fly?.id === p.id} onClick={(e) => { from.current = e.currentTarget; const r = e.currentTarget.getBoundingClientRect(); setFly(fly?.id === p.id ? null : { id: p.id, at: r.top + r.height / 2 }) }}><Face type={p.type} icon={info.icon} /></button></Near>
  }
  // A line with nothing before or after it, or right after another one, is not drawn.
  const drawn = list.map((p) => ({ p, el: p.type === '@line' ? 'line' : draw(p) })).filter((x) => x.el)
  const shown = drawn.filter((x, i) => x.el !== 'line' || (i > 0 && drawn[i - 1]!.el !== 'line' && drawn.slice(i + 1).some((z) => z.el !== 'line')))
  const open = fly && list.find((p) => p.id === fly.id)
  const many = drawn.reduce((a, x) => a + (Array.isArray(x.el) ? x.el.length : 1), 0) > 13
  return (
    <>
      <motion.nav className={cx('dock', many && 'many')} data-side={dockSide} aria-label="Dock" initial={{ x: dockSide === 'right' ? 90 : -90 }} animate={{ x: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}
        onPointerMove={(e) => y.set(e.clientY)} onPointerLeave={() => y.set(Infinity)}>
        <Near y={y} label="Dashboard" className="dock-home"><button type="button" aria-label="Open the dashboard" onClick={() => (alone ? platform.win('show') : setMode('dashboard'))}><Mark size={30} /></button></Near>
        {shown.map((x) => <Fragment key={x.p.id}>{x.el === 'line' ? <hr /> : x.el}</Fragment>)}
      </motion.nav>
      {open && <Fly key={open.id} w={open} at={fly.at} side={dockSide} close={closeFly} />}
    </>
  )
}
