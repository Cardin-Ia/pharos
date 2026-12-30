import { ArrowDown, ArrowLeft, ArrowUp, Check, Ellipsis, Pause, Pencil, Play, Plus, SkipBack, SkipForward, Square, Trash2, X } from 'lucide-react'
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { connect, type Line, type Paired, type Said, type Status } from '../link/client'
import { REVIEWS, CARDS, type CardType, type Hub, MOST_PAGES, type PageEdit, type PhonePage, PAGES, type Verb } from '../link/words'
import { Icon } from '../ui/Icon'
import { atOf, dayOver, dayText, lateNow, OLD_WEATHER } from './dates'
import { inkOn, KeyFace, leftText, useSecond } from '../ui/KeyFace'
import { buzz } from './buzz'

/** Everything a card needs: what the computer said, and a way to ask it for something. */
interface Here { hub: Partial<Hub>; ahead: number; on: boolean; say: (v: Verb, done?: string) => Promise<boolean> }
const Ctx = createContext<Here>({ hub: {}, ahead: 0, on: false, say: async () => false })
const useHere = () => useContext(Ctx)
const uid = () => Math.random().toString(36).slice(2, 10)

/** Connected to the computer for as long as this is on screen. */
export function useHub(paired: Paired) {
  const [hub, setHub] = useState<Partial<Hub>>({})
  const [ahead, setAhead] = useState(0)
  const [status, setStatus] = useState<Status>('looking')
  const line = useRef<Line | null>(null)
  useEffect(() => {
    const l = line.current = connect(paired, { state: (p, a) => { if (Object.keys(p).length) setHub((h) => ({ ...h, ...p })); setAhead((x) => (Math.abs(a - x) > 500 ? a : x)) }, status: setStatus })
    return () => l.stop()
  }, [paired])
  return { hub, ahead, status, say: (v: Verb): Promise<Said> => line.current!.say(v), wake: () => line.current?.wake() }
}

type Link = Pick<ReturnType<typeof useHub>, 'hub' | 'ahead' | 'status' | 'say'> & { wake: () => void }
/** The deck of the computer by itself, for a place that has its own page around it. */
export function HubDeck({ link: { hub, ahead, status, say: ask }, failed }: { link: Link; failed: (text: string) => void }) {
  const say = async (v: Verb) => { buzz(); const r = await ask(v); if (!r.ok) { buzz('bad'); failed(r.error) } return r.ok }
  return <Ctx value={{ hub, ahead, on: status === 'on', say }}><Deck /></Ctx>
}

