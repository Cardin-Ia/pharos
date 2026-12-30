import { ArrowDown, ArrowUp, CalendarDays, Command, MessageCircle, Eye, EyeOff, Hand, Link2, Monitor, Palette, Users, Plus, Settings, Share, Smartphone } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { parseWhen } from '../core/capture'
import { caps } from '../platform'
import { install, onApple, useInstall } from '../platform/install'
import { useData } from '../store/data'
import { activePage, COLS, useLayout, type Bp, type Item, type WidgetType } from '../store/layout'
import { useLinked } from '../store/linked'
import { openSettings, toast, ui } from '../store/ui'
import { change } from '../store/undo'
import { Button, Dialog, IconButton, Segmented } from '../ui/kit'
import { Icon } from '../ui/Icon'
import { WIDGETS } from '../widgets'
import { buzz } from './buzz'
import { PhoneRows } from './PhoneRows'

const KINDS = [{ id: 'task', name: 'Task' }, { id: 'date', name: 'Date' }, { id: 'remind', name: 'Reminder' }, { id: 'note', name: 'Note' }, { id: 'timer', name: 'Timer' }] as const
type Kind = (typeof KINDS)[number]['id']
const ASKS: Record<Exclude<Kind, 'timer'>, string> = { task: 'Call home friday 6pm', date: 'Essay due jan 14', remind: 'Water the plants in 2 hours', note: 'Write it down' }

export function AddSheet({ close }: { close: () => void }) {
  const [kind, setKind] = useState<Kind>('task')
  const [text, setText] = useState('')
  const t = text.trim()
  const when = kind === 'note' ? null : parseWhen(t)
  const late = !!when && when.at <= Date.now()
  const ok = !!t && !(kind === 'date' && (!when?.rest || late)) && !(kind === 'remind' && (!when?.rest || late))
  const done = (what: string) => { buzz('good'); toast(what, 'good'); close() }
  const add = () => {
    if (!ok) return
    const d = useData.getState()
    if (kind === 'task') d.addTask(when?.rest || t, when?.rest ? when.at : undefined, !!when && !when.timed)
    if (kind === 'date') d.addDeadline({ title: when!.rest, at: when!.at })
    if (kind === 'remind') d.addReminder({ title: when!.rest, at: when!.at, priority: 'high' })
    if (kind === 'note') d.addNote(t)
    done(`${KINDS.find((k) => k.id === kind)!.name} added`)
  }
  return (
    <Dialog open onClose={close} title="Add" className="pocket">
      <Segmented label="What to add" value={kind} set={setKind} options={[...KINDS]} />
      {kind === 'timer' ? <div className="pocket-times">{[5, 10, 15, 25, 45, 60].map((m) => <Button key={m} onClick={() => { useData.getState().startTimer(m); done(`Timer set for ${m} minutes`) }}>{m} min</Button>)}</div> : (
        <form onSubmit={(e) => { e.preventDefault(); add() }}>
          {kind === 'note' ? <textarea data-first rows={4} maxLength={4000} aria-label="Note" placeholder={ASKS.note} value={text} onChange={(e) => setText(e.target.value)} />
            : <input data-first maxLength={200} aria-label={KINDS.find((k) => k.id === kind)!.name} placeholder={ASKS[kind]} value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />}
          {kind !== 'note' && <small className="quiet" role="status">{when?.rest ? late ? 'That moment is over.' : new Date(when.at).toLocaleString(undefined, { weekday: 'long', month: 'short', day: 'numeric', ...(when.timed && { hour: 'numeric', minute: '2-digit' }) }) : kind === 'task' ? 'Add a day or a time if it has one.' : 'Say when it is, too.'}</small>}
          <Button type="submit" tone="main" disabled={!ok}>Add</Button>
        </form>
      )}
    </Dialog>
  )
}

