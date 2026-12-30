import { ArrowLeft, ArrowRight, Bell, BellOff, Check, ChevronDown, Command, Copy, Ellipsis, Grid3x3, House, LayoutGrid, MessageCircle, Timer, Palette, Pencil, PictureInPicture2, Plus, Redo2, Settings, Share2, SlidersHorizontal, Trash2, Undo2, WandSparkles as Wand } from 'lucide-react'
import { motion } from 'motion/react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { setMode } from '../engine/run'
import { useSmall } from '../phone/small'
import { buzz } from '../phone/buzz'
import { useSimple, useSmall } from '../phone/small'
import { MenuAt, useMenuAt } from '../ui/MenuAt'
import { caps, platform } from '../platform'
import { isDemo, setDemo } from '../platform/storage'
import { getBreakpointFromWidth } from 'react-grid-layout'
import { activePage, activeProfile, BREAKPOINTS, useLayout, type Bp } from '../store/layout'
import { change, redo, undo, useUndo } from '../store/undo'
import { popKind, popOut } from '../popout/pops'
import type { Place } from '../store/contents'
import { useNotifs } from '../store/notifs'
import { useSettings } from '../store/settings'
import { confirmBox, nameBox, openSettings, ui, useUi } from '../store/ui'
import { Guard, part } from '../ui/Guard'
import { Icon } from '../ui/Icon'
import { Button, cx, IconButton, Menu, type MenuItem } from '../ui/kit'
import { LampMark } from '../world/Lamp'
import { BuddySlot } from '../buddies/Slot'
import { focusOn } from '../today/do'
import { DayButton } from '../today/DayButton'
import { QuietBadge } from '../ui/Quiet'
import { MODES } from '../ui/modes-list'

const isMac = platform.os === 'darwin' || /Mac|iPhone|iPad/.test(navigator.platform)
export const useUnread = () => useNotifs((s) => s.list.filter((n) => !n.read && !n.dismissedAt && !n.snoozedUntil).length)

function ProfileMenu() {
  const s = useLayout()
  const p = activeProfile(s)
  const items: (MenuItem | 'line')[] = [
    ...s.profiles.map((x) => ({ key: x.id, label: x.name, icon: <Icon name={x.icon} size={15} />, checked: x.id === p.id, run: () => s.setProfile(x.id) })),
    'line',
    { label: 'Try things out', disabled: !!s.trial, run: () => { s.tryLayout(); ui({ editing: true }) } },
    { label: 'New layout', icon: <Plus size={15} />, run: async () => { const n = await nameBox('Name the new layout', '', 'Create'); if (n) s.addProfile(n, false) } },
    { label: `Copy ${p.name}`, icon: <Copy size={14} />, run: async () => { const n = await nameBox('Name the copy', `${p.name} 2`, 'Copy'); if (n) s.addProfile(n, true) } },
    { label: `Rename ${p.name}`, icon: <Pencil size={14} />, run: async () => { const n = await nameBox('Name this layout', p.name); if (n) s.renameProfile(p.id, n) } },
    { label: `Share ${p.name}`, icon: <Share2 size={14} />, run: () => ui({ sheet: 'share', settingsTab: 'layout', shared: '' }) },
    { label: `Delete ${p.name}`, icon: <Trash2 size={14} />, danger: true, disabled: s.trial?.original.id === p.id || s.profiles.length < 2, run: async () => { if (await confirmBox({ title: `Delete the ${p.name} layout?`, body: 'Its pages and widget places go. Your tasks, notes and dates stay.', yes: 'Delete', danger: true })) s.removeProfile(p.id) } },
  ]
  return <Menu className="profile" align="start" label={`Layout: ${p.name}`} trigger={<><Icon name={p.icon} size={16} /><span>{p.name}</span><ChevronDown size={13} aria-hidden /></>} items={items} />
}

