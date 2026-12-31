import { create } from 'zustand'
import type { PointerEvent as Press } from 'react'
import { activePage, useLayout, type WidgetRef } from '../store/layout'
import { useUi } from '../store/ui'
import { put, spotAt, would, type Thing } from './across'

/** The card that shows what a drop would do. */
export const useOver = create<{ card: HTMLElement | null; says: string; no?: boolean }>(() => ({ card: null, says: '' }))

/** The widget under the pointer. The crew likes to stand on top of them, so it looks behind whatever is there. */
function under(x: number, y: number) {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest('.top, .phone-bar, .edit-bar, .toasts, dialog')) return null
    const box = el.closest<HTMLElement>('[data-item]')
    if (!box) continue
    const item = activePage(useLayout.getState()).items.find((i) => i.id === box.dataset.item), w = item?.widgets[item.active] ?? item?.widgets[0]
    const card = box.querySelector<HTMLElement>('.card')
    return w && card ? { w, card, el } : null
  }
  return null
}

interface Inside {
  /** True while it is over a place of its own widget. */
  over: (e: PointerEvent) => boolean
  begin: () => void
  /** `ok` when it was let go over a place of its own. */
  end: (ok: boolean) => void
}
/**
 * Carries something with the mouse, a finger or a pen, inside its widget, to another one, or both. Escape lets go of it
 * where it was. What it can do elsewhere is in across, and the menu of the row does the same without a pointer.
 */
export function pickUp(e: Press<HTMLElement>, name: string, inside: Inside | null, thing?: () => Thing | null) {
  if (e.button) return
  const [x0, y0] = [e.clientX, e.clientY], mine = e.currentTarget.closest<HTMLElement>('.card')
  let ghost: HTMLElement | null = null, words: HTMLElement | null = null, x: Thing | null = null
  let home = false, there: { w: WidgetRef; spot: string | null } | null = null, lit: HTMLElement | null = null
  const light = (el: HTMLElement | null, no = false) => {
    if (lit !== el) { lit?.removeAttribute('data-lands'); lit = el }
    el?.setAttribute('data-lands', no ? 'no' : 'yes')
  }
  const clear = () => { light(null); there = null; if (useOver.getState().card) useOver.setState({ card: null, says: '' }); if (words) { words.textContent = ''; delete words.dataset.no } }
  const look = (px: number, py: number) => {
    const at = x && under(px, py)
    if (!at || at.card === mine) { clear(); return }
    const { key, box } = spotAt(at.w, at.el), is = would(x!, at.w, key)
    there = { w: at.w, spot: key }
    // The words go along with the pointer: a day in a calendar is too small for them, and on a card the ghost may lie over the sign.
    light(box, is.no)
    words!.textContent = is.says
    if (is.no) words!.dataset.no = ''; else delete words!.dataset.no
    const o = useOver.getState(), card = box ? null : at.card
    if (o.card !== card || o.says !== is.says || !!o.no !== !!is.no) useOver.setState({ card, says: is.says, no: is.no })
  }
  let last: [number, number] = [x0, y0]
  // The widget it is meant for may be further down the page than the screen reaches.
  let roll: ReturnType<typeof setInterval> | undefined
  const edge = () => { const y = last[1], by = y < 56 ? -9 : y > innerHeight - 56 ? 9 : 0; if (by) scrollBy(0, by) }
  const still = (d: Event) => d.preventDefault()
  const move = (p: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(p.clientX - x0, p.clientY - y0) < 6) return
      ghost = document.createElement('div'); ghost.className = 'stack-ghost'; ghost.textContent = name.slice(0, 80); ghost.setAttribute('aria-hidden', 'true')
      words = document.createElement('small'); ghost.append(words); document.body.append(ghost)
      document.documentElement.dataset.carrying = ''; getSelection()?.removeAllRanges()
      x = thing?.() ?? null; inside?.begin()
      if (x) roll = setInterval(edge, 16)
    }
    last = [p.clientX, p.clientY]
    // Near the right edge and the bottom it hangs on the other side of the pointer, so its words stay on the screen.
    ghost.style.transform = `translate(${Math.min(p.clientX, innerWidth - ghost.offsetWidth - 22)}px, ${Math.min(p.clientY, innerHeight - ghost.offsetHeight - 18)}px)`
    home = !!inside?.over(p)
    if (home) clear(); else look(p.clientX, p.clientY)
  }
  const rolled = () => { if (ghost && !home) look(...last) }
  const end = (ok: boolean) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', off); removeEventListener('keydown', esc, true); removeEventListener('scroll', rolled, true); removeEventListener('blur', off); removeEventListener('dragstart', still, true); clearInterval(roll)
    if (!ghost) return
    const to = there
    ghost.remove(); clear(); delete document.documentElement.dataset.carrying
    // Letting go is not a click on what is under the pointer.
    const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }
    addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60)
    inside?.end(ok && home)
    if (ok && !home && x && to) put(x, to.w, to.spot)
  }
  const up = () => end(true)
  const off = () => end(false)
  const esc = (k: KeyboardEvent) => { if (k.key === 'Escape' && ghost) { k.stopImmediatePropagation(); k.preventDefault(); off() } }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', off); addEventListener('keydown', esc, true); addEventListener('scroll', rolled, true); addEventListener('blur', off)
  // A picture in the row would start a drag of the browser instead.
  addEventListener('dragstart', still, true)
}
/** A row that has no order of its own to be dragged into only goes to other widgets, and only with a mouse: a finger scrolls. */
export function pickRow(e: Press<HTMLElement>, name: string, thing: () => Thing | null) {
  if (e.pointerType !== 'mouse' || useUi.getState().editing || (e.target as Element).closest('input, textarea, select, .grip')) return
  pickUp(e, name, null, thing)
}
