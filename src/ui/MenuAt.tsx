import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { buzz } from '../phone/buzz'
import { cx, type MenuItem } from './kit'

/** The same menu as behind a button, but where the pointer or the finger is. */
export function MenuAt({ at, items, label, close }: { at: { x: number; y: number }; items: (MenuItem | 'line')[]; label: string; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const from = useRef(document.activeElement as HTMLElement | null)
  useLayoutEffect(() => {
    const m = box.current!
    m.style.left = `${Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, at.x))}px`
    m.style.top = `${Math.max(8, at.y + m.offsetHeight > innerHeight - 8 ? at.y - m.offsetHeight : at.y)}px`
    m.style.visibility = 'visible'
    m.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
  }, [at])
  useEffect(() => {
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', off, true); addEventListener('blur', close); addEventListener('scroll', off, true)
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('blur', close); removeEventListener('scroll', off, true) }
  }, [close])
  const leave = () => { close(); from.current?.focus?.() }
  return createPortal(
    <div ref={box} className="menu held" role="menu" aria-label={label} style={{ visibility: 'hidden' }} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => {
      const all = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')]
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (by) { e.preventDefault(); all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus() }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); leave() }
    }}>
      <p className="menu-of" aria-hidden>{label.replace(/^Options for /, '')}</p>
      {items.map((it, i) => it === 'line' ? <hr key={i} /> : <button key={it.key ?? i} type="button" role="menuitem" className={cx(it.danger && 'danger')} disabled={it.disabled} onClick={() => { leave(); it.run?.() }}><span className="mi">{it.icon}</span><span className="ml">{it.label}</span></button>)}
    </div>, document.body)
}

/** Things that do something of their own when they are held or pressed with the other button. */
const OWN = 'input, textarea, select, a, iframe, video, [contenteditable], [role=slider], [draggable=true], [data-sideways]'
const HOLD = 520
/** Right click, the menu key and a long press all ask for the same menu. */
export function useMenuAt(open: (at: { x: number; y: number }) => void, /** For a button, which is held to get more than its press gives. */ button = false) {
  const held = useRef<{ t: number; x: number; y: number } | null>(null)
  const last = useRef(0)
  const drop = () => { if (held.current) clearTimeout(held.current.t); held.current = null }
  useEffect(() => drop, [])
  const show = (x: number, y: number) => { drop(); if (Date.now() - last.current < 700) return; last.current = Date.now(); buzz(); open({ x, y }) }
  return {
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      // Text that is marked and fields keep the menu of the browser, for copying and spelling.
      // A dialog of the widget lies somewhere else on the page, and is none of this.
      if (!e.currentTarget.contains(e.target as Node) || (e.target as Element).closest(OWN) || String(getSelection() ?? '')) return
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      const key = !e.clientX && !e.clientY
      show(key ? r.left + 24 : e.clientX, key ? r.top + 24 : e.clientY)
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      drop()
      if (e.pointerType !== 'touch' || !e.isPrimary || !e.currentTarget.contains(e.target as Node) || (e.target as Element).closest(button ? OWN : `${OWN}, button`)) return
      const { clientX: x, clientY: y } = e
      held.current = { x, y, t: window.setTimeout(() => {
        // Letting go is not a press on what lies underneath.
        const stop = (c: Event) => { c.preventDefault(); c.stopPropagation() }
        // The browser still sends a mouse press afterwards, which would take the focus out of the menu.
        for (const w of ['mousedown', 'click']) addEventListener(w, stop, { capture: true, once: true })
        addEventListener('pointerup', () => setTimeout(() => { for (const w of ['mousedown', 'click']) removeEventListener(w, stop, true) }, 80), { once: true })
        show(x, y)
      }, HOLD) }
    },
    onPointerMove: (e: React.PointerEvent) => { const h = held.current; if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 9) drop() },
    onPointerUp: drop, onPointerCancel: drop,
  }
}