/** What can be done with a page, from the editor and by holding its name. */
function pageItems(id: string): (MenuItem | 'line')[] {
  const s = useLayout.getState(), p = activeProfile(s), i = p.pages.findIndex((x) => x.id === id), page = p.pages[i]
  return !page ? [] : [
    { label: 'Rename page', icon: <Pencil size={14} />, run: async () => { const n = await nameBox('Name this page', page.name); if (n) s.renamePage(page.id, n) } },
    { label: 'Move page left', icon: <ArrowLeft size={14} />, disabled: i === 0, run: () => s.movePage(page.id, -1) },
    { label: 'Move page right', icon: <ArrowRight size={14} />, disabled: i === p.pages.length - 1, run: () => s.movePage(page.id, 1) },
    'line',
    { label: 'Delete page', icon: <Trash2 size={14} />, danger: true, disabled: p.pages.length < 2, run: async () => { if (!page.items.length || await confirmBox({ title: `Delete the page ${page.name}?`, body: 'The widgets on it go. What is in them stays.', yes: 'Delete', danger: true })) s.removePage(page.id) } },
  ]
}
function PageTab({ id, name, on }: { id: string; name: string; on: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const ask = useMenuAt(setAt, true)
  return <>
    <button {...ask} type="button" aria-current={on ? 'page' : undefined} onClick={() => useLayout.getState().setPage(id)}>
      {on && <motion.i layoutId="page-lamp" className="page-lamp" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
      <span>{name}</span>
    </button>
    {at && <MenuAt at={at} close={() => setAt(null)} label={`Options for ${name}`} items={[{ label: 'Arrange this page', icon: <Pencil size={14} />, run: () => { useLayout.getState().setPage(id); ui({ editing: true }) } }, ...pageItems(id)]} />}
  </>
}

/** Page names as plain words. The open one stands in the light of its own small lamp. */
function Pages() {
  const s = useLayout()
  const p = activeProfile(s)
  const now = activePage(s)
  const box = useRef<HTMLElement>(null)
  useEffect(() => { box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [now.id])
  return (
    <nav className="pages" aria-label="Pages" ref={box}>
      {p.pages.map((x) => <PageTab key={x.id} id={x.id} name={x.name} on={x.id === now.id} />)}
      <IconButton label="Add a page" className="page-add" onClick={async () => { const n = await nameBox('Name the new page', '', 'Add page'); if (n) { s.addPage(n); ui({ editing: true }) } }}><Plus size={15} /></IconButton>
    </nav>
  )
}

export function ModeMenu({ className }: { className?: string }) {
  const mode = useSettings((s) => s.mode)
  return <Menu className={className} label="Change mode" trigger={<LayoutGrid size={18} />} items={[...MODES.map((m) => ({
    key: m.id, label: <span className="two-line"><b>{m.name}</b><small>{m.about}</small></span>, icon: <Icon name={m.icon} size={16} />, checked: m.id === mode, disabled: m.id === 'tray' && !caps.tray,
    note: m.id === 'tray' && !caps.tray ? 'Desktop app' : undefined, run: () => setMode(m.id),
  })), 'line' as const,
  { key: 'contents', label: <span className="two-line"><b>What is in each mode</b><small>Your own widgets in the island, dock and deck</small></span>, icon: <SlidersHorizontal size={16} />, run: () => ui({ sheet: 'modes', settingsTab: mode === 'dashboard' ? 'island' : mode }) },
  { key: 'pop', label: <span className="two-line"><b>Pop out this page</b><small>{popKind() === 'top' ? 'A small window that stays on top' : 'A small window with its widgets'}</small></span>, icon: <PictureInPicture2 size={16} />, run: () => void popOut(`p:${activePage(useLayout.getState()).id}`) },
  { key: 'numbers', label: <span className="two-line"><b>Statistics</b><small>Your year, and each week in review</small></span>, icon: <Icon name="chart-column" size={16} />, run: () => ui({ sheet: 'numbers' }) },
  { key: 'rules', label: <span className="two-line"><b>Rules</b><small>When this happens, do that</small></span>, icon: <Icon name="zap" size={16} />, run: () => ui({ sheet: 'rules' }) }]} />
}

function SignalButton({ words, hold }: { words?: boolean; hold?: ReturnType<typeof useMenuAt> }) {
  const n = useUnread()
  const dnd = useSettings((s) => s.dnd)
  if (words) return <button {...hold} type="button" aria-label={`Signals${n ? `, ${n} unread` : ''}${dnd ? ', do not disturb is on' : ''}`} className={cx(n > 0 && 'lit')} onClick={() => { buzz(); ui({ sheet: 'signals' }) }}><span>{dnd ? <BellOff size={20} /> : <Bell size={20} />}{n > 0 && <b className="count" aria-hidden>{n > 99 ? '99+' : n}</b>}</span><small>Signals</small></button>
  return (
    <IconButton label={`Signals${n ? `, ${n} unread` : ''}${dnd ? ', do not disturb is on' : ''}`} className={cx('bell', n > 0 && 'lit')} onClick={() => ui({ sheet: 'signals' })}>
      {dnd ? <BellOff size={18} /> : <Bell size={18} />}{n > 0 && <span className="count" aria-hidden>{n > 99 ? '99+' : n}</span>}
    </IconButton>
  )
}

/** With one hand the page names stand above the bar at the bottom. While a page is arranged that bar is gone, and they go back up. */
const useLow = () => { const small = useSmall(), on = useSettings((s) => !!s.hand && s.hand !== 'off'), editing = useUi((s) => s.editing); return small && on && !editing }

export function TopBar() {
  const buddy = useSettings((s) => s.buddy.on)
  const editing = useUi((s) => s.editing)
  const simple = useSimple(), low = useLow()
  return (
    <header className="top">
      <div className="top-left"><LampMark /><ProfileMenu /><DayButton />{buddy && <BuddySlot />}</div>
      {!simple && !low && <Pages />}
      <div className="top-do">
        <button type="button" className="ask-bar" onClick={() => ui({ palette: true })}><Command size={14} aria-hidden /><span>Type a command</span><kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd></button>
        <IconButton label={editing ? 'Done editing' : 'Edit layout'} aria-pressed={editing} className="wide-only" onClick={() => ui({ editing: !editing })}>{editing ? <Check size={18} /> : <Pencil size={17} />}</IconButton>
        <IconButton label="Looks" className="wide-only" onClick={() => ui({ sheet: 'themes' })}><Palette size={18} /></IconButton>
        <ModeMenu />
        <span className="wide-only"><SignalButton /></span>
        <IconButton label="Settings" onClick={() => openSettings('general')}><Settings size={18} /></IconButton>
      </div>
      <QuietBadge />
    </header>
  )
}

const AddSheet = part<{ close: () => void }>(() => import('../phone/Pocket').then((m) => m.AddSheet))
const MoreSheet = part<{ close: () => void; arrange: () => void }>(() => import('../phone/Pocket').then((m) => m.MoreSheet))
const ArrangeSheet = part<{ bp: Bp; close: () => void }>(() => import('../phone/Pocket').then((m) => m.ArrangeSheet))
/** On a phone the main buttons sit under the thumb. */
export function PhoneBar() {
  const deck = useSettings((s) => s.mode === 'deck')
  const [open, setOpen] = useState<'add' | 'more' | 'arrange' | null>(null)
  const close = () => setOpen(null)
  const simple = useSimple(), low = useLow(), start = useSettings((s) => !!s.phoneHome), { dnd, set } = useSettings()
  const [held, setHeld] = useState<{ x: number; y: number; of: 'home' | 'add' | 'signals' } | null>(null)
  const home = useMenuAt((at) => setHeld({ ...at, of: 'home' }), true), add = useMenuAt((at) => setHeld({ ...at, of: 'add' }), true), bell = useMenuAt((at) => setHeld({ ...at, of: 'signals' }), true)
  const goHome = () => { buzz(); if (deck) setMode('dashboard'); if (start && !simple) { ui({ home: true }); scrollTo(0, 0) } else if (!deck) scrollTo({ top: 0, behavior: document.documentElement.dataset.calm === 'true' ? 'auto' : 'smooth' }) }
  const pages = activeProfile(useLayout()).pages
  const more: Record<'home' | 'add' | 'signals', [string, (MenuItem | 'line')[]]> = {
    home: ['Go to', [...(start ? [{ label: 'Home', icon: <House size={16} />, run: goHome }] : []), ...pages.map((x) => ({ key: x.id, label: x.name, icon: <LayoutGrid size={16} />, run: () => { if (deck) setMode('dashboard'); useLayout.getState().setPage(x.id); ui({ home: false }) } }))]],
    add: ['Quick start', [{ label: 'Ask or say what to do', icon: <MessageCircle size={16} />, run: () => ui({ sheet: 'ask' }) }, { label: 'Focus for 25 minutes', icon: <Timer size={16} />, run: () => { focusOn(25) } }]],
    signals: ['Signals', [{ label: dnd ? 'Let signals through again' : 'Do not disturb', icon: dnd ? <Bell size={16} /> : <BellOff size={16} />, run: () => set({ dnd: !dnd, dndUntil: undefined }) }, { label: 'Mark all as read', icon: <Check size={16} />, run: () => { const s = useNotifs.getState(); s.read(s.list.filter((n) => !n.read && !n.snoozedUntil).map((n) => n.id)) } }]],
  }
  return (
    <>
      <nav className="phone-bar" aria-label="Main">
        {low && !simple && !deck && <Pages />}
        <button {...home} type="button" aria-current={deck || (start && !simple) ? undefined : 'page'} onClick={goHome}><House size={20} aria-hidden /><small>Home</small></button>
        <button type="button" aria-current={deck ? 'page' : undefined} onClick={() => { buzz(); setMode('deck') }}><Grid3x3 size={20} aria-hidden /><small>Deck</small></button>
        <IconButton {...add} label="Add something" className="phone-add" onClick={() => { buzz(); setOpen('add') }}><Plus size={24} /></IconButton>
        <SignalButton words hold={bell} />
        <button type="button" onClick={() => { buzz(); setOpen('more') }}><Ellipsis size={20} aria-hidden /><small>More</small></button>
      </nav>
      {held && <MenuAt at={held} close={() => setHeld(null)} label={more[held.of][0]} items={more[held.of][1]} />}
      <Guard instead={(again) => <p className="sr" role="alert">That part did not open. <button type="button" onClick={() => { close(); again() }}>Close</button></p>}><Suspense>
        {open === 'add' && <AddSheet close={close} />}{open === 'more' && <MoreSheet close={close} arrange={() => { if (deck) setMode('dashboard'); ui({ home: false }); setOpen('arrange') }} />}{open === 'arrange' && <ArrangeSheet bp={shownSize()} close={close} />}
      </Suspense></Guard>
    </>
  )
}

/** The grid's size on screen, for changes that only touch what is in sight. */
const shownSize = () => getBreakpointFromWidth(BREAKPOINTS, document.querySelector('.board')?.clientWidth ?? innerWidth) as Bp

export function EditBar() {
  const { past, next } = useUndo()
  const small = useSmall()
  const free = useSettings(s => !!s.freePlacement) && !small
  const s = useLayout()
  const page = activePage(s)
  return (
    <motion.div className="edit-bar" role="toolbar" aria-label="Edit this page" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
      <Button tone="main" onClick={() => ui({ sheet: 'widgets' })}><Plus size={16} /> Add a widget</Button>
      <Menu className="btn" align="start" label={`Options for the page ${page.name}`} trigger={<>{page.name} <Ellipsis size={15} /></>} items={pageItems(page.id)} />
      <IconButton label={past.length ? `Undo: ${past.at(-1)!.what}` : 'Nothing to undo'} aria-disabled={!past.length} onClick={undo}><Undo2 size={17} /></IconButton>
      <IconButton label={next.length ? `Redo: ${next.at(-1)!.what}` : 'Nothing to redo'} aria-disabled={!next.length} onClick={redo}><Redo2 size={17} /></IconButton>
      <Button onClick={() => change('Tidy up', () => s.tidy(shownSize(), free))} title={free ? 'Reset free positions and sizes for this screen size' : 'Close the gaps between widgets'}><Wand size={15} /> <span className="wide-text">Tidy up</span></Button>
      <Button onClick={() => ui({ editing: false })}><Check size={16} /> Done</Button>
    </motion.div>
  )
}

/** Every mode other than the dashboard has one plain way back. */
export const WayBack = ({ edit }: { edit?: Place }) => <div className="way-back"><Button small onClick={() => setMode('dashboard')}><ArrowLeft size={14} /> Dashboard</Button>{edit && <IconButton label="Choose what is in here" onClick={() => ui({ sheet: 'modes', settingsTab: edit })}><SlidersHorizontal size={16} /></IconButton>}<BuddySlot /></div>

/** Stays on screen in every mode for as long as the data is made up. */
export const DemoLabel = () => isDemo ? <div className="demo-label" role="note"><span><b>Demo data.</b> Nothing here is real.</span><button type="button" onClick={() => setDemo(false)}>Leave</button></div> : null