const size = (w: number, h: number, cols: number) => w <= cols / 2 ? 'half' : h <= 3 ? 'short' : h >= 7 ? 'tall' : 'normal'
/** Order, size and choice of widgets on this page for the phone alone. */
export function ArrangeSheet({ bp, close }: { bp: Bp; close: () => void }) {
  const s = useLayout()
  const page = activePage(s)
  const cells = page.layouts[bp] ?? []
  const cell = (i: Item) => cells.find((c) => c.i === i.id)
  const rows = page.items.filter((i) => i.on !== 'wide').sort((a, b) => (cell(a)?.y ?? 1e6) - (cell(b)?.y ?? 1e6) || (cell(a)?.x ?? 0) - (cell(b)?.x ?? 0))
  const off = page.items.filter((i) => i.on === 'wide')
  const name = (i: Item) => { const w = i.widgets[i.active] ?? i.widgets[0]!; const d = WIDGETS[w.type as WidgetType]; return { icon: d?.icon ?? 'box', text: `${d?.name ?? 'Widget'}${i.widgets.length > 1 ? ` and ${i.widgets.length - 1} more` : ''}` } }
  const move = (i: number, by: number) => { buzz(); const ids = rows.map((r) => r.id); ids.splice(i + by, 0, ...ids.splice(i, 1)); change('Move', () => s.lineUp(bp, ids)) }
  const resize = (i: Item, to: string) => change('Resize', () => { s.lineUp(bp, rows.map((r) => r.id), { [i.id]: { w: to === 'half' ? COLS[bp] / 2 : COLS[bp], h: to === 'tall' ? 8 : to === 'normal' ? 5 : 3 } }) })
  const show = (i: Item, on: Item['on']) => { buzz(); change(on ? 'Take off the phone' : 'Show on the phone', () => s.showOn(i.id, on)) }
  return (
    <Dialog open onClose={close} title={`Arrange ${page.name}`} className="pocket low" footer={<><Button onClick={() => { close(); ui({ editing: true }) }}><Hand size={15} /> By hand</Button><span className="grow" /><Button onClick={() => { close(); ui({ sheet: 'widgets' }) }}><Plus size={15} /> Widget</Button><Button tone="main" onClick={close}>Done</Button></>}>
      <p className="fine">Order, size and what shows here count only for small screens. The layout on a wide screen stays as it is.</p>
      <ul className="pocket-list">
        {rows.map((i, n) => { const c = cell(i); const { icon, text } = name(i); return (
          <li key={i.id}><Icon name={icon} size={18} /><b>{text}</b>
            <select aria-label={`Size of ${text}`} value={c ? size(c.w, c.h, COLS[bp]) : 'normal'} onChange={(e) => resize(i, e.target.value)}><option value="half">Half</option><option value="short">Short</option><option value="normal">Mid</option><option value="tall">Tall</option></select>
            <IconButton label={`Move ${text} up`} disabled={!n} onClick={() => move(n, -1)}><ArrowUp size={18} /></IconButton>
            <IconButton label={`Move ${text} down`} disabled={n === rows.length - 1} onClick={() => move(n, 1)}><ArrowDown size={18} /></IconButton>
            <IconButton label={`Take ${text} off the phone`} onClick={() => show(i, 'wide')}><Eye size={18} /></IconButton></li>
        ) })}
        {off.map((i) => { const { icon, text } = name(i); return <li key={i.id} className="off"><Icon name={icon} size={18} /><b>{text}</b><IconButton label={`Show ${text} on the phone`} onClick={() => show(i, undefined)}><EyeOff size={18} /></IconButton></li> })}
      </ul>
      {!page.items.length && <p>This page has no widgets yet.</p>}
    </Dialog>
  )
}

const Line = ({ icon, title, hint, run }: { icon: ReactNode; title: string; hint?: string; run: () => void }) => <li><button type="button" onClick={run}>{icon}<span><b>{title}</b>{hint && <small>{hint}</small>}</span></button></li>
function HomeScreen({ close }: { close: () => void }) {
  const { installed, canInstall } = useInstall()
  if (installed || caps.desktop) return null
  if (canInstall) return <Line icon={<Smartphone size={20} />} title="Install on this phone" hint="An icon of its own, and it works without a connection" run={() => { close(); void install() }} />
  return <li className="pocket-home"><Share size={20} aria-hidden /><span><b>Put it on your home screen</b><small>{onApple() ? 'In Safari, press Share, then Add to Home Screen. It starts empty there, because iPhone keeps it apart from Safari. Export and Import in Settings bring your data along.' : 'Open the menu of your browser, then choose Install app or Add to Home screen.'}</small></span></li>
}
export function MoreSheet({ close, arrange }: { close: () => void; arrange: () => void }) {
  const paired = useLinked((s) => !!s.paired)
  const go = (f: () => void) => () => { close(); f() }
  return (
    <Dialog open onClose={close} title="More" className="pocket">
      <ul className="pocket-more">
        <Line icon={<MessageCircle size={20} />} title="Ask or say what to do" hint="Works without a connection" run={go(() => ui({ sheet: 'ask' }))} />
        <Line icon={<CalendarDays size={20} />} title="The whole day" run={go(() => ui({ sheet: 'today' }))} />
        <Line icon={<Hand size={20} />} title="Arrange this page" hint="Order, size and what shows on this phone" run={arrange} />
        {!caps.desktop && (paired ? <Line icon={<Monitor size={20} />} title="Your computer" hint="Its deck, tasks and signals" run={go(() => useLinked.setState({ open: true }))} />
          : <Line icon={<Link2 size={20} />} title="Use it with your computer" hint="Press its buttons and see what it shows" run={go(() => openSettings('phone'))} />)}
        <Line icon={<Users size={20} />} title="Everybody aboard" run={go(() => ui({ sheet: 'crew' }))} />
        <Line icon={<Palette size={20} />} title="Looks" run={go(() => ui({ sheet: 'themes' }))} />
        <Line icon={<Command size={20} />} title="Find or do something" run={go(() => ui({ palette: true }))} />
        <Line icon={<Settings size={20} />} title="Settings" run={go(() => openSettings('general'))} />
        <HomeScreen close={close} />
      </ul>
      <PhoneRows />
    </Dialog>
  )
}
