import { AnimatePresence, motion } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Arrival } from '../app/Arrivals'
import { useLook } from '../app/theme'
import { canDraw } from '../backgrounds/can'
import { Safe } from '../backgrounds/Backdrop'
import { alone } from '../backgrounds/pace'
import { heldBy } from '../core/notify'
import { platform } from '../platform'
import { useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { ui, useUi } from '../store/ui'
import { useArrivals } from '../ui/Beam'
import { arrive, carry, celebrate, delivered, drop, lift, newBrain, nudge, poke, step, type Brain, type Room } from './brain'
import { BUDDIES } from './list'
import { feel, newPose } from './pose'
import Sprite from './Sprite'

// The 3D engine is only fetched when it is going to be used.
const Figure = lazy(() => import('./Figure'))

/** Lives along the bottom of the screen, brings new signals in person, and can be picked up. */
export default function Buddy() {
  const { id, size, x: home } = useSettings((s) => s.buddy)
  const { calm, low, depth } = useLook()
  const cheers = useUi((s) => s.cheer)
  const unread = useNotifs((s) => s.list.filter((x) => !x.read && !x.dismissedAt && !x.snoozedUntil).length)
  const [list, close] = useArrivals(4)
  const [says, setSays] = useState<{ text: string; n: number } | null>(null)
  const who = BUDDIES.find((b) => b.id === id)!
  const box = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const span = () => Math.round((innerWidth < 700 ? 150 : 200) * size)
  const pose = useMemo(newPose, [])
  const brain = useRef<Brain>(null!)
  brain.current ??= newBrain(home, Math.max(0, innerWidth - span()))
  const pointer = useRef({ x: innerWidth / 2, y: innerHeight / 2 })
  const room = useRef<Room>({ width: 0, calm, rest: false, rand: Math.random })
  const top = list[0]
  const cell = useRef(0)

  const look = useCallback(() => {
    const s = span()
    Object.assign(room.current, { width: Math.max(0, innerWidth - s), calm })
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, size])

  const turn = useCallback((dt: number) => {
    const b = brain.current
    const s = look()
    step(b, dt, room.current)
    const cx = b.x + s / 2
    const cy = innerHeight - b.y - s * 0.55
    feel(pose, b, dt, calm, { x: Math.max(-1, Math.min(1, (pointer.current.x - cx) / 420)), y: Math.max(-1, Math.min(1, (cy - pointer.current.y) / 420)) })
    const el = box.current
    if (!el) return
    // A sprite moves in whole cells, like its picture. That is what keeps it crisp.
    const c1 = cell.current
    const snap = (v: number) => (c1 ? Math.round(v / c1) * c1 : v)
    el.style.transform = `translate3d(${snap(b.x).toFixed(2)}px, ${(-snap(b.y)).toFixed(2)}px, 0)`
    el.dataset.mood = b.mood
    const c = card.current
    if (c) {
      const w = c.offsetWidth
      const left = Math.max(12, Math.min(innerWidth - w - 12, cx - w / 2))
      c.style.left = `${left - b.x}px`
      // A tall card on a low screen sits lower rather than losing its top.
      c.style.translate = `0 ${Math.max(0, Math.round(8 - (el.offsetTop + s * 0.12 - b.y - c.offsetHeight)))}px`
      c.style.setProperty('--tip', `${Math.max(22, Math.min(w - 22, cx - left))}px`)
    }
  }, [calm, look, pose])
  const least = useCallback(() => {
    const { mood } = brain.current
    return calm ? 200 : Math.max(low ? 60 : 0, mood === 'sleep' ? 120 : mood === 'idle' ? 30 : 0)
  }, [calm, low])
  useLayoutEffect(() => { turn(0) }, [turn])

  // Resting is looked up now and then, since quiet hours start by themselves.
  useEffect(() => {
    const check = () => { const s = settings(); room.current.rest = alone() > 240_000 || !!heldBy({ priority: 'normal' }, s, new Date()) }
    check()
    const timer = setInterval(check, 5000)
    const move = (e: globalThis.PointerEvent) => { pointer.current = { x: e.clientX, y: e.clientY } }
    addEventListener('pointermove', move, { passive: true })
    return () => { clearInterval(timer); removeEventListener('pointermove', move) }
  }, [])

  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (top && top.id !== shown.current) { look(); pose.kind = top.kind; arrive(brain.current, top.priority, room.current); setSays(null) }
    if (!top && shown.current) delivered(brain.current, room.current)
    shown.current = top?.id ?? null
  }, [top, look, pose])

  const say = useCallback((text: string) => setSays((s) => ({ text, n: (s?.n ?? 0) + 1 })), [])
  useEffect(() => { if (!says) return; const t = setTimeout(() => setSays(null), 3600); return () => clearTimeout(t) }, [says])
  const cheered = useRef(cheers)
  useEffect(() => { if (cheers === cheered.current) return; cheered.current = cheers; celebrate(brain.current); say(who.done) }, [cheers, say, who])
  const known = useRef(id)
  useEffect(() => { if (known.current === id) return; known.current = id; celebrate(brain.current); say(who.hello) }, [id, say, who])

  const save = () => useSettings.getState().set({ buddy: { ...settings().buddy, x: brain.current.home } })
  const grab = useRef<{ x: number; y: number; dx: number; dy: number; up: boolean } | null>(null)
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const b = brain.current
    grab.current = { x: e.clientX, y: e.clientY, dx: e.clientX - b.x, dy: innerHeight - e.clientY - b.y, up: false }
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    if (!g.up && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) { g.up = true; lift(brain.current); setSays(null) }
    if (g.up) carry(brain.current, e.clientX - g.dx, innerHeight - e.clientY - g.dy, room.current)
  }
  const up = () => {
    const g = grab.current
    grab.current = null
    if (g?.up) { drop(brain.current, room.current); save() }
  }
  const hello = () => { poke(brain.current); if (!top) say(who.hello) }
  const dragged = useRef(false)
  const key = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -24 : e.key === 'ArrowRight' ? 24 : 0
    if (!by) return
    e.preventDefault(); nudge(brain.current, by, room.current); save()
  }
  const solid = platform.role === 'buddy' ? { onPointerEnter: () => platform.solid(true), onPointerLeave: () => { if (!grab.current) platform.solid(false) } } : {}
  const s = span()
  const flat = depth === '2d' || !canDraw()
  const sprite = <Sprite key={id} id={id} brain={brain} pose={pose} turn={turn} least={least} still={calm} cell={cell} />
  return (
    <div ref={box} className="buddy" style={{ width: s, height: s, '--buddy': who.color } as React.CSSProperties}>
      {flat ? sprite : <Safe instead={sprite}><Suspense fallback={<div />}><Figure key={id} id={id} brain={brain} pose={pose} turn={turn} least={least} still={calm} /></Suspense></Safe>}
      <i className="zzz" aria-hidden><b>z</b><b>z</b><b>z</b></i>
      <button type="button" className="buddy-touch" aria-label={`${who.name}, ${who.what}. Press to say hello, arrow keys to move.`} onPointerDown={(e) => { dragged.current = false; down(e) }} onPointerMove={(e) => { move(e); if (grab.current?.up) dragged.current = true }} onPointerUp={up} onPointerCancel={up} onClick={() => { if (!dragged.current) hello(); dragged.current = false }} onKeyDown={key} {...solid} />
      <div ref={card} className={top ? 'buddy-card' : 'buddy-card small'} aria-live="polite" {...solid}>
        <AnimatePresence mode="wait" initial={false}>
          {top ? (
            <motion.div key={top.id} className="brought" initial={{ opacity: 0, y: 34, scale: 0.5 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.13 } }} transition={{ type: 'spring', stiffness: 420, damping: 26, delay: 0.16 }}>
              <Arrival n={top} done={() => close(top.id)} />
              {list.length > 1 && <button type="button" className="more-waiting" onClick={() => ui({ sheet: 'signals' })}>{list.length - 1} more</button>}
            </motion.div>
          ) : says && (
            <motion.div key={says.n} className="says" initial={{ opacity: 0, y: 12, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', stiffness: 460, damping: 26 }}>
              {says.text}{unread > 0 && platform.role !== 'buddy' && <button type="button" onClick={() => { setSays(null); ui({ sheet: 'signals' }) }}>{unread} unread</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
