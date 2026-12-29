import { GripVertical, Plus } from 'lucide-react'
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent as Press, type ReactNode } from 'react'
import { both } from '../../../core/both'
import { dayName, WEEK } from '../../../core/classes'
import { everyWidget, useContents } from '../../../store/contents'
import { useLayout } from '../../../store/layout'
import { getPicture, sweep } from '../../../store/pictures'
import { useThings } from '../../../store/things'
import { toast } from '../../../store/ui'
import { Button, cx, Dialog, IconButton, Radios } from '../../../ui/kit'
import { ThisWidget } from '../../options'

/** The id of this widget. What it holds goes by it. */
export const useWidgetId = (kind: string) => useContext(ThisWidget)?.id ?? kind
/** Every widget there is on any page, in any layout, and in any mode. */
export const useAllWidgets = () => { const profiles = useLayout((s) => s.profiles); const by = useContents((s) => s.by); return new Set(everyWidget(profiles, by).map((w) => w.id)) }

/** The room a widget has, for the few choices that a stylesheet cannot make. */
export function useBox<T extends HTMLElement>() {
  // Kept as state, as the element is not there yet while a widget is still empty.
  const [at, ref] = useState<T | null>(null)
  const [box, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = at?.closest<HTMLElement>('.card-body') ?? at
    if (!el) return
    const read = () => { const s = getComputedStyle(el); const w = Math.round(el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)); const h = Math.round(el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)); set((o) => (o.w === w && o.h === h ? o : { w, h })) }
    read()
    const o = new ResizeObserver(read)
    o.observe(el)
    return () => o.disconnect()
  }, [at])
  return [ref, box] as const
}

export function Edit({ title, onClose, onSave, onDelete, can = true, yes = 'Save', children }: { title: string; onClose: () => void; onSave: () => void; onDelete?: () => void; can?: boolean; yes?: string; children: ReactNode }) {
  const id = useId()
  return (
    <Dialog open onClose={onClose} title={title} className="editor" footer={<>{onDelete && <Button tone="danger" onClick={() => { onClose(); onDelete() }}>Delete</Button>}<span className="grow" /><Button onClick={onClose}>Cancel</Button><Button tone="main" type="submit" form={id} disabled={!can}>{yes}</Button></>}>
      <form id={id} className="fields" onSubmit={(e) => { e.preventDefault(); if (can) { onSave(); onClose() } }}>{children}</form>
    </Dialog>
  )
}
export const F = ({ name, children, wide, hint }: { name: string; children: ReactNode; wide?: boolean; hint?: string }) => <label className={cx('f', wide && 'all')}><span>{name}</span>{children}{hint && <small className="quiet">{hint}</small>}</label>

/** Seven switches, Monday first. */
export const Days = ({ value, set, label }: { value: number[]; set: (d: number[]) => void; label: string }) => (
  <div className="daypick" role="group" aria-label={label}>{WEEK.map((d) => <button key={d} type="button" aria-pressed={value.includes(d)} aria-label={dayName(d, 'long')} onClick={() => set(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())}>{dayName(d, 'short')}</button>)}</div>
)

export const Tints = ({ value, set, label = 'Color' }: { value: number; set: (n: number) => void; label?: string }) => (
  <Radios className="tints" label={label}>{[0, 1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`Color ${n + 1}`} data-tint={n} onClick={() => set(n)} />)}</Radios>
)

/** The box at the top of a list. It keeps what was typed when `add` gives false. */
export function AddLine({ hint, label, add, focus }: { hint: string; label: string; add: (text: string) => void | false; focus?: boolean }) {
  const [text, set] = useState('')
  return <form className="addline" onSubmit={(e) => { e.preventDefault(); if (text.trim() && add(text.trim()) !== false) set('') }}><input autoFocus={focus} placeholder={hint} aria-label={label} value={text} onChange={(e) => set(e.target.value)} /><IconButton label="Add" type="submit" disabled={!text.trim()}><Plus size={16} /></IconButton></form>
}

/**
 * Carries something to another place with the mouse, a finger or a pen. Places are marked with the attribute. Escape lets
 * go of it where it was. The keyboard has its own way, see Grip and the board of applications.
 */
export function useCarry(attr: string, land: (id: string, onto: string) => void) {
  const [held, set] = useState<{ id: string; over: string | null } | null>(null)
  const latest = useRef(land)
  latest.current = land
  const start = (id: string, name: string, /** A finger on the card itself scrolls, so only its handle carries. */ mouse = false) => (e: Press<HTMLElement>) => {
    if (e.button || (mouse && e.pointerType !== 'mouse')) return
    const [x0, y0] = [e.clientX, e.clientY]
    const root = e.currentTarget.closest('.card-body') ?? document
    let ghost: HTMLElement | null = null
    let over: string | null = null
    const move = (x: PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(x.clientX - x0, x.clientY - y0) < 6) return
        ghost = document.createElement('div'); ghost.className = 'stack-ghost'; ghost.textContent = name; document.body.append(ghost)
        set({ id, over: null })
      }
      ghost.style.transform = `translate(${x.clientX}px, ${x.clientY}px)`
      const hit = document.elementFromPoint(x.clientX, x.clientY)?.closest(`[${attr}]`)
      const to = hit && root.contains(hit) ? hit.getAttribute(attr) : null
      if (to !== over) { over = to; set({ id, over }) }
    }
    const end = (ok: boolean) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', off); removeEventListener('keydown', esc, true)
      if (!ghost) return
      ghost.remove(); set(null)
      // Letting go is not a click on what is under the pointer.
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60)
      if (ok && over !== null) latest.current(id, over)
    }
    const up = () => end(true)
    const off = () => end(false)
    const esc = (k: globalThis.KeyboardEvent) => { if (k.key === 'Escape' && ghost) { k.stopImmediatePropagation(); k.preventDefault(); off() } }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', off); addEventListener('keydown', esc, true)
  }
  return { held, start }
}

