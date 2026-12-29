import { animate, useMotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { buzz } from './buzz'

/** How far in from the side the phone's own back gesture lives. */
const SIDE = 24
/** Whether something under the finger wants sideways movement for itself: a slider, a field, or a strip that scrolls. */
export function wantsSideways(from: Element | null, root: Element): boolean {
  for (let e = from; e && e !== root; e = e.parentElement) {
    if (e.matches('input, textarea, select, [contenteditable], [role=slider], [data-sideways], [draggable=true]')) return true
    const s = getComputedStyle(e)
    if (s.touchAction === 'none' || (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2)) return true
  }
  return false
}
/** Which way to go once the finger is up: -1 back, 1 on, 0 stay. A short flick counts as much as a long pull. */
export const wayTo = (dx: number, ms: number, width: number): -1 | 0 | 1 => Math.abs(dx) > width * 0.28 || (Math.abs(dx) > 36 && Math.abs(dx) / Math.max(ms, 1) > 0.45) ? (dx < 0 ? 1 : -1) : 0

/** Pages follow the finger. The browser keeps scrolling up and down to itself, see touch-action in phone.css. */
export function useSwipe(box: React.RefObject<HTMLElement | null>, o: { on: boolean; calm: boolean; at: number; count: number; go: (i: number) => void }) {
  const x = useMotionValue(0)
  const now = useRef(o)
  useLayoutEffect(() => { now.current = o })
  const was = useRef(o.at)
  // However the page was changed, it comes in from the side it is on.
  useLayoutEffect(() => {
    const by = Math.sign(o.at - was.current)
    was.current = o.at
    if (!by || !now.current.on || now.current.calm) { x.jump(0); return }
    x.jump(by * 90)
    animate(x, 0, { type: 'spring', stiffness: 420, damping: 38 })
  }, [o.at, x])
  useEffect(() => {
    const el = box.current
    if (!el || !o.on) return
    let held: { id: number; x: number; y: number; t: number; sure: boolean } | null = null
    const down = (e: PointerEvent) => {
      if (held || !e.isPrimary || e.pointerType !== 'touch' || now.current.count < 2 || e.clientX < SIDE || e.clientX > innerWidth - SIDE || wantsSideways(e.target as Element, el)) return
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, sure: false }
    }
    const move = (e: PointerEvent) => {
      if (held?.id !== e.pointerId) return
      const dx = e.clientX - held.x
      if (!held.sure) {
        if (Math.hypot(dx, e.clientY - held.y) < 10) return
        if (Math.abs(dx) < Math.abs(e.clientY - held.y) * 1.3) { held = null; return }
        held.sure = true
      }
      const { at, count, calm } = now.current
      const end = (dx > 0 && at === 0) || (dx < 0 && at === count - 1)
      if (!calm) x.jump(end ? dx * 0.22 : dx)
    }
    const up = (e: PointerEvent) => {
      if (held?.id !== e.pointerId) return
      const { x: from, t, sure } = held
      held = null
      if (!sure) return
      const { at, count, go } = now.current
      const by = e.type === 'pointerup' ? wayTo(e.clientX - from, e.timeStamp - t, el.clientWidth) : 0
      if (by && at + by >= 0 && at + by < count) { buzz(); go(at + by) } else animate(x, 0, { type: 'spring', stiffness: 500, damping: 42 })
    }
    el.addEventListener('pointerdown', down)
    for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, up)
    addEventListener('pointermove', move)
    return () => { el.removeEventListener('pointerdown', down); for (const n of ['pointerup', 'pointercancel'] as const) removeEventListener(n, up); removeEventListener('pointermove', move); x.jump(0) }
  }, [box, o.on, x])
  return x
}
