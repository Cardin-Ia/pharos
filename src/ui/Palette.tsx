import { Command } from 'cmdk'
import { AlarmClock, Flag, ListChecks, StickyNote, Timer } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { allActions, needsDesktop } from '../core/actions'
import { answerAgenda, answerDue, answerFocus, answerWeather, isQuestion, maybes, parseAsk, type Ask, type Reply } from '../core/ask'
import { parseCapture, type Capture } from '../core/capture'
import { ringsAnyway } from '../core/notify'
import { dueWordsAt } from '../core/when'
import type { Mode } from '../core/types'
import { useFeed } from '../engine/feeds'
import { runAction, setMode, toggleDnd } from '../engine/run'
import { caps } from '../platform'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import { activeProfile, useLayout } from '../store/layout'
import { notify } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { openSettings, toast, ui, useUi } from '../store/ui'
import { THEMES } from '../theme/themes'
import { Icon } from './Icon'
import { DesktopBadge, Dialog } from './kit'
import { MODES } from './modes-list'
import { reveal } from './reveal'

const when = (t: number, allDay?: boolean) => dueWordsAt(t, Date.now(), { h24: settings().clock24, allDay })
/** Said whenever something is set for a quiet moment, so nobody has to wonder. */
const rings = (t: number) => { const s = ringsAnyway(t, settings()); return s && ` ${s}` }

export function saveCapture(c: Capture) {
  const d = useData.getState()
  switch (c.kind) {
    case 'task': d.addTask(c.title, c.due, c.dueDay); toast(c.due ? `Task added, due ${when(c.due, c.dueDay)}` : 'Task added', 'good'); break
    case 'note': d.addNote(c.text); toast('Note saved', 'good'); break
    case 'reminder': d.addReminder({ title: c.title, at: c.at, priority: c.priority }); toast(`Will remind you ${when(c.at)}.${rings(c.at)}`, 'good'); break
    case 'deadline': d.addDeadline({ title: c.title, at: c.at }); toast(`Deadline set ${when(c.at)}`, 'good'); break
    case 'timer': d.startTimer(c.minutes, 'timer', c.label); toast(`${c.minutes} minute timer started.${rings(Date.now() + c.minutes * 60e3)}`, 'good')
  }
}
const describe = (c: Capture) => ({
  task: () => c.kind === 'task' && `Add task: ${c.title}${c.due ? `, due ${when(c.due, c.dueDay)}` : ''}`, note: () => c.kind === 'note' && `Save note: ${c.text}`,
  reminder: () => c.kind === 'reminder' && `Remind me: ${c.title}, ${when(c.at)}`, deadline: () => c.kind === 'deadline' && `Deadline: ${c.title}, ${when(c.at)}`, timer: () => c.kind === 'timer' && `Start a ${c.minutes} minute timer${c.label ? ` for ${c.label}` : ''}`,
})[c.kind]() || ''
/** An answer in the command bar itself. Pressing Enter on it goes to the widget it came from. */
function Answer({ ask, go }: { ask: Ask; go: (fn: () => void) => () => void }) {
  const weather = ask.kind === 'weather'
  const feed = useFeed(weather ? 'weather' : 'calendar')
  const { tasks, deadlines, focusLog } = useData()
  const { place, celsius, clock24 } = useSettings()
  const now = Date.now()
  let r: Reply | null = null
  if (ask.kind === 'weather') {
    if (feed.data) r = answerWeather(ask, feed.data as Parameters<typeof answerWeather>[1], { place: place?.name ?? '', celsius, h24: clock24 })
    else if (!place) return <Command.Item value="answer place" onSelect={go(() => openSettings('general'))}><Icon name="cloud-sun" size={18} /><span className="answer"><b>Which town?</b><small>Pick your town in Settings and this answers right here.</small></span></Command.Item>
  } else {
    const f = { tasks, deadlines, focusLog, h24: clock24, events: (feed.data as { events: Parameters<typeof answerAgenda>[1]['events'] } | null)?.events ?? null }
    r = ask.kind === 'due' ? answerDue(ask, f, now) : ask.kind === 'agenda' ? answerAgenda(ask, f, now, feed) : answerFocus(ask, f)
  }
  const icon = { weather: 'cloud-sun', due: 'flag', agenda: 'calendar', focus: 'timer' }[ask.kind]
  return (
    <Command.Item value="answer" onSelect={go(() => { if (r) reveal(r.widget) })}><Icon name={icon} size={18} />
      <span className="answer" aria-live="polite"><b>{r?.title ?? (feed.error || 'Looking')}</b>{r?.lines.map((l, i) => <small key={i}>{l}</small>)}</span></Command.Item>
  )
}

