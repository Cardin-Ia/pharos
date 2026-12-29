import { useLook } from '../app/theme'
import { AlarmClock, ArrowUpRight, Bell, BellOff, Check, ChevronDown, Code, CloudSun, Coins, Flag, Info, Mail, RotateCcw, Settings2, Sparkles, Timer, TriangleAlert, CalendarClock, Cpu } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { groupNotifs, type NotifGroup } from '../core/notify'
import type { Notif, NotifKind } from '../core/types'
import { toggleDnd } from '../engine/run'
import { platform } from '../platform'
import { useNotifs } from '../store/notifs'
import { useSettings } from '../store/settings'
import { openSettings, ui, useUi } from '../store/ui'
import { QuietPanel, useQuiet } from './Quiet'
import { ago, Button, cx, Dialog, Empty, IconButton, Menu, Segmented, useNow } from './kit'

export const KIND_ICON: Record<NotifKind, ReactNode> = {
  info: <Info size={16} />, deadline: <Flag size={16} />, event: <CalendarClock size={16} />, mail: <Mail size={16} />, code: <Code size={16} />, money: <Coins size={16} />,
  focus: <Timer size={16} />, success: <Sparkles size={16} />, warning: <TriangleAlert size={16} />, weather: <CloudSun size={16} />, system: <Cpu size={16} />,
}

export const snoozeItems = (n: Notif) => {
  const at = (ms: number) => () => useNotifs.getState().snooze(n.id, Date.now() + ms)
  const morning = () => { const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= 5 ? 1 : 0)); d.setHours(8, 0, 0, 0); useNotifs.getState().snooze(n.id, d.getTime()) }
  return [{ label: '10 minutes', run: at(10 * 60e3) }, { label: '1 hour', run: at(3600e3) }, { label: '3 hours', run: at(3 * 3600e3) }, { label: 'In the morning', run: morning }]
}

export function NotifRow({ n, now }: { n: Notif; now: number }) {
  const { dismiss } = useNotifs()
  const { depth } = useLook()
  const [x, setX] = useState(0)
  return (
    <motion.li layout="position" className={cx('sig', n.priority, !n.read && 'unread')} initial={{ opacity: 0, x: 40, rotateY: depth === '3d' ? -18 : 0 }} animate={{ opacity: 1, x: 0, rotateY: 0 }} exit={{ opacity: 0, x: 80 }} transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      drag="x" dragSnapToOrigin dragConstraints={{ left: 0, right: 160 }} dragElastic={0.2} onDrag={(_, i) => setX(i.offset.x)} onDragEnd={(_, i) => { setX(0); if (i.offset.x > 110) dismiss([n.id]) }} style={{ opacity: x > 40 ? 1 - x / 400 : undefined }}>
      <span className="glyph" aria-hidden>{KIND_ICON[n.kind]}</span>
      <div className="sig-words"><b>{n.title}</b>{n.body && <p>{n.body}</p>}<small>{n.priority === 'urgent' ? 'Urgent · ' : n.priority === 'high' ? 'Important · ' : ''}{ago(n.ts, now)}{n.held && (n.held === 'quiet' ? ' · held by quiet hours' : ' · held by do not disturb')}</small></div>
      <div className="sig-do">
        {n.url && <IconButton label="Open link" onClick={() => { platform.openUrl(n.url!); dismiss([n.id]) }}><ArrowUpRight size={15} /></IconButton>}
        <Menu label="Snooze" trigger={<AlarmClock size={15} />} items={snoozeItems(n)} />
        <IconButton label="Dismiss" onClick={() => dismiss([n.id])}><Check size={15} /></IconButton>
      </div>
    </motion.li>
  )
}

function Group({ g, now }: { g: NotifGroup; now: number }) {
  const [open, setOpen] = useState(g.items.length <= 3)
  const show = open ? g.items : g.items.slice(0, 1)
  return (
    <section className={cx('sig-group', !open && 'folded')}>
      <header><button type="button" onClick={() => setOpen(!open)} aria-expanded={open}><b>{g.source}</b><span>{g.items.length}</span><ChevronDown size={14} className={cx(open && 'flip')} /></button><button type="button" className="link" onClick={() => useNotifs.getState().dismiss(g.items.map((n) => n.id))}>Clear</button></header>
      <ul><AnimatePresence initial={false}>{show.map((n) => <NotifRow key={n.id} n={n} now={now} />)}</AnimatePresence></ul>
    </section>
  )
}

