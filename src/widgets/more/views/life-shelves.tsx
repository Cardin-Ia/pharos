import { ArrowUpRight, ChevronLeft, ChevronRight, Clapperboard, Copy, Gamepad2, Minus, Plus, Tv } from 'lucide-react'
import { useState } from 'react'
import { CARRIERS, carrierOf, PARCEL, SHELF, type Book, type CarrierId, type Media, type Milestone, type Parcel, type ParcelState, type Shelf } from '../../../core/life'
import { dayKey, plusDays } from '../../../core/numbers'
import { daysTo, dueText } from '../../../core/when'
import { platform } from '../../../platform'
import { alter, fresh, put, take, useLife, write } from '../../../store/life'
import { cheer } from '../../../store/ui'
import { Button, cx, Empty, IconButton, Segmented, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options as journalOptions } from '../journal'
import { copy, DayInput, Edit, F, Tints, Writing } from './bits'
import { midline, Stars } from './life-bits'

const noon = (d: string) => new Date(`${d}T12:00`).getTime()
const states = Object.entries(SHELF) as [Shelf, string][]
export function Reading() {
  const books = useLife((s) => s.books)
  const [form, setForm] = useState<Book | null>(null)
  const [tab, setTab] = useState<Shelf>('want')
  const add = (state: Shelf = 'want') => setForm(fresh({ title: '', state, tint: books.length % 6 }))
  const now = books.filter((b) => b.state === 'now')
  const rest = books.filter((b) => b.state === (tab === 'now' ? 'want' : tab))
  const sheet = form && <BookForm first={form} old={books.some((b) => b.id === form.id)} close={() => setForm(null)} />
  const turn = (b: Book, by: number) => { const page = Math.max(0, Math.min(b.pages ?? 1e5, (b.page ?? 0) + by)); const end = !!b.pages && page >= b.pages; alter('books', b.id, { page, ...(end && { state: 'done' as const }) }); if (end) cheer() }
  if (!books.length) return <div className="life"><Empty title="What are you reading?" action={<Button small onClick={() => add('now')}><Plus size={14} /> Add a book</Button>}>Keep your place, and the pile of what comes next.</Empty>{sheet}</div>
  return (
    <div className="life read">
      {now.map((b) => <article key={b.id} data-tint={b.tint} className="read-now"><button type="button" className="spine" aria-label={`Change ${b.title}`} onClick={() => setForm(b)}><b>{b.title}</b><small>{b.by}</small></button><div className="grow"><b>{b.title}</b>{b.by && <small className="quiet">{b.by}</small>}
        <span className="read-far">{b.pages ? <><span className="fillbar" role="progressbar" aria-label={`How far in ${b.title}`} aria-valuenow={Math.round(((b.page ?? 0) / b.pages) * 100)}><i style={{ width: `${((b.page ?? 0) / b.pages) * 100}%` }} /></span><small>Page {b.page ?? 0} of {b.pages}</small></> : <small>Page {b.page ?? 0}</small>}</span>
        <span className="btn-line"><IconButton label="Ten pages back" onClick={() => turn(b, -10)}><Minus size={14} /></IconButton><Button small onClick={() => turn(b, 10)}>10 pages more</Button><Button small onClick={() => { alter('books', b.id, { state: 'done', ...(b.pages && { page: b.pages }) }); cheer() }}>Finished</Button></span></div></article>)}
      <div className="l-tools"><Segmented label="Shelf" value={tab === 'now' ? 'want' : tab} set={setTab} options={[{ id: 'want', name: `Up next ${books.filter((b) => b.state === 'want').length}` }, { id: 'done', name: `Finished ${books.filter((b) => b.state === 'done').length}` }]} /><IconButton label="Add a book" onClick={() => add()}><Plus size={16} /></IconButton></div>
      <ul className="read-shelf">{rest.map((b) => <li key={b.id} data-tint={b.tint}><button type="button" className="spine" onClick={() => setForm(b)} title={b.title}><b>{b.title}</b><small>{b.by}</small></button>{b.state === 'want' ? <button type="button" className="link" onClick={() => alter('books', b.id, { state: 'now' })}>Start</button> : <Stars value={b.stars} />}</li>)}{!rest.length && <li className="quiet none">Nothing on this shelf yet.</li>}</ul>
      {sheet}
    </div>
  )
}
function BookForm({ first, old, close }: { first: Book; old: boolean; close: () => void }) {
  const [b, set] = useState(first)
  const n = (v: string) => (v ? Math.max(0, Math.min(99_999, Math.round(+v) || 0)) || undefined : undefined)
  return (
    <Edit title={old ? 'Book' : 'New book'} onClose={close} can={!!b.title.trim()} onSave={() => put('books', { ...b, title: b.title.trim() })} onDelete={old ? () => take('books', b.id) : undefined}>
      <F name="Title"><input data-first value={b.title} maxLength={200} onChange={(e) => set({ ...b, title: e.target.value })} /></F>
      <F name="By"><input value={b.by ?? ''} maxLength={120} onChange={(e) => set({ ...b, by: e.target.value || undefined })} /></F>
      <F name="Where it is"><select value={b.state} onChange={(e) => set({ ...b, state: e.target.value as Shelf })}>{states.map(([k, v]) => <option key={k} value={k}>{k === 'now' ? 'Reading it' : v}</option>)}</select></F>
      <F name="Pages"><input type="number" min={1} value={b.pages ?? ''} onChange={(e) => set({ ...b, pages: n(e.target.value) })} /></F>
      {b.state === 'now' && <F name="You are on page"><input type="number" min={0} value={b.page ?? ''} onChange={(e) => set({ ...b, page: n(e.target.value) })} /></F>}
      {b.state === 'done' && <div className="f"><span>How good</span><Stars value={b.stars} set={(stars) => set({ ...b, stars })} /></div>}
      <div className="f all"><span>Cover</span><Tints value={b.tint} set={(tint) => set({ ...b, tint })} /></div>
    </Edit>
  )
}