const GLYPH = { task: ListChecks, note: StickyNote, reminder: AlarmClock, deadline: Flag, timer: Timer }

export function Palette() {
  const open = useUi((s) => s.palette)
  const [q, setQ] = useState('')
  const deck = useDeck()
  const layout = useLayout()
  const custom = useSettings((s) => s.customThemes)
  const depth = useSettings((s) => s.depth)
  useEffect(() => { if (open) { setQ(''); setAt('') } }, [open])
  const asked = useMemo(() => parseAsk(q), [q])
  const cap = useMemo(() => (asked ? null : parseCapture(q)), [q, asked])
  const maybe = useMemo(() => (asked || cap ? [] : maybes(q)), [q, asked, cap])
  const [at, setAt] = useState('')
  /** True once the person moved the highlight themselves. Until then a guess is never the thing Enter would do. */
  const chose = useRef(false)
  /** A new name each time, or the list would not notice that its own pick was turned down. */
  const none = useRef(0)
  if (!open) return null
  const close = () => ui({ palette: false })
  const go = (fn: () => void) => () => { close(); fn() }
  const G = cap ? GLYPH[cap.kind] : null
  // What is on the deck's own pages comes before what is tucked away in its folders.
  const front = new Set(deck.pages.flatMap((id) => deck.boards[id]?.slots.map((s) => s.id) ?? []))
  const buttons = allActions(deck).sort((a, b) => +front.has(b.id) - +front.has(a.id))
  return (
    <Dialog open onClose={close} title="Commands" className="palette">
      <Command loop label="Commands" value={at} onValueChange={(v) => setAt(v.startsWith('maybe') && !chose.current ? `none ${++none.current}` : v)} onKeyDownCapture={(e) => { if (/^(Arrow|Home|End|Tab)/.test(e.key)) chose.current = true }} onPointerMoveCapture={() => { chose.current = true }} filter={(v, s) => { if (v.startsWith('answer') || v.startsWith('capture')) return 2; if (v.startsWith('maybe')) return 0.001; const a = v.toLowerCase(); const b = s.toLowerCase().trim(); return a.includes(b) ? 1 - a.indexOf(b) / 200 : b.split(/\s+/).every((w) => a.includes(w)) ? 0.4 : 0 }}>
        <Command.Input data-first value={q} onValueChange={(v) => { chose.current = false; setQ(v) }} placeholder='Try "what is due", "weather" or "remind me to stretch in 20m"' />
        <Command.List>
          <Command.Empty>{q ? 'Nothing matches. Try "task", "note", "remind me", "deadline" or "timer 10".' : ''}</Command.Empty>
          {asked && <Answer ask={asked} go={go} />}
          {cap && G && <Command.Item value="capture" onSelect={go(() => saveCapture(cap))}><G size={16} />{describe(cap)}</Command.Item>}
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
          {maybe.length > 0 && <Command.Group heading={isQuestion(q) ? 'No answer for that yet. Keep it?' : 'Did you mean one of these? Nothing is saved until you pick.'}>{maybe.map((c) => { const M = GLYPH[c.kind]; return <Command.Item key={c.kind} value={`maybe ${c.kind}`} onSelect={go(() => saveCapture(c))}><M size={16} />{describe(c)}</Command.Item> })}</Command.Group>}
        </Command.List>
      </Command>
    </Dialog>
  )
}

export function testSignal(priority: 'low' | 'normal' | 'high' | 'urgent' = 'high') {
  const words = { low: 'A quiet one', normal: 'Test signal', high: 'Ship on the horizon', urgent: 'All hands on deck' }
  // Asked for just now, so it shows even while other things are held.
  notify({ title: words[priority], body: 'This is a test. Real signals look just like it.', source: 'Test', kind: priority === 'urgent' ? 'warning' : 'info', priority, own: true })
}