export function Companion({ url, link, gone, extra, close }: { url: string; link: Link; /** Forgets the computer on this device. */ gone: () => void; extra?: ReactNode; /** Set when there is a page of its own underneath. */ close?: () => void }) {
  const { hub, ahead, status, say: ask, wake } = link
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [sheet, setSheet] = useState<'add' | 'edit' | 'more' | null>(null)
  const pages = hub.pages ?? PAGES
  const rail = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(() => { try { return sessionStorage.getItem('pharos:page') ?? '' } catch { return '' } })
  const page = pages.find((p) => p.id === at) ?? pages[0]!
  const on = status === 'on'
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 4000); return () => clearTimeout(t) }, [note])
  const say = async (v: Verb, done?: string) => {
    buzz()
    const r = await ask(v)
    if (!r.ok) { buzz('bad'); setNote({ text: r.error, bad: true }) } else if (done) setNote({ text: done })
    return r.ok
  }
  /** Where a tap is taking it. The pages passed on the way there are not where it is, and a finger takes over. */
  const going = useRef<string | null>(null)
  const go = (id: string, smooth = true) => {
    going.current = id
    const el = rail.current?.children[pages.findIndex((p) => p.id === id)] as HTMLElement | undefined
    if (el) rail.current!.scrollTo({ left: el.offsetLeft, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' })
    setAt(id)
  }
  // Comes back to the page that was open, once it is known how many there are.
  const known = !!hub.pages
  useEffect(() => { if (known) go(page.id, false) }, [known]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sessionStorage.setItem('pharos:page', page.id) } catch { /* Private browsing. */ } }, [page.id])
  const moved = () => {
    const r = rail.current!
    const p = pages[Math.round(r.scrollLeft / Math.max(1, r.clientWidth))]
    if (going.current && p?.id !== going.current) return
    going.current = null
    if (p && p.id !== at) setAt(p.id)
  }
  const l = hub.look
  const look = l && ({ '--bg': l.bg, '--surface': l.surface, '--ink': l.ink, '--accent': l.accent, '--accent-ink': inkOn(l.accent), colorScheme: l.dark ? 'dark' : 'light' } as React.CSSProperties)
  if (status === 'removed') return (
    <div className="pp" style={look}><div className="pp-gone"><h1>This device was removed</h1><p>Your computer does not know it any more. Everything on the computer is still there. Pair it again to go on.</p><button type="button" className="pp-go" onClick={gone}>Pair again</button><button type="button" className="pp-quiet" onClick={() => location.reload()}>Try once more</button></div></div>
  )
  return (
    <Ctx value={{ hub, ahead, on, say }}>
      <div className="pp" style={look} data-off={on ? undefined : true}>
        <header className="pp-top">
          <Now />
          <span className="pp-line">{close && <button type="button" className="pp-round" aria-label="Back to Pharos on this device" onClick={close}><X size={20} aria-hidden /></button>}
          <button type="button" className="pp-round" aria-label="More" onClick={() => setSheet('more')}><Ellipsis size={20} aria-hidden /></button></span>
        </header>
        {!on && <p className="pp-looking" role="status"><i aria-hidden /><span>{hub.look ? 'Looking for your computer. This is how things were a moment ago.' : 'Looking for your computer.'}</span><button type="button" onClick={wake}>Try now</button></p>}
        <main className="pp-rail" ref={rail} onScroll={moved} onPointerDown={() => { going.current = null }} onWheel={() => { going.current = null }}>
          {pages.map((p) => <section key={p.id} className={`pp-page ${p.cards.length === 1 ? 'one' : ''}`} aria-label={p.name} inert={p.id !== page.id}>{p.cards.map((c) => <Card key={c} type={c} />)}{!p.cards.length && <p className="pp-nil">Nothing here yet. Choose cards under More, Arrange.</p>}</section>)}
        </main>
        {note && <p className={`pp-note ${note.bad ? 'bad' : ''}`} role="status">{note.text}</p>}
        <nav className="pp-bar" aria-label="Pages">
          {pages.slice(0, 2).map((p) => <Tab key={p.id} p={p} on={p.id === page.id} go={() => { buzz(); go(p.id) }} />)}
          <button type="button" className="pp-add" aria-label="Add something" onClick={() => { buzz(); setSheet('add') }}><Plus size={24} aria-hidden /></button>
          {pages.slice(2).map((p) => <Tab key={p.id} p={p} on={p.id === page.id} go={() => { buzz(); go(p.id) }} />)}
        </nav>
        {sheet === 'add' && <Sheet title="Add something" close={() => setSheet(null)}><Add done={() => setSheet(null)} /></Sheet>}
        {sheet === 'edit' && <Sheet title="Arrange" close={() => setSheet(null)}><Arrange pages={pages} /></Sheet>}
        {sheet === 'more' && <Sheet title="More" close={() => setSheet(null)}>
          <button type="button" className="pp-row" onClick={() => setSheet('edit')}><Pencil size={18} aria-hidden /><span><b>Arrange</b><small>Pages and cards on this phone</small></span></button>
          <CrewReviews />
          {extra}
          <button type="button" className="pp-row" onClick={() => { if (confirm('Forget this computer? You can pair again any time. To take away its access for good, remove it in Settings on the computer too.')) gone() }}><Trash2 size={18} aria-hidden /><span><b>Forget this computer</b><small>{url.replace('http://', '')}</small></span></button>
          <p className="pp-fine">What goes over the Wi-Fi between this phone and your computer is encrypted. It only works while both are on the same network and Pharos is open there.</p>
        </Sheet>}
      </div>
    </Ctx>
  )
}

