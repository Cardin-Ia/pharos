import { Monitor, X } from 'lucide-react'
import { pullDown } from './pull'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Btn = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'plain' | 'main' | 'danger'; small?: boolean }
export const Button = ({ tone = 'plain', small, className, ...p }: Btn) => <button type="button" className={cx('btn', tone, small && 'small', className)} {...p} />
export const IconButton = ({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button type="button" className={cx('icon-btn', className)} aria-label={label} title={label} {...p} />
)

export const DesktopBadge = ({ why }: { why?: string }) => (
  <span className="desktop-badge" title={why ?? 'This works in the Pharos desktop app for Windows and Mac.'}><Monitor size={11} aria-hidden /> Desktop app</span>
)

/** Figures that count down. Each sits in a cell of its own, so the rest does not shift when one changes. */
export const Digits = ({ children }: { children: string }) => <span className="digits">{[...children].map((c, i) => <i key={i} className={/\d/.test(c) ? 'n' : undefined}>{c}</i>)}</span>

export function Switch({ on, set, label, disabled }: { on: boolean; set: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" disabled={disabled} onClick={() => set(!on)}><i /></button>
}

/** One line in a settings panel: words on the left, the control on the right. */
export function Row({ title, hint, children, badge, wide, peek }: { title: ReactNode; hint?: ReactNode; children?: ReactNode; badge?: boolean; wide?: boolean; /** A small picture of what it does now. */ peek?: ReactNode }) {
  return (
    <div className={cx('row', wide && 'wide')}>
      <div className="row-text"><b>{title} {badge && <DesktopBadge />}</b>{hint && <small>{hint}</small>}</div>
      {children && <div className="row-control">{children}</div>}
      {peek}
    </div>
  )
}

export function Slider({ value, set, min, max, step, label, show }: { value: number; set: (v: number) => void; min: number; max: number; step: number; label: string; show?: (v: number) => string }) {
  return (
    <label className="slider">
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => set(+e.target.value)} />
      <output>{show ? show(value) : value}</output>
    </label>
  )
}

/**
 * A set of choices where one is on. Tab lands on the one that is on, arrow keys go through the rest.
 * With `manual` the arrows only move, for choices that do something bigger than change a look.
 */
export function Radios({ label, className, manual, children }: { label: string; className?: string; manual?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const all = () => [...box.current!.querySelectorAll<HTMLElement>('[role=radio]:not(:disabled)')]
  useLayoutEffect(() => {
    const list = all()
    const on = list.find((r) => r.getAttribute('aria-checked') === 'true') ?? list[0]
    for (const r of list) r.tabIndex = r === on ? 0 : -1
  })
  return (
    <div ref={box} className={className} role="radiogroup" aria-label={label} onKeyDown={(e) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      const list = all()
      const i = list.indexOf(e.target as HTMLElement)
      if (!by || i < 0) return
      e.preventDefault()
      const next = list[(i + by + list.length) % list.length]!
      next.focus()
      if (!manual) next.click()
    }}>{children}</div>
  )
}

/** Lets a chart be read with the arrow keys, one value at a time. Put the result on the chart and show the value it lands on. */
export const chartKeys = (count: number, at: number | null, set: (i: number | null) => void) => ({
  tabIndex: 0,
  onFocus: () => { if (at === null) set(count - 1) },
  onBlur: () => set(null),
  onKeyDown: (e: React.KeyboardEvent) => {
    const i = at ?? count - 1
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: count - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault(); e.stopPropagation()
    set(Math.min(count - 1, Math.max(0, to)))
  },
})

export function Segmented<T extends string>({ value, set, options, label }: { value: T; set: (v: T) => void; options: { id: T; name: ReactNode; disabled?: boolean }[]; label: string }) {
  return (
    <Radios className="segmented" label={label}>
      {options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={o.disabled} onClick={() => set(o.id)}>{o.name}</button>)}
    </Radios>
  )
}

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="empty"><b>{title}</b>{children && <p>{children}</p>}{action}</div>
)

