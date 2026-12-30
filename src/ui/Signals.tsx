import { useLook } from '../app/theme'
import { AlarmClock, ArrowUpRight, Bell, BellOff, Check, ChevronDown, Code, CloudSun, Coins, Flag, Info, Mail, RotateCcw, Search, Settings2, VolumeX, Sparkles, Timer, TriangleAlert, CalendarClock, Cpu } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type ReactNode } from 'react'
import { playSound, SOUNDS } from '../core/sound'
import { useActivity } from '../store/activity'
import { useData } from '../store/data'
import { whySignal, groupNotifs, type NotifGroup } from '../core/notify'
import type { Notif, NotifKind } from '../core/types'
import { toggleDnd } from '../engine/run'
import { platform } from '../platform'
import { match } from '../core/find'
import { useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { Deals } from './deal'
import { openSettings, toast, ui, useUi } from '../store/ui'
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
    <motion.li data-signal={n.id} layout="position" className={cx('sig', n.priority, !n.read && 'unread')} initial={{ opacity: 0, x: 40, rotateY: depth === '3d' ? -18 : 0 }} animate={{ opacity: 1, x: 0, rotateY: 0 }} exit={{ opacity: 0, x: 80 }} transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      drag="x" dragSnapToOrigin dragConstraints={{ left: 0, right: 160 }} dragElastic={0.2} onDrag={(_, i) => setX(i.offset.x)} onDragEnd={(_, i) => { setX(0); if (i.offset.x > 110) dismiss([n.id]) }} style={{ opacity: x > 40 ? 1 - x / 400 : undefined }}>
      <span className="glyph" aria-hidden>{KIND_ICON[n.kind]}</span>
      <div className="sig-words"><b>{n.title}</b>{n.body && <p>{n.body}</p>}<small>{n.priority === 'urgent' ? 'Urgent · ' : n.priority === 'high' ? 'Important · ' : ''}{ago(n.ts, now)}{n.held && { quiet: ' · held by quiet hours', dnd: ' · held by do not disturb', muted: ' · muted', away: '', focus: ' · held during focus' }[n.held]}</small><Deals n={n} />
        <details><summary>Why this?</summary><p>{whySignal(n)}</p></details>
        <button type="button" className="link" onClick={() => {
          useData.getState().addTask(n.title)
          dismiss([n.id])
          toast('Task added', 'good')
        }}>Make a task of it</button>
      </div>
      <div className="sig-do">
        {n.url && <IconButton label="Open link" onClick={() => { platform.openUrl(n.url!); dismiss([n.id]) }}><ArrowUpRight size={15} /></IconButton>}
        <Menu label="Snooze" trigger={<AlarmClock size={15} />} items={snoozeItems(n)} />
        <IconButton label="Dismiss" onClick={() => dismiss([n.id])}><Check size={15} /></IconButton>
      </div>
    </motion.li>
  )
}

/** Mute a source, or give it a sound of its own, right where its signals are. */
function SourceMenu({ source, own }: { source: string; own: boolean }) {
  const sources = useSettings((s) => s.sources)
  const mine = Object.hasOwn(sources, source) ? sources[source]! : {}
  return <Menu label={`${source}: ${mine.mute ? 'muted' : 'sound and mute'}`} className="source-menu" trigger={mine.mute ? <VolumeX size={14} /> : <Bell size={14} />} items={[
    ...own ? [] : [{ label: mine.mute ? 'Unmute' : `Mute ${source}`, note: mine.mute ? undefined : 'Its signals still land here, quietly', run: () => setSource(source, { mute: !mine.mute }) }],
    ...Object.entries({ '': { name: 'Usual sound' }, none: { name: 'No sound' }, ...SOUNDS }).map(([sound, x]) => ({
      label: x.name, note: (mine.sound ?? '') === sound ? 'Selected' : undefined,
      run: () => { setSource(source, { sound }); if (sound && sound !== 'none') playSound(sound, settings().sound.volume) },
    })),
  ]} />
}
export function setSource(source: string, patch: ReturnType<typeof settings>['sources'][string]) {
  const all = settings().sources
  const { mute, sound, buddy } = { ...(Object.hasOwn(all, source) ? all[source] : {}), ...patch }
  const { [source]: _, ...rest } = all
  settings().set({ sources: { ...rest, ...((mute || sound || buddy) && { [source]: { ...(buddy && { buddy }), ...(mute && { mute }), ...(sound && { sound }) } }) } })
}