export function DndMenu({ className }: { className?: string }) {
  const { dnd, dndUntil, clock24 } = useSettings()
  const until = (ms: number) => () => toggleDnd('on', Date.now() + ms)
  return <Menu className={className} label={dnd ? 'Do not disturb is on' : 'Do not disturb'} trigger={dnd ? <BellOff size={17} /> : <Bell size={17} />} items={dnd
    ? [{ label: dndUntil ? `Quiet until ${new Date(dndUntil).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !clock24 })}` : 'Quiet until you turn it off', disabled: true }, { label: 'Turn it off', run: () => toggleDnd('off') }]
    : [{ label: 'Quiet for 30 minutes', run: until(30 * 60e3) }, { label: 'Quiet for 1 hour', run: until(3600e3) }, { label: 'Quiet for 3 hours', run: until(3 * 3600e3) }, { label: 'Quiet until I turn it off', run: () => toggleDnd('on') }]} />
}

/** The list on its own, shared by the drawer, the widget and the dock. */
export function SignalList({ limit }: { limit?: number }) {
  const list = useNotifs((s) => s.list)
  const now = useNow(30e3)
  const groups = groupNotifs(list, now)
  if (!groups.length) return <Empty title="All quiet on the water">New signals land here.</Empty>
  return <div className="sig-list">{(limit ? groups.slice(0, limit) : groups).map((g) => <Group key={g.source} g={g} now={now} />)}</div>
}

export function SignalCenter() {
  const open = useUi((s) => s.sheet === 'signals')
  const { list, dismiss, restore, clearHistory, read } = useNotifs()
  const { quiet } = useSettings()
  const isQuiet = !!useQuiet()
  const [tab, setTab] = useState<'now' | 'later' | 'history'>('now')
  const [show, setShow] = useState(60)
  const now = useNow(30e3)
  const close = () => { read(list.filter((n) => !n.read).map((n) => n.id)); ui({ sheet: 'none' }) }
  if (!open) return null
  const later = list.filter((n) => n.snoozedUntil && n.snoozedUntil > now && !n.dismissedAt)
  const past = list.filter((n) => n.dismissedAt).sort((a, b) => b.dismissedAt! - a.dismissedAt!)
  const active = list.filter((n) => !n.dismissedAt && !(n.snoozedUntil && n.snoozedUntil > now))
  const hm = (m: number) => new Date(2000, 0, 1, 0, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return (
    <Dialog open onClose={close} title="Signals" className="drawer">
      <div className="sig-tools">
        <Segmented label="Show" value={tab} set={setTab} options={[{ id: 'now', name: `Now${active.length ? ` ${active.length}` : ''}` }, { id: 'later', name: `Snoozed${later.length ? ` ${later.length}` : ''}` }, { id: 'history', name: 'History' }]} />
        <span className="grow" /><DndMenu /><IconButton label="Notification settings" onClick={() => openSettings('alerts')}><Settings2 size={16} /></IconButton>
      </div>
      <QuietPanel />{!isQuiet && quiet.enabled && <p className="fine">Quiet hours run {hm(quiet.from)} to {hm(quiet.to)}. Your own reminders and timers ring all the same.</p>}
      {tab === 'now' && <><SignalList />{active.length > 1 && <Button small onClick={() => dismiss(active.map((n) => n.id))}>Clear all</Button>}</>}
      {tab === 'later' && (later.length ? <ul className="plain">{later.map((n) => <li key={n.id}><span><b>{n.title}</b><small>Back {new Date(n.snoozedUntil!).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small></span><Button small onClick={() => useNotifs.getState().snooze(n.id, 0)}>Bring back</Button></li>)}</ul> : <Empty title="Nothing snoozed" />)}
      {tab === 'history' && (past.length ? <><ul className="plain">{past.slice(0, show).map((n) => <li key={n.id}><span><b>{n.title}</b><small>{n.source} · {ago(n.ts, now)}</small></span><IconButton label={`Bring back ${n.title}`} onClick={() => restore(n.id)}><RotateCcw size={14} /></IconButton></li>)}</ul><span className="btn-line">{past.length > show && <Button small onClick={() => setShow(show + 100)}>Show more ({past.length - show})</Button>}<Button small onClick={clearHistory}>Forget history</Button></span></> : <Empty title="No history yet">Dismissed signals are kept here. Pharos holds the last 400 signals in all.</Empty>)}
    </Dialog>
  )
}
