import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { EVERY, moneyIn, nextRenewal, perMonth, type Every, type Money, type Sub } from '../../../core/life'
import { dayKey, plusDays } from '../../../core/numbers'
import { daysTo, dueText } from '../../../core/when'
import { fresh, put, take, useLife } from '../../../store/life'
import { Button, cx, Empty, IconButton, money, Segmented, useNow } from '../../../ui/kit'
import { DayInput, Edit, F, Tints } from './bits'
import { midline } from './life-bits'

const noon = (d: string) => new Date(`${d}T12:00`).getTime()
const PER: Record<Every, string> = { week: 'a week', month: 'a month', quarter: 'a quarter', year: 'a year' }
/** Takes "12,50" as well as "12.50". */
const priceOf = (v: string) => { const n = Number(v.replace(/[^\d.,]/g, '').replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '')); return Number.isFinite(n) && v.trim() ? Math.round(n * 100) / 100 : null }
export function Subs() {
  const subs = useLife((s) => s.subs)
  const now = useNow(60e3)
  const [form, setForm] = useState<Sub | null>(null)
  const add = () => setForm(fresh({ title: '', price: 0, every: 'month' as const, next: dayKey(plusDays(now, 30)), tint: subs.length % 6 }))
  const rows = subs.map((s) => ({ s, day: nextRenewal(s, now) })).sort((a, b) => a.day.localeCompare(b.day))
  const month = subs.reduce((a, s) => a + perMonth(s), 0)
  const next = rows[0]
  const soon = rows.filter((r) => daysTo(noon(r.day), now) <= 7).reduce((a, r) => a + r.s.price, 0)
  const sheet = form && <SubForm first={form} old={subs.some((s) => s.id === form.id)} close={() => setForm(null)} />
  if (!subs.length) return <div className="life"><Empty title="What do you pay for every month?" action={<Button small onClick={add}><Plus size={14} /> Add a subscription</Button>}>See what it all comes to, and what renews next.</Empty>{sheet}</div>
  return (
    <div className="life subs">
      <header className="l-head"><div className="grow"><b className="l-big">{money(month)}</b><small className="quiet">a month, {money(month * 12)} a year</small></div><IconButton label="Add a subscription" onClick={add}><Plus size={16} /></IconButton></header>
      <div className="l-split" aria-hidden>{[...subs].sort((a, b) => perMonth(b) - perMonth(a)).map((s) => <i key={s.id} data-tint={s.tint} style={{ flexGrow: Math.max(perMonth(s), month / 60) }} />)}</div>
      {next && <p className="subs-next"><b>{next.s.title}</b> renews {midline(dueText(noon(next.day), now, { allDay: true }))}. {soon > 0 && `${money(soon)} this week.`}</p>}
      <ul className="l-list">{rows.map(({ s, day }) => { const n = daysTo(noon(day), now); return <li key={s.id} data-tint={s.tint}><button type="button" className="grow subs-row" onClick={() => setForm(s)}><span className="subs-mark" aria-hidden>{s.title[0]?.toUpperCase()}</span><span className="grow"><b>{s.title}</b><small className={cx(n <= 3 && 'late')}>{dueText(noon(day), now, { allDay: true })}</small></span><span className="subs-price"><b>{money(s.price)}</b><small>{PER[s.every]}</small></span></button></li> })}</ul>
      {sheet}
    </div>
  )
}
function SubForm({ first, old, close }: { first: Sub; old: boolean; close: () => void }) {
  const [s, set] = useState(first)
  const [price, setPrice] = useState(first.price ? String(first.price) : '')
  const n = priceOf(price)
  return (
    <Edit title={old ? 'Subscription' : 'New subscription'} onClose={close} can={!!s.title.trim() && n !== null && !!s.next} onSave={() => put('subs', { ...s, title: s.title.trim(), price: n! })} onDelete={old ? () => take('subs', s.id) : undefined}>
      <F name="Name"><input data-first value={s.title} maxLength={80} placeholder="Music" onChange={(e) => set({ ...s, title: e.target.value })} /></F>
      <F name="Price"><input inputMode="decimal" value={price} placeholder="9.99" onChange={(e) => setPrice(e.target.value)} /></F>
      <F name="Every"><select value={s.every} onChange={(e) => set({ ...s, every: e.target.value as Every })}>{Object.entries(EVERY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
      <F name="Renews on"><DayInput value={s.next} required set={(d) => d && set({ ...s, next: d })} /></F>
      <div className="f all"><span>Color</span><Tints value={s.tint} set={(tint) => set({ ...s, tint })} /></div>
    </Edit>
  )
}

const KINDS = ['Home', 'Food', 'Travel', 'Fun', 'Health', 'School', 'Shopping', 'Other']
export function Finance() {
  const list = useLife((s) => s.money)
  const subs = useLife((s) => s.subs)
  const now = useNow(60e3)
  const [off, setOff] = useState(0)
  const [form, setForm] = useState<Money | null>(null)
  const at = new Date(new Date(now).getFullYear(), new Date(now).getMonth() + off, 1)
  const key = (n: number) => dayKey(new Date(at.getFullYear(), at.getMonth() + n, 1)).slice(0, 7)
  const m = moneyIn(list, key(0))
  const bars = Array.from({ length: 6 }, (_, i) => ({ k: key(i - 5), ...moneyIn(list, key(i - 5)) }))
  const max = Math.max(1, ...bars.flatMap((b) => [b.came, b.went]))
  const left = m.came - m.went
  const add = () => setForm(fresh({ title: '', day: dayKey(now), amount: -0, kind: 'Food' }))
  const sheet = form && <MoneyForm first={form} old={list.some((x) => x.id === form.id)} close={() => setForm(null)} />
  if (!list.length) return <div className="life"><Empty title="Where does the money go?" action={<Button small onClick={add}><Plus size={14} /> Add the first</Button>}>Put in what you earn and spend. It stays on this device, no bank needed.</Empty>{sheet}</div>
  return (
    <div className="life fin">
      <header className="l-head"><div className="grow"><small className="quiet">{at.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</small><b className={cx('l-big', left < 0 && 'late')}>{left < 0 ? '-' : ''}{money(Math.abs(left))} <small>{left < 0 ? 'over' : 'left'}</small></b></div><IconButton label="Month before" onClick={() => setOff(off - 1)}><ChevronLeft size={15} /></IconButton><IconButton label="Month after" disabled={off >= 0} onClick={() => setOff(off + 1)}><ChevronRight size={15} /></IconButton><IconButton label="Add an entry" onClick={add}><Plus size={16} /></IconButton></header>
      <div className="fin-top">
        <div className="fin-bars" role="img" aria-label={bars.map((b) => `${b.k}: in ${money(b.came)}, out ${money(b.went)}`).join('. ')}>{bars.map((b) => <span key={b.k} title={`In ${money(b.came)}, out ${money(b.went)}`}><span><i className="in" style={{ height: `${(b.came / max) * 100}%` }} /><i className="out" style={{ height: `${(b.went / max) * 100}%` }} /></span><small>{new Date(`${b.k}-15T12:00`).toLocaleDateString(undefined, { month: 'short' })}</small></span>)}</div>
        <dl className="l-facts tall"><div><dt><i className="in" />In</dt><dd>{money(m.came)}</dd></div><div><dt><i className="out" />Out</dt><dd>{money(m.went)}</dd></div>{subs.length > 0 && <div><dt>Subscriptions</dt><dd>{money(subs.reduce((a, s) => a + perMonth(s), 0))}</dd></div>}</dl>
      </div>
      {m.kinds.length > 0 && <ul className="fin-kinds">{m.kinds.slice(0, 5).map(([k, n]) => <li key={k}><span>{k}</span><i><i style={{ width: `${(n / m.kinds[0]![1]) * 100}%` }} /></i><b>{money(n)}</b></li>)}</ul>}
      <ul className="l-list">{[...m.list].sort((a, b) => b.day.localeCompare(a.day)).map((x) => <li key={x.id}><button type="button" className="grow subs-row" onClick={() => setForm(x)}><span className="grow"><b>{x.title}</b><small>{new Date(noon(x.day)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{x.amount < 0 && `, ${x.kind}`}</small></span><b className={cx(x.amount > 0 && 'plus')}>{x.amount > 0 ? '+' : ''}{x.amount < 0 ? `-${money(-x.amount)}` : money(x.amount)}</b></button></li>)}{!m.list.length && <li className="quiet none">Nothing this month.</li>}</ul>
      {sheet}
    </div>
  )
}
function MoneyForm({ first, old, close }: { first: Money; old: boolean; close: () => void }) {
  const [x, set] = useState(first)
  const [way, setWay] = useState<'out' | 'in'>(first.amount > 0 ? 'in' : 'out')
  const [sum, setSum] = useState(first.amount ? String(Math.abs(first.amount)) : '')
  const n = priceOf(sum)
  return (
    <Edit title={old ? 'Entry' : 'New entry'} onClose={close} can={!!n && !!x.title.trim()} onSave={() => put('money', { ...x, title: x.title.trim(), amount: way === 'out' ? -n! : n!, kind: way === 'in' ? 'In' : x.kind === 'In' ? 'Other' : x.kind })} onDelete={old ? () => take('money', x.id) : undefined}>
      <div className="all"><Segmented label="Direction" value={way} set={setWay} options={[{ id: 'out', name: 'Went out' }, { id: 'in', name: 'Came in' }]} /></div>
      <F name="Amount"><input data-first inputMode="decimal" value={sum} placeholder="24.50" onChange={(e) => setSum(e.target.value)} /></F>
      <F name="What for"><input value={x.title} maxLength={120} placeholder={way === 'out' ? 'Groceries' : 'Paycheck'} onChange={(e) => set({ ...x, title: e.target.value })} /></F>
      <F name="Day"><DayInput value={x.day} required set={(day) => day && set({ ...x, day })} /></F>
      {way === 'out' && <F name="Kind"><select value={x.kind} onChange={(e) => set({ ...x, kind: e.target.value })}>{[...new Set([...KINDS, x.kind])].filter((k) => k && k !== 'In').map((k) => <option key={k}>{k}</option>)}</select></F>}
    </Edit>
  )
}
