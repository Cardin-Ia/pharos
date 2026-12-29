import { MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect } from 'react'
import { keyFrom, pressed } from '../core/keys'
import { setMode, toggleDnd, toggleFocus } from '../engine/run'
import { Backdrop, Safe } from '../backgrounds/Backdrop'
import { Dock } from '../modes/Dock'
import { Tray } from '../modes/Tray'
import { DeckMode } from '../modes/DeckMode'
import { Island } from '../modes/Island'
import { Minimal } from '../modes/Minimal'
import { caps, platform } from '../platform'
import { OPEN_NEXT } from '../platform/storage'
import { activeProfile, useLayout } from '../store/layout'
import { useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { openSettings, ui, useUi } from '../store/ui'
import { redo, undo } from '../store/undo'
import { Beam, Confetti } from '../ui/Beam'
import { QuietBadge } from '../ui/Quiet'
import { Dashboard } from '../ui/Grid'
import { SignalCenter } from '../ui/Signals'
import { AskBox, OutputBox, TextBox, Toasts, WidgetSheet } from '../ui/Sheets'
import { Strips } from '../ui/Strips'
import { ConnectSheet } from '../ui/Connect'
import { WidgetOptions } from '../ui/WidgetOptions'
import { TokenSheet } from '../widgets/tokens'
import { Arrivals } from './Arrivals'
import { DemoLabel, EditBar, PhoneBar, TopBar, WayBack } from './Bars'
import { LookNow, useThemeOnPage } from './theme'

const Buddy = lazy(() => import('../buddies/Buddy'))
const Palette = lazy(() => import('../ui/Palette').then((m) => ({ default: m.Palette })))
const SettingsSheet = lazy(() => import('../ui/Settings').then((m) => ({ default: m.SettingsSheet })))
const ThemeSheet = lazy(() => import('../ui/Themes').then((m) => ({ default: m.ThemeSheet })))
const NumbersSheet = lazy(() => import('../ui/Numbers').then((m) => ({ default: m.NumbersSheet })))
const RulesSheet = lazy(() => import('../ui/Rules').then((m) => ({ default: m.RulesSheet })))
const Welcome = lazy(() => import('../ui/Welcome'))
const DeckEditor = lazy(() => import('../ui/DeckEditor').then((m) => ({ default: m.DeckEditor })))
const ReviewSheet = lazy(() => import('../ui/DeckEditor').then((m) => ({ default: m.ReviewSheet })))

/** Drawers and dialogs. The big ones are kept out of the first load. */
function Sheets() {
  const { sheet, palette, editSlot } = useUi()
  const welcomed = useSettings((x) => x.welcomed)
  // Fetched once the page has settled, so the first press on Settings or Looks opens at once.
  useEffect(() => {
    const get = () => { void Promise.all([import('../ui/Settings'), import('../ui/Themes'), import('../ui/Palette')]).catch(() => {}) }
    const t = setTimeout(() => 'requestIdleCallback' in window ? requestIdleCallback(get, { timeout: 4000 }) : get(), 2500)
    return () => clearTimeout(t)
  }, [])
  return (
    <>
      <WidgetSheet /><WidgetOptions /><ConnectSheet /><SignalCenter /><TokenSheet />
      <Suspense>
        {palette && <Palette />}{sheet === 'settings' && <SettingsSheet />}{sheet === 'themes' && <ThemeSheet />}{sheet === 'numbers' && <NumbersSheet />}{sheet === 'rules' && <RulesSheet />}
        {editSlot && <DeckEditor />}{sheet === 'review' && <ReviewSheet />}
      </Suspense>
      <OutputBox />{!welcomed && <Suspense fallback={null}><Welcome /></Suspense>}<TextBox /><AskBox /><Toasts />
    </>
  )
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

function useKeys() {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const what = pressed(e)
      const id = what && keyFrom(what, settings().keys)
      if (id === 'palette' && (/^(mod|alt)\+/.test(what!) || !typing(e.target))) { e.preventDefault(); ui((s) => ({ palette: !s.palette })); return }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key) && useUi.getState().editing && !typing(e.target)) { e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) redo(); else undo(); return }
      if (e.defaultPrevented || typing(e.target) || document.querySelector('dialog[open], .menu')) return
      const board = settings().mode === 'dashboard'
      if (e.key === 'Escape') { if (useUi.getState().editing) ui({ editing: false }); else if (!board) setMode('dashboard'); return }
      if (id) {
        e.preventDefault()
        // A key held down is one press.
        if (e.repeat) return
        if (id === 'signals' || id === 'numbers' || id === 'rules') ui({ sheet: id })
        if (id === 'looks') ui({ sheet: 'themes' })
        if (id === 'settings') openSettings('general')
        if (id === 'edit' && board) ui((s) => ({ editing: !s.editing }))
        if (id === 'quiet') toggleDnd('toggle')
        if (id === 'focus') toggleFocus()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const p = /^[1-9]$/.test(e.key) && board ? activeProfile(useLayout.getState()).pages[+e.key - 1] : null
      if (p) useLayout.getState().setPage(p.id)
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])
}

