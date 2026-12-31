import { useEffect, useState, type RefObject } from 'react'
import { makesRoom } from '../core/makes-room'
import { platform } from '../platform'

const LINGER = 450

/** In its own window on top of everything, the resting island steps aside for the pointer. */
export function useDuck(box: RefObject<HTMLElement | null>, on: boolean): boolean {
  const [down, setDown] = useState(false)
  useEffect(() => {
    if (!on || platform.role !== 'island') { setDown(false); return }
    let is = false
    let back: ReturnType<typeof setTimeout> | undefined
    const put = (v: boolean) => { clearTimeout(back); back = undefined; if (v !== is) setDown((is = v)) }
    const later = () => { if (is) back ??= setTimeout(() => put(false), LINGER) }
    const move = (e: PointerEvent) => {
      const el = box.current
      if (!el || (e.target as Element).closest?.('.mate-touch, .mate-card')) return
      // Its own place, whatever the slide is doing right now.
      const w = el.offsetWidth, left = (innerWidth - w) / 2, top = el.offsetTop
      if (makesRoom(is, { left, right: left + w, top, bottom: top + el.offsetHeight }, e.clientX, e.clientY)) put(true)
      else later()
    }
    addEventListener('pointermove', move)
    document.documentElement.addEventListener('pointerleave', later)
    return () => { clearTimeout(back); removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', later) }
  }, [on, box])
  return on && down
}
