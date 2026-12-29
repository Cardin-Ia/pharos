import { Bell, BellOff, Command, LayoutDashboard, Pause, PictureInPicture2, Play, SlidersHorizontal, Square, Timer as TimerIcon, X } from 'lucide-react'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { needsDesktop } from '../core/actions'
import { valuesOf } from '../core/options'
import { runAction, setMode, toggleDnd } from '../engine/run'
import { caps, platform } from '../platform'
import { popOut } from '../popout/pops'
import { isBlock, partsOf, useContents, type Part, type Place } from '../store/contents'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { DeckGrid, DeckKey } from '../ui/Deck'
import { Button, cx, Empty, IconButton, timeOf } from '../ui/kit'
import { Mark } from '../ui/Mark'
import { SignalList } from '../ui/Signals'
import { WidgetCard } from '../ui/WidgetCard'
import { PLACE_INFO, settingsOf } from './blocks'
import { useNext } from './next'

/** Where the contents of a mode are chosen. */
export const editContents = (place: Place) => ui({ sheet: 'modes', settingsTab: place })
/** The settings of a part. */
export const setOf = (p: Part) => valuesOf(settingsOf(p.type), p.set) as Record<string, any>
/** The buttons of a deck page that can be pressed here. */
export function useKeys(all = false) {
  const deck = useDeck()
  return (p: Part, first: number) => { const s = setOf(p); return (deck.boards[s.page || deck.pages[0]!]?.slots ?? []).flatMap((x) => (x.kind === 'action' && (all || (isTrusted(x.action) && (caps.commands || !needsDesktop(x.action)))) ? [x] : [])).slice(0, s.count || first) }
}

interface Do { key: string; text: string; label?: string; icon: ReactNode; on?: boolean; pressed?: boolean; run: () => void }
/** What the button parts do, the same in every mode. */
export function useButtons(close: () => void) {
  const { timer } = useNext(1)
  const { dnd, focus } = useSettings()
  const { startTimer, pauseTimer, resumeTimer, stopTimer } = useData()
  return (p: Part): Do[] => {
    switch (p.type) {
      case '@timer': {
        const min = setOf(p).minutes || focus.work
        return timer
          ? [{ key: 'hold', text: timer.text, on: true, icon: timer.running ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />, run: timer.running ? pauseTimer : resumeTimer }, { key: 'stop', text: 'Stop', icon: <Square size={17} aria-hidden />, run: stopTimer }]
          : [{ key: 'start', text: `${min} min`, icon: <TimerIcon size={18} aria-hidden />, run: () => startTimer(min, 'work') }]
      }
      case '@sound': return [{ key: 'sound', text: dnd ? 'Quiet' : 'Sound', pressed: dnd, on: dnd, icon: dnd ? <BellOff size={18} aria-hidden /> : <Bell size={18} aria-hidden />, run: () => toggleDnd('toggle') }]
      case '@commands': return [{ key: 'commands', text: 'Commands', icon: <Command size={18} aria-hidden />, run: () => { ui({ palette: true }); close() } }]
      // In the desktop app and in a pop-out the dashboard is in another window, and that one comes forward.
      case '@dashboard': return [{ key: 'dashboard', text: 'Dashboard', icon: <LayoutDashboard size={18} aria-hidden />, run: () => { if (platform.role !== 'main') platform.win('show'); else setMode('dashboard'); close() } }]
      default: return []
    }
  }
}
const BUTTONS = ['@timer', '@sound', '@commands', '@dashboard']

function Next({ count }: { count: number }) {
  const { list } = useNext(count)
  return list.length > 0 && <ul className="island-list">{list.map((x) => <li key={x.id}><b>{x.title}</b><small>{x.when}</small></li>)}</ul>
}

