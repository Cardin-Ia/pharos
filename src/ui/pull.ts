import type { PointerEvent, RefObject } from 'react'

/** A sheet on a phone closes when its top is pulled down, so nobody has to reach for the cross. */
export function pullDown(ref: RefObject<HTMLDialogElement | null>, close: () => void) {
  return (e: PointerEvent<HTMLElement>) => {
    const d = ref.current, el = e.currentTarget
    if (!d || e.pointerType !== 'touch' || !e.isPrimary || !matchMedia('(max-width: 760px)').matches || d.matches('.ask, .palette') || (e.target as Element).closest('button, input, select, a')) return
    const y = e.clientY, t = e.timeStamp
    let by = 0
    el.setPointerCapture(e.pointerId)
    const move = (m: globalThis.PointerEvent) => { by = Math.max(0, m.clientY - y); d.style.translate = `0 ${by}px`; d.style.transition = 'none' }
    const end = (u: globalThis.PointerEvent) => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end)
      d.style.translate = ''; d.style.transition = ''
      if (u.type === 'pointerup' && (by > 110 || (by > 40 && by / Math.max(1, u.timeStamp - t) > 0.5))) close()
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end)
  }
}
