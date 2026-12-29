import { Command } from 'cmdk'
import { AlarmClock, Flag, ListChecks, StickyNote, Timer } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { allActions, needsDesktop } from '../core/actions'
import { parseCapture, type Capture } from '../core/capture'
import type { Mode } from '../core/types'
import { runAction, setMode, toggleDnd } from '../engine/run'
import { caps } from '../platform'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import { activeProfile, useLayout } from '../store/layout'
import { notify } from '../store/notifs'
import { useSettings } from '../store/settings'
import { openSettings, toast, ui, useUi } from '../store/ui'
import { THEMES } from '../theme/themes'
import { Icon } from './Icon'
import { DesktopBadge, Dialog } from './kit'
import { MODES } from './modes-list'

const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function saveCapture(c: Capture) {
  const d = useData.getState()
  switch (c.kind) {
    case 'task': d.addTask(c.title, c.due); toast(c.due ? `Task added for ${when(c.due)}` : 'Task added', 'good'); break
    case 'note': d.addNote(c.text); toast('Note saved', 'good'); break
    case 'reminder': d.addReminder({ title: c.title, at: c.at, priority: c.priority }); toast(`Will remind you ${when(c.at)}`, 'good'); break
    case 'deadline': d.addDeadline({ title: c.title, at: c.at }); toast(`Counting down to ${when(c.at)}`, 'good'); break
    case 'timer': d.startTimer(c.minutes, 'timer', c.label); toast(`${c.minutes} minute timer started`, 'good')
  }
}
const describe = (c: Capture) => ({
  task: () => c.kind === 'task' && `Add task: ${c.title}${c.due ? `, ${when(c.due)}` : ''}`, note: () => c.kind === 'note' && `Save note: ${c.text}`,
  reminder: () => c.kind === 'reminder' && `Remind me: ${c.title}, ${when(c.at)}`, deadline: () => c.kind === 'deadline' && `Deadline: ${c.title}, ${when(c.at)}`, timer: () => c.kind === 'timer' && `Start a ${c.minutes} minute timer${c.label ? ` for ${c.label}` : ''}`,
})[c.kind]() || ''
const GLYPH = { task: ListChecks, note: StickyNote, reminder: AlarmClock, deadline: Flag, timer: Timer }