/** Every page and folder of the deck, on the big screen and in a window of its own. */
function BigDeck() {
  const { deckColumns } = useSettings()
  const [cols, setCols] = useState(3)
  useEffect(() => {
    // As many columns as fit with keys no smaller than a thumb wants, up to the number picked in Settings.
    const fit = () => setCols(Math.max(2, Math.min(innerWidth > innerHeight ? Math.max(deckColumns, 5) : deckColumns, Math.floor(innerWidth / 104))))
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [deckColumns])
  return <DeckGrid big columns={cols} />
}

/** Everything in a mode, in its own order. Buttons next to each other share a row, and widgets next to each other a grid. */
export function Parts({ place, close = () => {}, own }: { place: Place; close?: () => void; /** For a mode that draws a part in its own way. */ own?: (p: Part) => ReactNode | undefined }) {
  const list = useContents((s) => partsOf(s, place))
  const buttons = useButtons(close)
  const keys = useKeys()
  const groups: { kind: 'do' | 'cards' | 'one'; parts: Part[] }[] = []
  for (const p of list) {
    const mine = own?.(p) !== undefined
    const kind = mine ? 'one' : BUTTONS.includes(p.type) ? 'do' : isBlock(p.type) ? 'one' : 'cards'
    const last = groups.at(-1)
    if (kind !== 'one' && last?.kind === kind) last.parts.push(p)
    else groups.push({ kind, parts: [p] })
  }
  if (!list.length) return <Empty title="Nothing in here" action={<Button small onClick={() => editContents(place)}>Choose what goes in</Button>}>{`You took everything out of ${PLACE_INFO[place].it}.`}</Empty>
  const one = (p: Part) => {
    const mine = own?.(p)
    if (mine !== undefined) return mine
    if (p.type === '@deck') return <BigDeck />
    if (p.type === '@next') return <Next count={setOf(p).count || 2} />
    if (p.type === '@signals') return <div className="island-signals"><SignalList limit={setOf(p).count || 3} /></div>
    if (p.type === '@keys') { const k = keys(p, 5); return k.length > 0 && <div className="island-keys">{k.map((s) => <DeckKey key={s.id} slot={s} onPress={() => void runAction(s.action.id)} />)}</div> }
    return null
  }
  return <>{groups.map((g) => (
    <Fragment key={g.parts[0]!.id}>
      {g.kind === 'do' && <div className="island-do">{g.parts.flatMap((p) => buttons(p).map((b) => <button key={p.id + b.key} type="button" aria-pressed={b.pressed} className={cx(b.on && 'on')} onClick={b.run}>{b.icon}<small>{b.text}</small></button>))}</div>}
      {g.kind === 'cards' && <Cards list={g.parts} />}
      {g.kind === 'one' && one(g.parts[0]!)}
    </Fragment>
  ))}</>
}

/** Widgets side by side. Small ones take one column, the others two. */
export const Cards = ({ list }: { list: Part[] }) => <div className="part-box"><div className="part-grid">{list.map((w) => <WidgetCard key={w.id} w={w} className={`part-${w.size}`} />)}</div></div>

/** The controls of a mode, as the open island, the taskbar panel and a small dashboard that pops out. */
export function Panel({ place = 'island', close, pop = true }: { place?: Place; close?: () => void; pop?: boolean }) {
  const { now } = useNext(0)
  const h24 = useSettings((s) => s.clock24)
  return (
    <div className="island-panel" role="dialog" aria-label="Pharos">
      <header><Mark size={24} /><b>{timeOf(now, h24)}</b><span>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        {pop && <IconButton label={`Pop out ${PLACE_INFO[place].it}`} onClick={() => { void popOut(`m:${place}`); close?.() }}><PictureInPicture2 size={16} /></IconButton>}
        <IconButton label="Choose what is in here" onClick={() => { editContents(place); close?.() }}><SlidersHorizontal size={16} /></IconButton>
        {close && <IconButton label="Close" onClick={close}><X size={16} /></IconButton>}</header>
      <Parts place={place} close={close} />
    </div>
  )
}