const Tab = ({ p, on, go }: { p: PhonePage; on: boolean; go: () => void }) => <button type="button" className="pp-tab" aria-current={on ? 'page' : undefined} onClick={go}><Icon name={p.cards[0] ? CARDS[p.cards[0]].icon : 'file'} size={21} /><span>{p.name}</span></button>

/** A sheet from below. The dialog element keeps focus inside and closes on Escape by itself. */
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="pp-sheet" aria-label={title} onClose={close} onClick={(e) => { if (e.target === e.currentTarget) close() }}><div><header><h2>{title}</h2><button type="button" className="pp-round" aria-label="Close" onClick={close}><X size={18} aria-hidden /></button></header>{children}</div></dialog>
}

const clock = (t: number, h24?: boolean) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: h24 ? false : undefined })

function Now() {
  const { hub, ahead } = useHere()
  const now = useSecond(true, ahead)
  const t = hub.timer
  return <div className="pp-now"><b>{clock(now, hub.look?.time24).replace(/\s?[AP]M$/i, '')}</b>{t && <span className="pp-left">{t.endsAt ? leftText(t.endsAt - now) : `${leftText(t.left ?? 0)} paused`}</span>}</div>
}

function Card({ type }: { type: CardType }) {
  const Body = BODIES[type]
  return <article className={`pp-card of-${type}`}>{type !== 'deck' && <h2>{CARDS[type].name}</h2>}<Body /></article>
}
const Nil = ({ children }: { children: ReactNode }) => <p className="pp-nil">{children}</p>

function Next() {
  const { hub, ahead } = useHere()
  const now = useSecond(true, ahead)
  if (!hub.dates) return <Nil>No data yet</Nil>
  const next = [...hub.dates.filter((d) => !d.done && !d.allDay && !d.day && d.at > now), ...(hub.reminders ?? []).filter((r) => r.at > now)].sort((a, b) => a.at - b.at)[0]
  if (!next) return <Nil>Nothing coming up.</Nil>
  const min = Math.round((next.at - now) / 60e3)
  return <div className="pp-next"><strong>{min < 1 ? 'Now' : min < 90 ? `${min} min` : clock(next.at, hub.look?.time24)}</strong><span><b>{next.title}</b><small>{dayText(next.at, now)}{'where' in next && next.where ? `, ${next.where}` : ''}</small></span></div>
}

function TimerCard() {
  const { hub, ahead, on, say } = useHere()
  const t = hub.timer
  const now = useSecond(!!t?.endsAt, ahead)
  if (!t) return <div className="pp-line">{[5, 15, 25, 50].map((m) => <button key={m} type="button" className="pp-pill" disabled={!on} onClick={() => void say({ do: 'timer', minutes: m })}>{m} min</button>)}</div>
  const left = t.endsAt ? Math.max(0, t.endsAt - now) : (t.left ?? 0)
  return (
    <div className="pp-timer"><div><strong>{leftText(left)}</strong><small>{t.label || (t.endsAt ? 'Running' : 'Paused')}</small></div>
      <button type="button" className="pp-round big" disabled={!on} aria-label={t.endsAt ? 'Pause' : 'Go on'} onClick={() => void say({ do: t.endsAt ? 'pause' : 'resume' })}>{t.endsAt ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />}</button>
      <button type="button" className="pp-round big" disabled={!on} aria-label="Stop the timer" onClick={() => void say({ do: 'stop' }, 'Timer stopped')}><Square size={20} aria-hidden /></button>
      <i className="pp-track" aria-hidden><i style={{ transform: `scaleX(${Math.min(1, left / t.total)})` }} /></i></div>
  )
}

