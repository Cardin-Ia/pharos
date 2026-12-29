import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useDeck } from '../store/deck'
import { useLayout, WIDGET_TYPES } from '../store/layout'
import { settled } from '../store/persist'
import { useSettings } from '../store/settings'
import { toast, ui, useUi } from '../store/ui'
import { change } from '../store/undo'
import { onlyDesktop, WIDGETS } from '../widgets'
import { setDemo } from '../platform/storage'
import { Icon } from './Icon'
import { Button, DesktopBadge, Dialog } from './kit'

export function WidgetSheet() {
  const open = useUi((s) => s.sheet === 'widgets')
  const add = useLayout((s) => s.addWidget)
  if (!open) return null
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title="Add a widget" className="drawer">
      <ul className="picker">{WIDGET_TYPES.map((t) => {
        const w = WIDGETS[t]
        const off = onlyDesktop(t)
        return <li key={t}><button type="button" onClick={() => { let id = ''; change(`Add ${w.name}`, () => { id = add(t, w.size) }); toast(`${w.name} added`, 'good'); setTimeout(() => document.querySelector(`[data-item="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80) }}><span className="glyph"><Icon name={w.icon} size={20} /></span><span><b>{w.name} {off && <DesktopBadge />}</b><small>{w.about}</small></span><Plus size={16} /></button></li>
      })}</ul>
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
    <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) ask.done(v) }}><input data-first aria-label={ask.title} value={v} maxLength={40} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} /></form></Dialog>
}

export function OutputBox() {
  const out = useUi((s) => s.output)
  if (!out) return null
  return <Dialog open onClose={() => ui({ output: null })} title={out.title} className="wide"><pre className="code tall">{out.text || 'It finished without printing anything.'}</pre></Dialog>
}

export const Toasts = () => {
  const list = useUi((s) => s.toasts)
  return <div className="toasts" role="status" popover="manual" ref={(el) => { if (!el) return; if (list.length) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover() } else if (el.matches(':popover-open')) el.hidePopover() }}>{list.map((t) => <p key={t.id} className={t.tone}>{t.text}</p>)}</div>
}

export function Welcome() {
  const { welcomed, set } = useSettings()
  const [name, setName] = useState('')
  const [starters, setStarters] = useState(false)
  if (welcomed) return null
  const start = () => { if (starters) useDeck.getState().addStarters(); set({ welcomed: true, name: name.trim() }) }
  return (
    <Dialog open onClose={start} title="Welcome aboard" className="ask welcome" footer={<><Button onClick={() => { start(); void settled().then(() => setDemo(true)) }}>Look around with demo data</Button><span className="grow" /><Button tone="main" onClick={start}>Start fresh</Button></>}>
      <p>Pharos keeps watch over your day: deadlines, messages, tasks, tokens and shortcuts. Everything stays on this device.</p>
      <form onSubmit={(e) => { e.preventDefault(); start() }}><label className="f"><span>What should it call you? You can skip this.</span><input data-first value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={starters} onChange={(e) => setStarters(e.target.checked)} /> Put a few ready-made buttons on my deck: timers, looks, layouts and two websites.</label></form>
    </Dialog>
  )
}