/** Unread signals show in the tab or window title. */
function useTitle() {
  const n = useNotifs((s) => s.list.filter((x) => !x.read && !x.dismissedAt && !x.snoozedUntil).length)
  useEffect(() => { document.title = n ? `(${n}) Pharos` : 'Pharos' }, [n])
}

function Main() {
  const mode = useSettings((s) => s.mode)
  const editing = useUi((s) => s.editing)
  const cheers = useUi((s) => s.cheer)
  const buddy = useSettings((s) => s.buddy.on)
  useKeys()
  useTitle()
  useEffect(() => platform.on('mode', (m) => setMode(m)), [])
  // The desktop side opens and closes its own windows, so it has to know how this one is set.
  const dock = useSettings((s) => s.dockSide)
  useEffect(() => platform.floating({ buddy, dock }), [buddy, dock])
  useEffect(() => { void platform.setMode(settings().mode) }, [])
  useEffect(() => {
    const tab = sessionStorage.getItem(OPEN_NEXT)
    sessionStorage.removeItem(OPEN_NEXT)
    if (tab && settings().welcomed) openSettings(tab)
  }, [])
  useEffect(() => platform.on('hotkey', (id) => { if (id === '@palette') ui({ palette: true }) }), [])
  // The desktop app shows the island and the dock in windows of their own, so there this window keeps the dashboard.
  const view = caps.desktop && (mode === 'island' || mode === 'dock' || mode === 'tray') ? 'dashboard' : mode
  return (
    <>
      <Backdrop />
      <DemoLabel />
      <div className="stage" data-mode={view}>
        {view === 'dashboard' && <><TopBar /><main className="page"><Dashboard /></main>{editing ? <EditBar /> : <PhoneBar />}</>}
        {view === 'minimal' && <><div className="quiet-line"><QuietBadge /></div><Minimal /></>}
        {view === 'island' && <><div className="island-place"><Island /></div><WayBack /></>}
        {view === 'dock' && <><Dock /><WayBack /></>}
        {view === 'deck' && <><div className="quiet-line"><QuietBadge /></div><DeckMode /></>}
      </div>
      <Beam />
      {/* Until the buddy has loaded, signals land in the corner instead. */}
      {view === 'island' ? null : buddy && view !== 'dock' ? <Safe instead={<Arrivals />}><Suspense fallback={<Arrivals />}><Buddy /></Suspense></Safe> : <Arrivals />}
      <Confetti n={cheers} />
      <Strips />
      <Sheets />
    </>
  )
}

export function App() {
  const look = useThemeOnPage()
  const role = platform.role
  return (
    <LookNow value={look}>
      <MotionConfig reducedMotion={look.calm ? 'always' : 'never'}>
        {role === 'main' && <Main />}
        {role === 'island' && <Island />}
        {role === 'dock' && <Dock />}
        {role === 'tray' && <Tray />}
        {role === 'buddy' && <Suspense><Buddy /></Suspense>}
      </MotionConfig>
    </LookNow>
  )
}