/** The handle of a row. Drag it, or use the up and down arrows. */
export function Grip({ name, id, ids, move, start }: { name: string; id: string; ids: string[]; move: (id: string, onto: string) => void; start: (id: string, name: string) => (e: Press<HTMLElement>) => void }) {
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    const onto = ids[ids.indexOf(id) + by]
    const me = e.currentTarget
    if (onto) { move(id, onto); requestAnimationFrame(() => me.focus()) }
  }
  return <button type="button" className="icon-btn grip" aria-label={`Move ${name}. Drag it, or use the up and down arrows.`} title="Drag to move" onPointerDown={start(id, name)} onKeyDown={key}><GripVertical size={14} aria-hidden /></button>
}

export const Bar = ({ part, label }: { part: number; label?: string }) => <span className="fillbar" {...(label ? { role: 'progressbar', 'aria-label': label, 'aria-valuenow': Math.round(part * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 } : { 'aria-hidden': true })}><i style={{ width: `${part * 100}%` }} /></span>

/** What widgets that were taken away still hold, for a new empty one to pick up again. */
export function LeftOver({ list, use, bin }: { list: { id: string; name: string }[]; use: (id: string) => void; bin: (id: string) => void }) {
  if (!list.length) return null
  return (
    <details className="leftover"><summary>From widgets you took away ({list.length})</summary>
      <ul>{list.slice(0, 12).map((x) => <li key={x.id}><span>{x.name}</span><button type="button" className="link" onClick={() => use(x.id)}>Bring back</button><button type="button" className="link" onClick={() => bin(x.id)}>Delete</button></li>)}</ul>
    </details>
  )
}
/** Input fields for a day hold "2026-12-29", and nothing when it is left empty. */
export const DayInput = ({ value, set, label, required }: { value?: string; set: (v: string | undefined) => void; label?: string; required?: boolean }) => <input type="date" aria-label={label} required={required} value={value ?? ''} onChange={(e) => set(e.target.value || undefined)} />

/** A box that saves after a short pause in typing, and right away when it is left or closed. */
export const Writing = (p: Text & { /** The id of what is written. Another one gets a box of its own. */ of: string }) => <Box key={p.of} {...p} />
interface Text { text: string; save: (t: string) => void; label: string; hint: string; mono?: boolean }
function Box({ text, save, label, hint, mono }: Text) {
  const [v, setV] = useState(text)
  const wait = useRef<{ t: ReturnType<typeof setTimeout>; text: string; base: string; save: typeof save } | null>(null)
  const theirs = useRef(text)
  theirs.current = text
  const flush = () => { const w = wait.current; if (!w) return; clearTimeout(w.t); wait.current = null; const t = both(w.base, w.text, theirs.current); if (t !== w.text) setV(t); w.save(t) }
  // Text changed in another window shows up here, unless this one is in the middle of a change.
  useEffect(() => { if (!wait.current) setV(text) }, [text])
  useEffect(() => { addEventListener('pagehide', flush); return () => { removeEventListener('pagehide', flush); flush() } }, [])
  return <textarea className={cx('writing', mono && 'mono')} aria-label={label} placeholder={hint} value={v} maxLength={1_000_000} onBlur={flush} onChange={(e) => {
    const next = e.target.value
    setV(next)
    if (wait.current) clearTimeout(wait.current.t)
    // It goes where it was typed, also when this widget has become another one before it is saved.
    wait.current = { text: next, base: wait.current?.base ?? text, save, t: setTimeout(flush, 400) }
  }} />
}
/** Copies text and says so. */
export const copy = (text: string, what = 'Copied') => navigator.clipboard.writeText(text).then(() => toast(what, 'good'), () => toast('The browser did not allow copying.', 'bad'))

/** The address of a kept picture, undefined while it is looked up, and null when it is no longer on this device. */
export function usePicture(id: string | undefined): string | null | undefined {
  const [got, set] = useState<{ id: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!id) return
    let url: string | null = null
    let off = false
    void getPicture(id).catch(() => null).then((b) => { if (off) return; url = b && URL.createObjectURL(b); set({ id, url }) })
    return () => { off = true; if (url) URL.revokeObjectURL(url) }
  }, [id])
  useEffect(() => sweep(() => { const s = useThings.getState(); return new Set([...s.photos, ...s.clips].map((x) => x.id)) }), [])
  return got?.id === id ? got?.url : undefined
}
/** Lets go of files, links and text on a widget. */
export function useDrop(take: (d: DataTransfer) => void) {
  const [over, set] = useState(false)
  return {
    over,
    drop: {
      onDragOver: (e: DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!over) set(true) },
      onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) set(false) },
      onDrop: (e: DragEvent) => { e.preventDefault(); set(false); take(e.dataTransfer) },
    },
  }
}
export const picturesOf = (d: DataTransfer) => [...d.files].filter((f) => f.type.startsWith('image/'))