export function Palette() {
  const open = useUi((s) => s.palette)
  const [q, setQ] = useState('')
  const deck = useDeck()
  const layout = useLayout()
  const custom = useSettings((s) => s.customThemes)
  const depth = useSettings((s) => s.depth)
  useEffect(() => { if (open) setQ('') }, [open])
  const cap = useMemo(() => parseCapture(q), [q])
  if (!open) return null
  const close = () => ui({ palette: false })
  const go = (fn: () => void) => () => { close(); fn() }
  const G = cap ? GLYPH[cap.kind] : null
  // What is on the deck's own pages comes before what is tucked away in its folders.
  const front = new Set(deck.pages.flatMap((id) => deck.boards[id]?.slots.map((s) => s.id) ?? []))
  const buttons = allActions(deck).sort((a, b) => +front.has(b.id) - +front.has(a.id))
  return (
    <Dialog open onClose={close} title="Commands" className="palette">
      <Command loop label="Commands" filter={(v, s) => { if (v.startsWith('capture')) return 2; const a = v.toLowerCase(); const b = s.toLowerCase().trim(); return a.includes(b) ? 1 - a.indexOf(b) / 200 : b.split(/\s+/).every((w) => a.includes(w)) ? 0.4 : 0 }}>
        <Command.Input data-first value={q} onValueChange={setQ} placeholder="Type a command, or: remind me to stretch in 20m" />
        <Command.List>
          <Command.Empty>{q ? 'Nothing matches. Try "task", "note", "remind me", "deadline" or "timer 10".' : ''}</Command.Empty>
          {cap && G && <Command.Item value="capture" onSelect={go(() => saveCapture(cap))}><G size={16} />{describe(cap)}</Command.Item>}
          {!cap && q.trim().length > 2 && <Command.Item value={`capture task ${q}`} onSelect={go(() => saveCapture({ kind: 'task', title: q.trim() }))}><ListChecks size={16} />Add task: {q.trim()}</Command.Item>}
          <Command.Group heading="Deck">{buttons.map((a) => {
            const off = needsDesktop(a) && !caps.commands
            return <Command.Item key={a.id} value={`${a.label} deck ${a.id}`} disabled={off} onSelect={go(() => void runAction(a.id, 'palette'))}><Icon name={a.icon} size={16} />{a.label}{off && <DesktopBadge />}</Command.Item>
          })}</Command.Group>
          <Command.Group heading="Go to">
            {layout.profiles.map((p) => <Command.Item key={p.id} value={`layout ${p.name}`} onSelect={go(() => layout.setProfile(p.id))}><Icon name={p.icon} size={16} />Layout: {p.name}</Command.Item>)}
            {activeProfile(layout).pages.map((p) => <Command.Item key={p.id} value={`page ${p.name}`} onSelect={go(() => layout.setPage(p.id))}><Icon name="app-window" size={16} />Page: {p.name}</Command.Item>)}
            {MODES.map((m) => <Command.Item key={m.id} value={`mode ${m.name}`} disabled={m.id === 'tray' && !caps.tray} onSelect={go(() => setMode(m.id as Mode))}><Icon name={m.icon} size={16} />{m.name}{m.id === 'tray' && !caps.tray && <DesktopBadge />}</Command.Item>)}
          </Command.Group>
          <Command.Group heading="Do">
            <Command.Item onSelect={go(() => ui({ sheet: 'signals' }))}><Icon name="bell" size={16} />Open signals</Command.Item>
            <Command.Item onSelect={go(() => ui({ editing: true }))}><Icon name="layout-grid" size={16} />Edit this layout</Command.Item>
            <Command.Item onSelect={go(() => ui({ sheet: 'widgets', editing: true }))}><Icon name="sparkles" size={16} />Add a widget</Command.Item>
            <Command.Item onSelect={go(() => toggleDnd('toggle'))}><Icon name="bell-off" size={16} />Toggle do not disturb</Command.Item>
            <Command.Item value={depth === '2d' ? 'switch to 3d look' : 'switch to 2d look pixel sprites flat'} onSelect={go(() => useSettings.getState().set({ depth: depth === '2d' ? '3d' : '2d' }))}><Icon name="sparkles" size={16} />Switch to {depth === '2d' ? '3D' : '2D'}</Command.Item>
            <Command.Item onSelect={go(() => ui({ sheet: 'tokens' }))}><Icon name="chart-column" size={16} />Token log and costs</Command.Item>
            <Command.Item onSelect={go(() => testSignal())}><Icon name="send" size={16} />Send a test signal</Command.Item>
            <Command.Item onSelect={go(() => openSettings('general'))}><Icon name="settings" size={16} />Settings</Command.Item>
          </Command.Group>
          <Command.Group heading="Themes">{[...THEMES, ...custom].map((t) => <Command.Item key={t.id} value={`theme ${t.name}`} onSelect={go(() => useSettings.getState().set({ theme: t.id, background: null }))}><span className="theme-dot" style={{ background: `linear-gradient(135deg, ${t.colors.bg} 50%, ${t.colors.accent} 50%)` }} />{t.name}</Command.Item>)}</Command.Group>
        </Command.List>
      </Command>
    </Dialog>
  )
}

export function testSignal(priority: 'low' | 'normal' | 'high' | 'urgent' = 'high') {
  const words = { low: 'A quiet one', normal: 'Test signal', high: 'Ship on the horizon', urgent: 'All hands on deck' }
  notify({ title: words[priority], body: 'This is a test. Real signals look just like it.', source: 'Test', kind: priority === 'urgent' ? 'warning' : 'info', priority })
}