function Tick({ id, title, done, sub }: { id: string; title: string; done: boolean; sub?: ReactNode }) {
  const { on, say } = useHere()
  // Shown as done at once. The computer has the last word a moment later.
  const [own, setOwn] = useState<boolean | null>(null)
  useEffect(() => setOwn(null), [done])
  const is = own ?? done
  return <li><button type="button" role="checkbox" aria-checked={is} className="pp-tick" disabled={!on} onClick={async () => { setOwn(!is); if (!(await say({ do: 'tick', id, done: !is }))) setOwn(null) }}><i aria-hidden>{is && <Check size={15} strokeWidth={3} />}</i><span><b>{title}</b>{sub}</span></button></li>
}
function CrewReviews() {
  const { on, say } = useHere()
  const [busy, setBusy] = useState(false)
  return <details><summary className="pp-row">Ask the desktop crew</summary>
    <p className="pp-fine">Turn on Jobs from paired phones in General settings under Permissions. Results stay on the computer.</p>
    {(Object.keys(REVIEWS) as (keyof typeof REVIEWS)[]).map((job) => <button className="pp-row" type="button" key={job} disabled={!on || busy} onClick={async () => {
      if (!confirm(REVIEWS[job] + ' on your computer?')) return
      setBusy(true)
      try { await say({ do: 'review', job }, 'Open Crew on your computer to review the result.') } finally { setBusy(false) }
    }}>{REVIEWS[job]}</button>)}
  </details>
}
function Tasks() {
  const { hub, ahead, on, say } = useHere()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  if (!hub.tasks) return <Nil>No data yet</Nil>
  const now = Date.now() + ahead
  return (
    <>
      <form className="pp-quick" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (!t || busy) return; setBusy(true); void say({ do: 'task', text: t }).then((ok) => { setBusy(false); if (ok) setText((x) => (x.trim() === t ? '' : x)) }) }}><input value={text} placeholder="Add a task" aria-label="Add a task" maxLength={200} enterKeyHint="done" onChange={(e) => setText(e.target.value)} />{text.trim() && <button type="submit" className="pp-round" aria-label="Add" disabled={!on || busy}><Plus size={20} aria-hidden /></button>}</form>
      {hub.tasks.length ? <ul className="pp-list">{hub.tasks.map((t) => <Tick key={t.id} id={t.id} title={t.title} done={t.done} sub={t.due && <small className={!t.done && lateNow(t.due, t, now) ? 'late' : ''}>{dayText(atOf(t.due, t.day), now)}{!t.dueDay && `, ${clock(t.due, hub.look?.time24)}`}</small>} />)}</ul> : <Nil>No tasks. Enjoy it.</Nil>}
    </>
  )
}
function Dates() {
  const { hub, ahead } = useHere()
  const now = useSecond(!!hub.dates?.some((d) => d.last), ahead)
  if (!hub.dates) return <Nil>No data yet</Nil>
  const dates = hub.dates.filter((d) => !dayOver(d, now))
  if (!dates.length) return <Nil>No dates coming up.</Nil>
  const at = (d: Hub['dates'][number]) => `${dayText(atOf(d.at, d.day), now)}${d.allDay || d.day ? '' : `, ${clock(d.at, hub.look?.time24)}`}`
  const list = dates.sort((a, b) => atOf(a.at, a.day) - atOf(b.at, b.day)).slice(0, 25)
  const due = (d: Hub['dates'][number]) => <small className={!d.done && lateNow(d.at, d, now) ? 'late' : ''}>Due {at(d).replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase())}{d.from && `. From ${d.from}, where it is ticked off`}</small>
  // What comes from somewhere else cannot be ticked from here, so it has no box.
  return <ul className="pp-list">{list.map((d) => (d.kind === 'deadline' && !d.from ? <Tick key={d.id} id={d.id} title={d.title} done={!!d.done} sub={due(d)} /> : <li key={d.id} className="pp-event"><i aria-hidden /><span><b>{d.title}</b>{d.kind === 'deadline' ? due(d) : <small>{at(d)}{d.where && `, ${d.where}`}</small>}</span></li>))}</ul>
}
function Reminders() {
  const { hub, ahead } = useHere()
  if (!hub.reminders) return <Nil>No data yet</Nil>
  const now = Date.now() + ahead
  return hub.reminders.length ? <ul className="pp-list">{hub.reminders.map((r) => <li key={r.id} className="pp-event"><i aria-hidden /><span><b>{r.title}</b><small>{dayText(r.at, now)}, {clock(r.at, hub.look?.time24)}</small></span></li>)}</ul> : <Nil>No reminders set.</Nil>
}
function Notes() {
  const { hub } = useHere()
  if (!hub.notes) return <Nil>No data yet</Nil>
  return hub.notes.length ? <ul className="pp-notes">{hub.notes.map((n) => <li key={n.id}>{n.text || 'Empty note'}</li>)}</ul> : <Nil>No notes yet.</Nil>
}
function Playing() {
  const { hub, on, say } = useHere()
  const p = hub.playing
  if (!p) return <Nil>{hub.look ? 'Nothing is playing.' : 'No data yet'}</Nil>
  const b = (cmd: 'toggle' | 'next' | 'previous', label: string, icon: ReactNode) => <button type="button" className="pp-round big" disabled={!on} aria-label={label} onClick={() => void say({ do: 'media', cmd })}>{icon}</button>
  return <div className="pp-playing"><span><b>{p.title}</b><small>{[p.artist, p.app].filter(Boolean).join(', ')}</small></span><div>{b('previous', 'Previous song', <SkipBack size={20} aria-hidden />)}{b('toggle', p.playing ? 'Pause' : 'Play', p.playing ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />)}{b('next', 'Next song', <SkipForward size={20} aria-hidden />)}</div></div>
}
function Signals() {
  const { hub, ahead, on, say } = useHere()
  if (!hub.signals) return <Nil>No data yet</Nil>
  const now = Date.now() + ahead
  if (!hub.signals.length) return <Nil>All clear.</Nil>
  return <>{hub.signals.some((s) => !s.read) && <button type="button" className="pp-quiet right" disabled={!on} onClick={() => void say({ do: 'read' })}>Mark all as read</button>}<ul className="pp-list pp-sigs">{hub.signals.map((s) => (
    <li key={s.id} className={s.read ? '' : 'new'}><span><b>{s.title}</b>{s.body && <p>{s.body}</p>}<small>{s.source}, {Math.abs(now - s.ts) < 86400e3 ? clock(s.ts, hub.look?.time24) : dayText(s.ts, now)}</small></span>
      <div><button type="button" className="pp-pill" disabled={!on} onClick={() => void say({ do: 'later', id: s.id, minutes: 60 }, 'It comes back in an hour')}>In an hour</button><button type="button" className="pp-pill" disabled={!on} onClick={() => void say({ do: 'done', id: s.id })}>Done</button></div></li>
  ))}</ul></>
}
function Weather() {
  const { hub, ahead } = useHere()
  const now = useSecond(!!hub.weather, ahead)
  const w = hub.weather
  if (!w) return <Nil>{hub.look ? 'No weather. Choose a place in Settings on the computer.' : 'No data yet'}</Nil>
  return <div className="pp-weather"><Icon name={w.icon} size={36} /><strong>{w.temp}</strong><span><b>{w.text}</b><small>{w.place}</small>{!!w.at && now - w.at > OLD_WEATHER && <small className="late">Not up to date. Read {dayText(w.at, now).replace(/^(Today|Yesterday)/, (x) => x.toLowerCase())} at {clock(w.at, hub.look?.time24)}.</small>}</span></div>
}