const KIND = { movie: ['Movie', Clapperboard], show: ['Show', Tv], game: ['Game', Gamepad2] } as const
export function Backlog() {
  const list = useLife((s) => s.backlog)
  const [kind, setKind] = useState<'all' | Media['kind']>('all')
  const [form, setForm] = useState<Media | null>(null)
  const add = () => setForm(fresh({ title: '', kind: kind === 'all' ? 'movie' as const : kind, state: 'want' as const, tint: list.length % 6 }))
  const sheet = form && <MediaForm first={form} old={list.some((b) => b.id === form.id)} close={() => setForm(null)} />
  if (!list.length) return <div className="life"><Empty title="What do you want to see or play?" action={<Button small onClick={add}><Plus size={14} /> Add something</Button>}>Movies, shows and games, so the next free evening has a plan.</Empty>{sheet}</div>
  const mine = list.filter((x) => kind === 'all' || x.kind === kind)
  return (
    <div className="life blog">
      <div className="l-tools"><Segmented label="Kind" value={kind} set={setKind} options={[{ id: 'all', name: 'All' }, { id: 'movie', name: 'Movies' }, { id: 'show', name: 'Shows' }, { id: 'game', name: 'Games' }]} /><IconButton label="Add something" onClick={add}><Plus size={16} /></IconButton></div>
      {(['now', 'want', 'done'] as const).map((s) => { const rows = mine.filter((x) => x.state === s); return rows.length > 0 && <section key={s}><header className="l-sub"><h3>{SHELF[s]}</h3><b>{rows.length}</b></header><ul className="posters">{rows.map((x) => { const [word, I] = KIND[x.kind]; return <li key={x.id} data-tint={x.tint}><button type="button" className="poster" onClick={() => setForm(x)} aria-label={`${x.title}, ${word.toLowerCase()}. Change it`}><I size={26} strokeWidth={1.5} aria-hidden /><b>{x.title}</b></button>{s === 'done' ? <Stars value={x.stars} /> : <button type="button" className="link" onClick={() => { alter('backlog', x.id, { state: s === 'want' ? 'now' : 'done' }); if (s === 'now') cheer() }}>{s === 'want' ? 'Start' : 'Finished'}</button>}</li> })}</ul></section> })}
      {!mine.length && <p className="quiet none">None of those yet.</p>}
      {sheet}
    </div>
  )
}
function MediaForm({ first, old, close }: { first: Media; old: boolean; close: () => void }) {
  const [x, set] = useState(first)
  return (
    <Edit title={old ? 'Change it' : 'Add something'} onClose={close} can={!!x.title.trim()} onSave={() => put('backlog', { ...x, title: x.title.trim() })} onDelete={old ? () => take('backlog', x.id) : undefined}>
      <F name="Title" wide><input data-first value={x.title} maxLength={200} onChange={(e) => set({ ...x, title: e.target.value })} /></F>
      <F name="What it is"><select value={x.kind} onChange={(e) => set({ ...x, kind: e.target.value as Media['kind'] })}>{Object.entries(KIND).map(([k, [w]]) => <option key={k} value={k}>{w}</option>)}</select></F>
      <F name="Where it is"><select value={x.state} onChange={(e) => set({ ...x, state: e.target.value as Shelf })}>{states.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
      {x.state === 'done' && <div className="f all"><span>How good</span><Stars value={x.stars} set={(stars) => set({ ...x, stars })} /></div>}
      <div className="f all"><span>Poster</span><Tints value={x.tint} set={(tint) => set({ ...x, tint })} /></div>
    </Edit>
  )
}

const WAY = Object.keys(PARCEL) as ParcelState[]
export function Packages() {
  const list = useLife((s) => s.parcels)
  const now = useNow(60e3)
  const [form, setForm] = useState<Parcel | null>(null)
  const add = () => setForm(fresh({ title: '', carrier: 'other' as const, number: '', state: 'ordered' as const }))
  const rows = [...list].sort((a, b) => Number(a.state === 'here') - Number(b.state === 'here') || (a.eta ?? '9').localeCompare(b.eta ?? '9'))
  const sheet = form && <ParcelForm first={form} old={list.some((b) => b.id === form.id)} close={() => setForm(null)} />
  if (!list.length) return <div className="life"><Empty title="Waiting for something?" action={<Button small onClick={add}><Plus size={14} /> Add a package</Button>}>Paste the number and open the tracking page of the carrier with one click.</Empty>{sheet}</div>
  return (
    <div className="life pack">
      <header className="l-head"><h3 className="grow">{rows.filter((r) => r.state !== 'here').length || 'Nothing'} on the way</h3><IconButton label="Add a package" onClick={add}><Plus size={16} /></IconButton></header>
      <ul>{rows.map((p) => { const i = WAY.indexOf(p.state); return (
        <li key={p.id} className={cx(p.state === 'here' && 'here')}>
          <div className="pack-row"><button type="button" className="grow" onClick={() => setForm(p)}><b>{p.title}</b><small>{CARRIERS[p.carrier].name}{p.eta && p.state !== 'here' && `, ${midline(dueText(noon(p.eta), now, { allDay: true }))}`}</small></button>{p.number && <><IconButton label={`Copy the number of ${p.title}`} onClick={() => void copy(p.number, 'Copied the number')}><Copy size={14} /></IconButton><IconButton label={`Track ${p.title} at ${CARRIERS[p.carrier].name}`} onClick={() => platform.openUrl(CARRIERS[p.carrier].url(p.number.replace(/\s/g, '')))}><ArrowUpRight size={15} /></IconButton></>}</div>
          <div className="pack-way" role="group" aria-label={`Where ${p.title} is`}>{WAY.map((w, n) => <button key={w} type="button" aria-pressed={n === i} className={cx(n <= i && 'on')} onClick={() => { alter('parcels', p.id, { state: w }); if (w === 'here') cheer() }}><i aria-hidden /><small>{PARCEL[w]}</small></button>)}</div>
        </li>) })}</ul>
      {sheet}
    </div>
  )
}
function ParcelForm({ first, old, close }: { first: Parcel; old: boolean; close: () => void }) {
  const [p, set] = useState(first)
  return (
    <Edit title={old ? 'Package' : 'New package'} onClose={close} can={!!p.title.trim()} onSave={() => put('parcels', { ...p, title: p.title.trim(), number: p.number.trim() })} onDelete={old ? () => take('parcels', p.id) : undefined}>
      <F name="What is in it"><input data-first value={p.title} maxLength={120} placeholder="New keyboard" onChange={(e) => set({ ...p, title: e.target.value })} /></F>
      <F name="Arrives on"><DayInput value={p.eta} set={(eta) => set({ ...p, eta })} /></F>
      <F name="Tracking number"><input value={p.number} maxLength={60} spellCheck={false} onChange={(e) => { const number = e.target.value; const guess = carrierOf(number); set({ ...p, number, ...(guess !== 'other' && { carrier: guess }) }) }} /></F>
      <F name="Carrier"><select value={p.carrier} onChange={(e) => set({ ...p, carrier: e.target.value as CarrierId })}>{Object.entries(CARRIERS).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</select></F>
    </Edit>
  )
}

const ASK = ['What went well?', 'What did you learn?', 'What made you laugh?', 'What are you looking forward to?', 'What was hard, and how did you get through it?', 'Who helped you?', 'What would you do again?', 'What do you want to remember about today?', 'What can wait until tomorrow?', 'What surprised you?']
export function Journal() {
  const o = useMine(journalOptions)
  const pages = useLife((s) => s.journal)
  const now = useNow(60e3)
  const today = dayKey(now)
  const [day, setDay] = useState<string | null>(null)
  const at = day ?? today
  const d = new Date(noon(at))
  const go = (n: number) => { const k = dayKey(plusDays(noon(at), n)); setDay(k === today ? null : k) }
  const text = pages[at] ?? ''
  const q = ASK[Math.floor(noon(at) / 86400e3) % ASK.length]!
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const back = Object.keys(pages).filter((k) => k < at && k.slice(5) === at.slice(5)).sort().at(-1)
  return (
    <div className="life jour">
      <header className="l-head"><span className="jour-day" aria-hidden>{d.getDate()}</span><div className="grow"><h3>{at === today ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'long' })}</h3><small className="quiet">{d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</small></div><IconButton label="Day before" onClick={() => go(-1)}><ChevronLeft size={16} /></IconButton><IconButton label="Day after" disabled={at >= today} onClick={() => go(1)}><ChevronRight size={16} /></IconButton></header>
      <div className="jour-week">{Array.from({ length: 14 }, (_, i) => dayKey(plusDays(now, i - 13))).map((k) => <button key={k} type="button" className={cx(pages[k] && 'has')} aria-pressed={k === at} aria-label={`${new Date(noon(k)).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}${pages[k] ? ', written' : ''}`} onClick={() => setDay(k === today ? null : k)} />)}</div>
      <div className="jour-page"><Writing of={at} text={text} save={(t) => write('journal', at, t.trim() ? t : undefined)} label={`Journal for ${d.toLocaleDateString()}`} hint={o.ask ? q : 'Write something'} />{!Object.keys(pages).length && <Empty title="A page for every day">Write a line or two about today. The marks above are the last two weeks, and they fill in as you write.</Empty>}</div>
      <footer className="quiet"><small>{words ? `${words} word${words === 1 ? '' : 's'}` : 'Only on this device'}</small>{back && <button type="button" className="link" onClick={() => setDay(back)}>This day in {back.slice(0, 4)}</button>}{Object.keys(pages).length > 1 && <small>{Object.keys(pages).length} pages</small>}</footer>
    </div>
  )
}

export function Milestones() {
  const list = useLife((s) => s.milestones)
  const now = useNow(60e3)
  const today = dayKey(now)
  const [form, setForm] = useState<Milestone | null>(null)
  const add = () => setForm(fresh({ title: '', day: today, tint: list.length % 6 }))
  const sheet = form && <MileForm first={form} old={list.some((b) => b.id === form.id)} close={() => setForm(null)} />
  if (!list.length) return <div className="life"><Empty title="What are you proud of?" action={<Button small onClick={add}><Plus size={14} /> Add a milestone</Button>}>Put down what you got done and what is ahead. It makes a line worth looking at.</Empty>{sheet}</div>
  const rows = [...list].sort((a, b) => b.day.localeCompare(a.day))
  const ahead = rows.filter((m) => m.day > today).reverse()
  const done = rows.filter((m) => m.day <= today)
  const row = (m: Milestone) => { const n = daysTo(noon(m.day), now); return <li key={m.id} data-tint={m.tint} className={cx(n > 0 && 'ahead')}><button type="button" onClick={() => setForm(m)}><i aria-hidden /><span><b>{m.title}</b>{m.note && <small>{m.note}</small>}</span><time>{new Date(noon(m.day)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(m.day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) })}<small>{n > 0 ? `in ${n} day${n === 1 ? '' : 's'}` : n === 0 ? 'today' : n > -60 ? `${-n} day${n === -1 ? '' : 's'} ago` : `${Math.round(-n / 30.4)} months ago`}</small></time></button></li> }
  return (
    <div className="life mile">
      <header className="l-head"><h3 className="grow">{done.length} behind you{ahead.length > 0 && `, ${ahead.length} ahead`}</h3><IconButton label="Add a milestone" onClick={add}><Plus size={16} /></IconButton></header>
      <ol>{[...ahead].reverse().map(row)}<li className="mile-now" aria-hidden><span>Today</span></li>{done.map(row)}</ol>
      {sheet}
    </div>
  )
}
function MileForm({ first, old, close }: { first: Milestone; old: boolean; close: () => void }) {
  const [m, set] = useState(first)
  return (
    <Edit title={old ? 'Milestone' : 'New milestone'} onClose={close} can={!!m.title.trim()} onSave={() => { put('milestones', { ...m, title: m.title.trim() }); if (!old && m.day <= dayKey(Date.now())) cheer() }} onDelete={old ? () => take('milestones', m.id) : undefined}>
      <F name="What"><input data-first value={m.title} maxLength={120} placeholder="First ten customers" onChange={(e) => set({ ...m, title: e.target.value })} /></F>
      <F name="When"><DayInput value={m.day} required set={(day) => day && set({ ...m, day })} /></F>
      <F name="A few words" wide><textarea rows={2} maxLength={500} value={m.note ?? ''} onChange={(e) => set({ ...m, note: e.target.value || undefined })} /></F>
      <div className="f all"><span>Color</span><Tints value={m.tint} set={(tint) => set({ ...m, tint })} /></div>
    </Edit>
  )
}