function Group({ g, now }: { g: NotifGroup; now: number }) {
  const [open, setOpen] = useState(false)
  const show = open || g.items.length === 1 ? g.items : g.items.slice(0, 1)
  return (
    <section className={cx('sig-group', !open && g.items.length > 1 && 'folded')}>
      <header>{g.items.length === 1 ? <b className="grow">{g.source}</b> : <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}><b>{g.source}</b><span>{g.items.length}</span><ChevronDown size={14} className={cx(open && 'flip')} /></button>}<SourceMenu source={g.source} own={g.items.every((n) => !!n.own)} /><button type="button" className="link" onClick={() => useNotifs.getState().dismiss(g.items.map((n) => n.id))}>Clear</button></header>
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
export function SignalList({ limit, filter }: { limit?: number; filter?: (n: Notif) => boolean }) {
  const list = useNotifs((s) => s.list)
  const now = useNow(30e3)
  const groups = groupNotifs(filter ? list.filter(filter) : list, now)
  if (!groups.length && filter) return <Empty title="Nothing like that">History may have more.</Empty>
  if (!groups.length) return <Empty title="All quiet on the water">Reminders, deadlines and news from what you connect land here. Set a reminder or connect something, and they start to come.</Empty>
  return <div className="sig-list">{(limit ? groups.slice(0, limit) : groups).map((g) => <Group key={g.source} g={g} now={now} />)}</div>
}

/** Clears the list and offers the way back for a moment. */
const clearAll = (all: Notif[]) => {
  useNotifs.getState().dismiss(all.map((n) => n.id))
  toast(`${all.length} signals cleared.`, 'info', { label: 'Undo', run: () => useNotifs.getState().putBack(all) })
}

function Activity() {
  const entries = useActivity((s) => s.entries)
  return <Dialog open title="Activity history" onClose={() => ui({ sheet: 'none' })}>
    {entries.length ? <ul className="plain">{entries.map((x) => <li key={x.id}><span><b>{x.what}</b>{x.result}<small>{new Date(x.at).toLocaleString()}</small></span></li>)}</ul>
      : <Empty title="No activity yet">Rules, automatic button presses and imports will appear here.</Empty>}
  </Dialog>
}

export function SignalCenter() {
  const activity = useUi((s) => s.sheet === 'activity')
  const open = useUi((s) => s.sheet === 'signals')
  const { list, restore, clearHistory, read } = useNotifs()
  const { quiet } = useSettings()
  const isQuiet = !!useQuiet()
  const [tab, setTab] = useState<'now' | 'later' | 'history'>('now')
  const [show, setShow] = useState(60)
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const now = useNow(30e3)
  const wanted = (n: Notif) => (!from || n.source === from) && (!q.trim() || match(q, `${n.title} ${n.body ?? ''} ${n.source}`) > 0)
  const later = list.filter((n) => n.snoozedUntil && n.snoozedUntil > now && !n.dismissedAt)
  const past = list.filter((n) => n.dismissedAt && wanted(n)).sort((a, b) => b.dismissedAt! - a.dismissedAt!)
  const active = list.filter((n) => !n.dismissedAt && !(n.snoozedUntil && n.snoozedUntil > now))
  // Only what was on the screen counts as read.
  const visible = useRef<HTMLDivElement>(null)
  const looked = () => {
    const ids = new Set(Array.from(visible.current?.querySelectorAll<HTMLElement>('[data-signal]') ?? [], (el) => el.dataset.signal))
    read(active.filter((n) => !n.read && wanted(n) && ids.has(n.id)).map((n) => n.id))
  }
  const close = () => { looked(); ui({ sheet: 'none' }) }
  if (activity) return <Activity />
  if (!open) return null
  const hm = (m: number) => new Date(2000, 0, 1, 0, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return (
    <Dialog open onClose={close} title="Signals" className="drawer">
      <div className="sig-tools">
        <Segmented label="Show" value={tab} set={(t) => { looked(); setTab(t) }} options={[{ id: 'now', name: `Now${active.length ? ` ${active.length}` : ''}` }, { id: 'later', name: `Snoozed${later.length ? ` ${later.length}` : ''}` }, { id: 'history', name: 'History' }]} />
        <span className="grow" /><DndMenu /><IconButton label="Notification settings" onClick={() => openSettings('alerts')}><Settings2 size={16} /></IconButton>
      </div>
      <button type="button" className="link" onClick={() => ui({ sheet: 'activity' })}>Activity history</button>
      <QuietPanel />{!isQuiet && quiet.enabled && <p className="fine">Quiet hours run {hm(quiet.from)} to {hm(quiet.to)}. Your own reminders and timers ring all the same.</p>}
      {(list.length > 5 || q || from) && <div className="sig-find"><label><Search size={14} aria-hidden /><input type="search" placeholder="Search signals" aria-label="Search signals" value={q} onChange={(e) => { setQ(e.target.value); setShow(60) }} /></label>
        <select aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Everything</option>{[...new Set(list.map((n) => n.source))].sort().map((x) => <option key={x}>{x}</option>)}</select></div>}
      {tab === 'now' && <><div ref={visible}><SignalList filter={q.trim() || from ? wanted : undefined} /></div>{active.length > 1 && !q && !from && <Button small onClick={() => clearAll(active)}>Clear all</Button>}</>}
      {tab === 'later' && (later.length ? <ul className="plain">{later.filter(wanted).map((n) => <li key={n.id}><span><b>{n.title}</b><small>Back {new Date(n.snoozedUntil!).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small></span><Button small onClick={() => useNotifs.getState().snooze(n.id, 0)}>Bring back</Button></li>)}</ul> : <Empty title="Nothing snoozed" />)}
      {tab === 'history' && (past.length ? <><ul className="plain">{past.slice(0, show).map((n) => <li key={n.id}><span><b>{n.title}</b><small>{n.source} · {ago(n.ts, now)}</small></span><IconButton label={`Bring back ${n.title}`} onClick={() => restore(n.id)}><RotateCcw size={14} /></IconButton></li>)}</ul><span className="btn-line">{past.length > show && <Button small onClick={() => setShow(show + 100)}>Show more ({past.length - show})</Button>}<Button small onClick={() => clearHistory(past.map((n) => n.id))}>{q.trim() || from ? `Forget these ${past.length}` : 'Forget history'}</Button></span></> : <Empty title="No history yet">Dismissed signals are kept here. Pharos holds the last 400 signals in all.</Empty>)}
    </Dialog>
  )
}