const FOLLOW = 'pharos:follow'
/** Pages as tabs, folders inside, and the page that goes with the app in front of the computer when one was set. */
function Deck() {
  const { hub, ahead, on, say } = useHere()
  const deck = hub.deck
  const [at, setAt] = useState<string | null>(null)
  const [follow] = useState(() => { try { return localStorage.getItem(FOLLOW) !== 'no' } catch { return true } })
  const front = hub.front ?? null
  const [was, setWas] = useState(front)
  if (front !== was) { setWas(front); if (follow) setAt(front) }
  const board = deck?.boards.find((b) => b.id === at) ?? deck?.boards.find((b) => b.id === deck.pages[0])
  const asks = useMemo(() => Object.entries(hub.keys ?? {}).filter(([, k]) => k.doing === 'asks').map(([id]) => deck?.boards.flatMap((b) => b.keys).find((k) => k.id === id)?.label ?? ''), [hub.keys, deck])
  if (!deck) return <Nil>No data yet</Nil>
  if (!board) return <Nil>No buttons yet. On your computer, edit a button and switch on "Show on paired phones".</Nil>
  const up = board.parent && deck.boards.some((b) => b.id === board.parent) ? board.parent : null
  return (
    <div className="deck wide-keys">
      {(board.parent || deck.pages.length > 1) && <div className="pp-boards">{board.parent ? <><button type="button" className="pp-round" aria-label="Back" onClick={() => { buzz(); setAt(up) }}><ArrowLeft size={18} aria-hidden /></button><b>{board.name}</b></> : deck.pages.map((p) => <button key={p} type="button" className="pp-pill" aria-pressed={p === board.id} onClick={() => { buzz(); setAt(p) }}>{deck.boards.find((b) => b.id === p)?.name}</button>)}</div>}
      {asks.length > 0 && <p className="pp-asks" role="status">Your computer is asking about {asks.join(' and ')}. Say yes there.</p>}
      <div className="keys">{board.keys.map((k) => { const now = hub.keys?.[k.id]; return (
        <div key={k.id} className="key-wrap"><KeyFace k={k} now={now} ahead={ahead} disabled={!on} className={now?.doing ?? ''} also={now?.doing === 'asks' ? ', waiting for a yes on the computer' : ''} tag={now?.doing === 'asks' ? <span className="key-tag">Say yes there</span> : undefined}
          onPress={() => { if (k.kind === 'folder') { buzz(); setAt(k.to!) } else void say({ do: 'press', id: k.id }) }} onSlide={(value) => void say({ do: 'slide', id: k.id, value })} /></div>
      ) })}</div>
    </div>
  )
}

