import { OverSign } from '../widgets/OverSign'
import { PutBox } from '../widgets/put'
import { Guides } from '../ui/Guides'
import { Routines } from '../ui/Routines'
import { MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { keyFrom, pressed } from '../core/keys'
import { overlay } from '../platform/overlay'
import { hideForApp } from '../core/rules'
import { useRules } from '../store/rules'
import { useSystem } from '../store/keys'
import { cleanRoam } from '../core/roam'
import { setMode, toggleDnd, toggleFocus } from '../engine/run'
import { Backdrop, Safe } from '../backgrounds/Backdrop'
import { Dock } from '../modes/Dock'
import { Tray } from '../modes/Tray'
import { DeckMode } from '../modes/DeckMode'
import { Island } from '../modes/Island'
import { Minimal } from '../modes/Minimal'
import { caps, platform } from '../platform'
import { SOURCES } from '../connect'
import { Offer, HerePop, usePopWithMode } from '../popout/Offer'
import { useSimple, useSmall } from '../phone/small'
import { askMain, hearAsked, usePopped } from '../popout/pops'
import { OPEN_NEXT } from '../platform/storage'
import { activeProfile, useLayout } from '../store/layout'
import { useLinked } from '../store/linked'
import { useNotifs } from '../store/notifs'
import { qualityOnPage, useQuality } from '../store/quality'
import { settings, useSettings } from '../store/settings'
import { useCrew } from '../crew/state'
import { openSettings, toast, ui, useUi, type Sheet } from '../store/ui'
import { redo, undo } from '../store/undo'
import { Beam, Confetti } from '../ui/Beam'
import { QuietBadge } from '../ui/Quiet'
import { Overview } from './Overview'
import { Dashboard } from '../ui/Grid'
import { Guard, part } from '../ui/Guard'
import { Button, Dialog } from '../ui/kit'
import { SignalCenter } from '../ui/Signals'
import { AskBox, OutputBox, TextBox, Toasts, WidgetSheet } from '../ui/Sheets'
import { RecordBar } from '../ui/RecordBar'
import { Strips } from '../ui/Strips'
import { ConnectSheet } from '../ui/Connect'
import { WidgetOptions } from '../ui/WidgetOptions'
import { shotTask } from '../engine/clipboard'
import { reveal } from '../ui/reveal'
import { TokenSheet } from '../widgets/tokens'
import { Arrivals } from './Arrivals'
import { toggleCrew } from '../engine/crew'
import { BarWindow } from './Bar'
import { DemoLabel, EditBar, PhoneBar, TopBar, WayBack } from './Bars'
import { LookNow, useThemeOnPage } from './theme'
import { LampSpot } from '../world/Lamp'

const LinkedView = part(() => import('../phone/Linked').then((m) => m.LinkedView))
const Buddy = lazy(() => import('../buddies/Buddy'))
const Mini = lazy(() => import('../widgets/mini'))
const PopWindow = lazy(() => import('../popout/PopPage'))
const Crew = lazy(() => import('../crew/Crew'))
const Palette = part(() => import('../ui/Palette').then((m) => m.Palette))
const SettingsSheet = part(() => import('../ui/Settings').then((m) => m.SettingsSheet))
const ThemeSheet = part(() => import('../ui/Themes').then((m) => m.ThemeSheet))
const HarborSheet = part(() => import('../ui/HarborSheet').then((m) => m.HarborSheet))
const CrewSheet = part(() => import('../crew/CrewSheet').then((m) => m.CrewSheet))
const NumbersSheet = part(() => import('../ui/Numbers').then((m) => m.NumbersSheet))
const ContentsSheet = part(() => import('../modes/Contents').then((m) => m.ContentsSheet))
const RulesSheet = part(() => import('../ui/Rules').then((m) => m.RulesSheet))
const Today = part(() => import('../today/Today').then((m) => m.default))
const Shortcuts = part(() => import('../keys/Shortcuts').then((m) => m.default))
const PhoneHome = part(() => import('../phone/Home').then((m) => m.default))
const AskPhone = part(() => import('../phone/Ask').then((m) => m.default))
const Share = part(() => import('../share/Share').then((m) => m.default))
const Welcome = lazy(() => import('../ui/Welcome'))
const DeckEditor = part(() => import('../ui/DeckEditor').then((m) => m.DeckEditor))
const ReviewSheet = part(() => import('../ui/DeckEditor').then((m) => m.ReviewSheet))

/** For when a part has never been fetched on this device and there is no connection, or it broke. The page behind it goes on working. */
const Missing = ({ close, again }: { close: () => void; again: () => void }) => (
  <Dialog open onClose={close} title="This part did not open" footer={<><span className="grow" /><Button onClick={close}>Close</Button><Button tone="main" onClick={again}>Try again</Button></>}>
    <p>{navigator.onLine ? 'Something went wrong while opening it.' : 'It is not kept on this device yet, and there is no connection right now.'} Everything else still works, and what you saved is still here.</p>
  </Dialog>
)

/** Drawers and dialogs. The big ones are kept out of the first load. */
function Sheets() {
  const { sheet, palette, editSlot } = useUi()
  const linked = useLinked((s) => s.open)
  const welcomed = useSettings((x) => x.welcomed)
  // Fetched once the page has settled, so the first press on Settings or Looks opens at once.
  useEffect(() => {
    const get = () => { void Promise.all([import('../ui/Settings'), import('../ui/Themes'), import('../ui/Palette')]).catch(() => {}) }
    const t = setTimeout(() => 'requestIdleCallback' in window ? requestIdleCallback(get, { timeout: 4000 }) : get(), 2500)
    return () => clearTimeout(t)
  }, [])
  return (
    <>
      <OverSign /><PutBox /><WidgetSheet /><WidgetOptions /><ConnectSheet /><SignalCenter /><TokenSheet />
      <Guard instead={(again) => <Missing close={() => { ui({ sheet: 'none', palette: false, editSlot: null }); again() }} again={again} />}><Suspense>
        {sheet === 'routines' && <Routines />}{sheet === 'ask' && <AskPhone />}{palette && <Palette />}{sheet === 'settings' && <SettingsSheet />}{sheet === 'themes' && <ThemeSheet />}{sheet === 'numbers' && <NumbersSheet />}{sheet === 'crew' && <CrewSheet />}{sheet === 'harbor' && <HarborSheet />}{sheet === 'rules' && <RulesSheet />}{sheet === 'modes' && <ContentsSheet />}{sheet === 'today' && <Today />}{sheet === 'share' && <Share />}{sheet === 'shortcuts' && <Shortcuts />}
        {linked && <LinkedView />}{editSlot && <DeckEditor />}{sheet === 'review' && <ReviewSheet />}
      </Suspense></Guard>
      <OutputBox />{!welcomed && <Suspense fallback={null}><Welcome /></Suspense>}<TextBox /><AskBox /><Toasts />
    </>
  )
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

function useKeys() {
  // In the same moment the page is drawn, so a key pressed right then is not lost on a slow machine.
  useLayoutEffect(() => {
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
        if (id === 'signals' || id === 'numbers' || id === 'rules' || id === 'today' || id === 'shortcuts') ui({ sheet: id })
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
  const buddyOn = useSettings((s) => s.buddy.on)
  const saved = useSettings((s) => s.roam)
  const roam = useMemo(() => cleanRoam(saved), [saved])
  // One key hides all of them, in here and outside.
  const front = useSystem(s => s.current)
  const game = useRules(s => hideForApp(s.rules, front))
  const buddy = buddyOn && !roam.hidden && !game
  const mini = useSettings((s) => s.mini)
  useKeys()
  useTitle()
  useEffect(() => platform.on('mode', (m) => setMode(m)), [])
  // The desktop side opens and closes its own windows, so it has to know how this one is set.
  const dock = useSettings((s) => s.dockSide)
  const overview = useSettings((s) => s.overview)
  const small = useSmall(), simple = useSimple()
  const hand = useSettings((s) => s.hand)
  // Whoever arranges a page wants to see it, and stay on it afterwards.
  useEffect(() => { if (editing) ui({ home: false }) }, [editing])
  useLayoutEffect(() => { const d = document.documentElement.dataset; if (small && hand && hand !== 'off') d.hand = hand; else delete d.hand }, [small, hand])
  const buddyOut = usePopped('buddy')
  const crewOn = useCrew((s) => s.ways.on !== false)
  useEffect(() => platform.floating({ buddy: buddy && !buddyOut, dock, roam }), [buddy, buddyOut, dock, roam])
  usePopWithMode(mode)
  useEffect(() => { void platform.setMode(settings().mode) }, [])
  useEffect(() => {
    const tab = sessionStorage.getItem(OPEN_NEXT)
    sessionStorage.removeItem(OPEN_NEXT)
    if (tab && settings().welcomed) openSettings(tab)
  }, [])
  useEffect(() => platform.on('hotkey', ({ id }) => { if (id === '@palette') ui({ palette: true }); if (id === '@crew') toggleCrew(); if (id === '@shot') void shotTask() }), [])
  // The desktop app shows the island and the dock in windows of their own, so there this window keeps the dashboard.
  const view = caps.desktop && (mode === 'island' || mode === 'dock' || mode === 'tray') ? 'dashboard' : mode
  return (
    <>
      <Backdrop />
      <DemoLabel />
      <Guides />
      <div className="stage" data-mode={view}>
        {view === 'dashboard' && <><TopBar /><main className="page">{simple ? <Guard instead={(again) => <Missing close={() => { ui({ home: false }); again() }} again={again} />}><Suspense fallback={null}><PhoneHome /></Suspense></Guard> : <>{overview && !editing && <Overview />}<Dashboard /></>}</main>{editing ? <EditBar /> : <PhoneBar />}</>}{view === 'deck' && <PhoneBar />}
        {view === 'minimal' && <><div className="quiet-line"><QuietBadge /></div><Minimal /><LampSpot /></>}
        {(view === 'island' || view === 'dock') && <>
          {view === 'island' ? <div className="island-place"><Island /></div> : <Dock />}
          <main className="page beneath" data-side={view === 'dock' ? dock : undefined}><Offer place={view} /><Dashboard /></main>
          {editing ? <EditBar /> : <WayBack edit={view} />}
        </>}
        {view === 'deck' && <><div className="quiet-line"><QuietBadge /></div><DeckMode /></>}
      </div>
      <Beam />
      {/* Until the buddy has loaded, signals land in the corner instead. */}
      {view === 'island' ? null : buddy && !buddyOut && view !== 'dock' ? <Safe instead={<Arrivals />}><Suspense fallback={<Arrivals />}><Buddy />{crewOn && <Crew />}</Suspense></Safe> : <Arrivals />}
      {mini && !editing && <Suspense><Mini /></Suspense>}
      <Confetti n={cheers} />
      <Strips />
      <HerePop />
      <RecordBar />
      <Sheets />
    </>
  )
}

/** Only the main window has room for sheets. What another one asks for opens there, and that window comes forward. */
const SHEETS: readonly string[] = ['routines', 'numbers', 'rules', 'signals', 'settings', 'themes', 'widgets', 'tokens', 'review', 'brief', 'modes', 'today', 'share', 'shortcuts', 'activity', 'harbor', 'crew', 'ask'] satisfies Sheet[]
function useSheetsInMain() {
  useEffect(() => (platform.role === 'main'
    ? hearAsked((w) => {
      if ('sheet' in w && SHEETS.includes(w.sheet)) ui({ sheet: w.sheet as Sheet, ...(typeof w.tab === 'string' && { settingsTab: w.tab }) })
      if (!('open' in w)) return
      const o = w.open as { palette?: unknown; slot?: { board?: unknown; id?: unknown }; connect?: { source?: unknown; link?: unknown }; reveal?: unknown; edit?: unknown } | null
      if (typeof o?.reveal === 'string') reveal(o.reveal)
      if (o?.edit === true) ui({ editing: true })
      if (o?.palette === true) ui({ palette: true })
      if (typeof o?.slot?.board === 'string') ui({ editSlot: { board: o.slot.board, id: typeof o.slot.id === 'string' ? o.slot.id : null } })
      if (typeof o?.connect?.source === 'string' && Object.hasOwn(SOURCES, o.connect.source)) ui({ connect: { source: o.connect.source, ...(typeof o.connect.link === 'string' && { link: o.connect.link }) } })
    })
    : useUi.subscribe((s) => {
      // What a button there should do is never passed on, only which one was meant.
      const bar = platform.role === 'bar'
      const open = s.palette && !bar ? { palette: true } : s.editing && bar ? { edit: true } : s.editSlot ? { slot: { board: s.editSlot.board, id: s.editSlot.id } } : s.connect ? { connect: s.connect } : null
      // What is in a mode is changed right where the mode is.
      if (!open && (s.sheet === 'none' || s.sheet === 'modes')) return
      const { sheet, settingsTab: tab } = s
      ui({ sheet: 'none', palette: false, editing: false, editSlot: null, connect: null })
      if (askMain(open ? { open } : { sheet, tab })) platform.win('show')
      else toast('The Pharos tab this came from is closed. Open Pharos again to do that.', 'bad')
    })), [])
}

/** The island and the dock are drawn on a window that lets clicks through, except where something is. */
const useSolid = () => useEffect(() => {
  if (platform.role !== 'island' && platform.role !== 'dock') return
  let was = false
  const say = (on: boolean) => { if (on !== was) platform.solid((was = on)) }
  const move = (e: PointerEvent) => { if (!e.buttons) say(!!(e.target as Element).closest?.('.island, .dock, .dock-fly, .menu, dialog, .toasts p, .mate-touch, .mate-card, .arrivals li')) }
  const out = () => say(false)
  addEventListener('pointermove', move)
  document.documentElement.addEventListener('pointerleave', out)
  return () => { removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', out) }
}, [])
/** The others come along on the desktop, on the screen that talks. Clicks go through everywhere but on them. */
function DesktopBuddies() {
  const { area, count = 8 } = cleanRoam(useSettings(s => s.roam))
  const on = useCrew(s => s.ways.on !== false) && overlay.talks
  const [seated, setSeated] = useState(false)
  const host = platform.role === 'island' || platform.role === 'dock'
  useEffect(() => host ? platform.on('seated', setSeated) : undefined, [host])
  const surface = host ? seated : area === 'surfaces'
  useEffect(() => {
    if (host || area === 'window') return
    let mine = false
    const move = (e: PointerEvent) => {
      if (e.buttons) return
      const over = !!(e.target as Element).closest?.('.mate-touch, .mate-told, .mate-card, .arrivals li')
      if (over === mine) return
      mine = over
      if (over || !(e.target as Element).closest?.('.buddy button, .buddy-card')) platform.solid(over)
    }
    addEventListener('pointermove', move)
    return () => removeEventListener('pointermove', move)
  }, [host, area])
  if (!count || (host && !seated)) return null
  if (surface) return <Suspense><Crew surface limit={on ? count : 1} />{overlay.talks && platform.role !== 'island' && <Arrivals />}</Suspense>
  return <Suspense><Buddy />{on && count > 1 && <Crew perched={area === 'window'} limit={count - 1} />}</Suspense>
}
const Contents = () => useUi((s) => s.sheet === 'modes') && <Suspense><ContentsSheet /></Suspense>
/** The questions and messages widgets have, in a window without sheets of its own. */
const Small = () => <><Contents /><WidgetOptions /><OutputBox /><TextBox /><AskBox /><Toasts /></>

export function App() {
  useSheetsInMain()
  const size = useSettings((s) => s.textSize)
  useLayoutEffect(() => { document.documentElement.dataset.text = size }, [size])
  useSolid()
  const look = useThemeOnPage(), { still } = useQuality()
  useLayoutEffect(() => qualityOnPage(), [])
  const role = platform.role
  return (
    <LookNow value={look}>
      <MotionConfig reducedMotion={look.calm || still ? 'always' : 'never'}>
        {role === 'main' && <Main />}
        {role === 'island' && <><Island /><DesktopBuddies /><Small /></>}
        {role === 'dock' && <><Dock /><DesktopBuddies /><Small /></>}
        {role === 'tray' && <><Tray /><Small /></>}
        {role === 'bar' && <><BarWindow palette={Palette} /><Small /></>}
        {role === 'pop' && <><Suspense><PopWindow /></Suspense><Small /></>}
        {role === 'buddy' && <DesktopBuddies />}
      </MotionConfig>
    </LookNow>
  )
}