/** A modal built on the browser's own dialog, so focus, Escape and screen readers just work. */
export function Dialog({ open, onClose, title, children, className, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (open && d && !d.open) {
      d.showModal()
      // The browser would pick the close button. The field that matters comes first instead.
      d.querySelector<HTMLElement>('[data-first]')?.focus()
    }
    return () => { if (d?.open) d.close() }
  }, [open])
  if (!open) return null
  return createPortal(
    <dialog ref={ref} className={cx('dialog', className)} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onPointerDown={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="dialog-in">
        <i className="sheet-grab" aria-hidden onPointerDown={pullDown(ref, onClose)} />
        <header onPointerDown={pullDown(ref, onClose)}><h2 id={id}>{title}</h2><IconButton label="Close" onClick={onClose}><X size={18} /></IconButton></header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>,
    document.body,
  )
}

export interface MenuItem { label: ReactNode; icon?: ReactNode; run?: () => void; danger?: boolean; disabled?: boolean; note?: ReactNode; checked?: boolean; key?: string; /** Only words, to say what the ones below are. */ head?: boolean }
/** A button with a dropdown. Arrow keys move, Escape closes, and it stays on screen. */
export function Menu({ trigger, items, label, className, align = 'end' }: { trigger: ReactNode; items: (MenuItem | 'line')[]; label: string; className?: string; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!open || !btn.current || !box.current) return
    const r = btn.current.getBoundingClientRect()
    const m = box.current
    const w = m.offsetWidth
    const h = m.offsetHeight
    m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, align === 'end' ? r.right - w : r.left))}px`
    m.style.top = `${r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`
    m.style.visibility = 'visible'
    m.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
  }, [open, align])
  useEffect(() => {
    if (!open) return
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', off, true)
    return () => removeEventListener('pointerdown', off, true)
  }, [open])
  const close = () => { setOpen(false); btn.current?.focus() }
  return (
    <>
      <button ref={btn} type="button" className={className ?? 'icon-btn'} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>{trigger}</button>
      {open && createPortal(
        <div ref={box} className="menu" role="menu" aria-label={label} style={{ visibility: 'hidden' }} onKeyDown={(e) => {
          const all = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')]
          const i = all.indexOf(document.activeElement as HTMLElement)
          if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length]?.focus() }
          if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length]?.focus() }
          if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); close() }
        }}>
          {items.map((it, i) => it === 'line' ? <hr key={i} /> : it.head ? <p key={it.key ?? i} className="menu-head">{it.label}</p> : (
            <button key={it.key ?? i} type="button" role={it.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={it.checked} className={cx(it.danger && 'danger', it.checked && 'on')} disabled={it.disabled} onClick={() => { close(); it.run?.() }}>
              <span className="mi">{it.icon}</span><span className="ml">{it.label}</span>{it.note && <span className="mn">{it.note}</span>}
            </button>
          ))}
        </div>, btn.current?.closest('dialog') ?? document.body,
      )}
    </>
  )
}

/** Re-renders on a steady beat, and rests while the page is hidden. */
export function useNow(every = 1000) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const go = () => {
      if (!document.hidden) set(Date.now())
      t = setTimeout(go, every - (Date.now() % every) + 4)
    }
    t = setTimeout(go, every - (Date.now() % every) + 4)
    const back = () => { if (!document.hidden) set(Date.now()) }
    document.addEventListener('visibilitychange', back)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', back) }
  }, [every])
  return now
}

export function ago(ts: number, now = Date.now()) {
  const s = Math.max(0, (now - ts) / 1000)
  if (s < 50) return 'now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`
  if (s < 86400) return `${Math.round(s / 3600)}h`
  if (s < 604800) return `${Math.round(s / 86400)}d`
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
export const timeOf = (t: number, h24: boolean) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !h24 })
export const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: n < 1000 ? 0 : 1 }).format(n)
export const money = (n: number) => n > 0 && n < 0.005 ? 'under $0.01' : new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n)
export const bytes = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(1)} TB` : n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1)} GB` : `${Math.round(n / 1e6)} MB`)
/** Value for a datetime-local input. */
export const localInput = (t: number) => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16) }
export function pickFile(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const i = document.createElement('input')
    i.type = 'file'; i.accept = accept; i.multiple = multiple
    i.onchange = () => resolve([...(i.files ?? [])])
    i.oncancel = () => resolve([])
    i.click()
  })
}