const BODIES: Record<CardType, () => ReactNode> = { next: Next, timer: TimerCard, tasks: Tasks, dates: Dates, reminders: Reminders, notes: Notes, playing: Playing, signals: Signals, weather: Weather, deck: Deck }

const KINDS = [['task', 'Task'], ['remind', 'Reminder'], ['note', 'Note'], ['timer', 'Timer']] as const
function Add({ done }: { done: () => void }) {
  const { on, say } = useHere()
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('task')
  const [text, setText] = useState('')
  const [min, setMin] = useState(25)
  const [busy, setBusy] = useState(false)
  const [at, setAt] = useState(() => { const d = new Date(Date.now() + 3600e3); d.setMinutes(0, 0, 0); return new Date(+d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16) })
  const t = text.trim()
  const v: Verb = kind === 'timer' ? { do: 'timer', minutes: min } : kind === 'remind' ? { do: 'remind', text: t, at: +new Date(at) } : { do: kind, text: t }
  /** What is in the form right now, or nothing once it is closed. */
  const now = useRef<string | null>(null)
  useEffect(() => { now.current = JSON.stringify(v) })
  useEffect(() => () => { now.current = null }, [])
  const send = async () => {
    if (busy) return
    const sent = JSON.stringify(v)
    setBusy(true)
    // What was typed stays until the computer has it, and what was typed after that stays as well.
    const ok = await say(v, kind === 'timer' ? 'Timer started' : 'Added on your computer')
    if (ok && now.current === sent) done()
    else setBusy(false)
  }
  return (
    <form className="pp-form" onSubmit={(e) => { e.preventDefault(); void send() }}>
      <div className="pp-kinds" role="radiogroup" aria-label="What to add">{KINDS.map(([k, n]) => <button key={k} type="button" role="radio" aria-checked={k === kind} onClick={() => setKind(k)}>{n}</button>)}</div>
      {kind === 'note' ? <textarea autoFocus rows={5} maxLength={4000} aria-label="Note" placeholder="Write it down" value={text} onChange={(e) => setText(e.target.value)} /> : kind === 'timer' ? <label>Minutes<input type="number" inputMode="numeric" min={1} max={1440} value={min} onChange={(e) => setMin(+e.target.value)} /></label>
        : <input autoFocus maxLength={200} aria-label={kind === 'task' ? 'Task' : 'Reminder'} placeholder={kind === 'task' ? 'What needs doing?' : 'Remind me to'} value={text} onChange={(e) => setText(e.target.value)} />}
      {kind === 'remind' && <label>When<input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>}
      <button type="submit" className="pp-go" disabled={!on || busy || (kind === 'timer' ? !(min > 0) : !text.trim() || (kind === 'remind' && !at))}>{kind === 'timer' ? 'Start' : 'Add'}</button>
      {!on && <p className="pp-fine">Your computer is not reachable, so nothing can be added right now.</p>}
    </form>
  )
}

