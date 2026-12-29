import { spot } from './reveal'
import { Plus, Search } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLayout } from '../store/layout'
import { toast, ui, useUi } from '../store/ui'
import { change } from '../store/undo'
import { onlyDesktop, WIDGETS } from '../widgets'
import type { Shelf } from '../widgets/extra'
import { Icon } from './Icon'
import { cx, Button, DesktopBadge, Dialog } from './kit'

const SHELVES: Shelf[] = ['Day', 'Get things done', 'School and work', 'Code', 'Music and video', 'News and money', 'Going out', 'Handy', 'Pharos']
export function WidgetSheet() {
  const open = useUi((s) => s.sheet === 'widgets')
  return open ? <Picker /> : null
}
function Picker() {
  const add = useLayout((s) => s.addWidget)
  const [q, setQ] = useState('')
  const all = Object.entries(WIDGETS).filter(([, w]) => q.toLowerCase().split(/\s+/).every((x) => `${w.name} ${w.about} ${w.shelf} ${w.words ?? ''}`.toLowerCase().includes(x)))
  const put = (t: string) => {
    const w = WIDGETS[t]!
    let id = ''
    change(`Add ${w.name}`, () => { id = add(t, w.size) })
    toast(`${w.name} added`, 'good')
    spot(id)
  }
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title="Add a widget" className="drawer">
      <label className="find wide"><Search size={15} aria-hidden /><input data-first aria-label="Find a widget" placeholder={`Find one of ${Object.keys(WIDGETS).length}`} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!all.length && <p className="quiet">No widget like that. The widget builder can make one from any web service.</p>}
      {SHELVES.map((shelf) => {
        const here = all.filter(([, w]) => w.shelf === shelf)
        return here.length > 0 && <section key={shelf} className="shelf"><h3>{shelf}</h3><ul className="picker">{here.map(([t, w]) => (
          <li key={t}><button type="button" onClick={() => put(t)}><span className="glyph" aria-hidden><Icon name={w.icon} size={20} /></span><span><b>{w.name}{onlyDesktop(t) && <DesktopBadge />}</b><small>{w.about}</small></span><Plus size={16} aria-hidden /></button></li>
        ))}</ul></section>
      })}
    </Dialog>
  )
}

export function AskBox() {
  const ask = useUi((s) => s.ask)
  if (!ask) return null
  return (
    <Dialog open onClose={() => ask.done(false)} title={ask.title} className="ask" footer={<><span className="grow" /><Button data-first onClick={() => ask.done(false)}>Cancel</Button><Button tone={ask.danger ? 'danger' : 'main'} onClick={() => ask.done(true)}>{ask.yes}</Button></>}>
      <p>{ask.body}</p>{ask.code && <pre className="code">{ask.code}</pre>}
    </Dialog>
  )
}

export function TextBox() {
  const ask = useUi((s) => s.askText)
  return ask ? <TextIn key={ask.title} /> : null
}
function TextIn() {
  const ask = useUi((s) => s.askText)!
  const [v, setV] = useState(ask.value)
  return <Dialog open onClose={() => ask.done(null)} title={ask.title} className="ask" footer={<><span className="grow" /><Button onClick={() => ask.done(null)}>Cancel</Button><Button tone="main" disabled={!v.trim()} onClick={() => ask.done(v)}>{ask.yes}</Button></>}>
    <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) ask.done(v) }}><input data-first aria-label={ask.title} value={v} maxLength={ask.max ?? 40} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} /></form></Dialog>
}

export function OutputBox() {
  const out = useUi((s) => s.output)
  if (!out) return null
  return <Dialog open onClose={() => ui({ output: null })} title={out.title} className="wide"><pre className="code tall">{out.text || 'It finished without printing anything.'}</pre></Dialog>
}

export const Toasts = () => {
  const list = useUi((s) => s.toasts)
  const [host, set] = useState<Element>(document.body)
  // Nothing outside an open dialog can be pressed, so "Undo" has to stand inside the one on top.
  useLayoutEffect(() => {
    if (!list.length) return
    const look = () => set([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body)
    look()
    const o = new MutationObserver(look)
    o.observe(document.body, { childList: true })
    return () => o.disconnect()
  }, [list])
  return createPortal(<div className="toasts" role="status" popover="manual" ref={(el) => { if (!el?.isConnected) return; if (list.length) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover() } else if (el.matches(':popover-open')) el.hidePopover() }}>{list.map((t) => <p key={t.id} className={cx(t.tone, t.action && 'has-do')}>{t.text}{t.action && <button type="button" onClick={() => { t.action!.run(); ui((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })) }}>{t.action.label}</button>}</p>)}</div>, host)
}