/** The pages of the phone. They are kept on the computer. */
function Arrange({ pages }: { pages: PhonePage[] }) {
  const { on, say } = useHere()
  /** One change at a time goes to the computer, which makes it to the pages it has by then. */
  const edit = (e: PageEdit) => say({ do: 'page', edit: e })
  /** The same page keeps its id until it is there, so that trying again cannot make two of it. */
  const next = useRef(uid())
  const add = async () => { const id = next.current; if (await edit({ id, to: 'add', name: 'New page' }) && next.current === id) next.current = uid() }
  return (
    <fieldset className="pp-arrange" disabled={!on}>
      {pages.map((p, i) => (
        <section key={p.id}>
          <div className="pp-line"><input aria-label="Name of this page" maxLength={24} defaultValue={p.name} onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== p.name) edit({ id: p.id, to: 'name', name }) }} />
            <button type="button" className="pp-round" aria-label={`Move ${p.name} earlier`} disabled={!i} onClick={() => edit({ id: p.id, to: 'earlier' })}><ArrowUp size={17} aria-hidden /></button>
            <button type="button" className="pp-round" aria-label={`Remove ${p.name}`} disabled={pages.length < 2} onClick={() => edit({ id: p.id, to: 'remove' })}><Trash2 size={17} aria-hidden /></button></div>
          <ul>{p.cards.map((c, j) => <li key={c}><Icon name={CARDS[c].icon} size={18} /><span>{CARDS[c].name}</span>
            <button type="button" className="pp-round" aria-label={`Move ${CARDS[c].name} up`} disabled={!j} onClick={() => edit({ id: p.id, to: 'up', card: c })}><ArrowUp size={17} aria-hidden /></button>
            <button type="button" className="pp-round" aria-label={`Move ${CARDS[c].name} down`} disabled={j === p.cards.length - 1} onClick={() => edit({ id: p.id, to: 'down', card: c })}><ArrowDown size={17} aria-hidden /></button>
            <button type="button" className="pp-round" aria-label={`Take ${CARDS[c].name} off`} onClick={() => edit({ id: p.id, to: 'off', card: c })}><X size={17} aria-hidden /></button></li>)}</ul>
          <div className="pp-line wrap">{(Object.keys(CARDS) as CardType[]).filter((c) => !p.cards.includes(c)).map((c) => <button key={c} type="button" className="pp-pill" onClick={() => edit({ id: p.id, to: 'on', card: c })}><Plus size={14} aria-hidden /> {CARDS[c].name}</button>)}</div>
        </section>
      ))}
      {pages.length < MOST_PAGES && <button type="button" className="pp-quiet" onClick={() => void add()}>Add a page</button>}
      <p className="pp-fine">This is kept on your computer, for every phone you pair. It does not touch the layout of the computer.</p>
    </fieldset>
  )
}
