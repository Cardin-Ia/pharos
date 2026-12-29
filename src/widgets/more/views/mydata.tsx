import { List as ListIcon } from 'lucide-react'
import { useContext, useMemo, useState } from 'react'
import type { ServiceData } from '../../../connect/sources/service'
import { asNumber, dig, label, leaves, say } from '../../../core/fields'
import { useLayout } from '../../../store/layout'
import { useSettings } from '../../../store/settings'
import { change } from '../../../store/undo'
import { Button, cx } from '../../../ui/kit'
import { LinkView } from '../../link'
import { ThisWidget, useMine } from '../../options'
import { options, SLOTS } from '../mydata'

type Set = ReturnType<typeof useMine<typeof options>>
interface Cell { path: string; name: string; unit: string }
const cells = (o: Set): Cell[] => SLOTS.map((i) => ({ path: o[`p${i}`], name: o[`n${i}`], unit: o[`u${i}`] })).filter((c) => c.path || c.name)

export default function MyData() {
  const o = useMine(options)
  const [picking, setPicking] = useState(false)
  return (
    <LinkView<ServiceData> source="service" only={o.from} say="Your own data goes here">{(all) => {
      const { data, link } = all[0]!
      const own = cells(o)
      if (picking || (!own.length && !(o.look === 'list' && o.list))) return <Picker json={data.json} from={link.id} o={o} close={own.length || picking ? () => setPicking(false) : undefined} start={() => setPicking(true)} />
      return <><Shown json={data.json} o={o} own={own} title={o.title || (o.from ? '' : link.name || '')} /><button type="button" className="md-edit" onClick={() => setPicking(true)}>Pick fields</button></>
    }}</LinkView>
  )
}

function Shown({ json, o, own, title }: { json: unknown; o: Set; own: Cell[]; title: string }) {
  const h24 = useSettings((s) => s.clock24)
  const val = (x: unknown, c: Cell) => { const v = dig(x, c.path); return say(v, h24) + (c.unit && v !== undefined && v !== null ? (/^[°%]/.test(c.unit) ? c.unit : ` ${c.unit}`) : '') }
  const name = (c: Cell) => c.name || label(c.path)
  const head = title && <h3 className="md-title">{title}</h3>
  if (o.look === 'list') {
    const list = dig(json, o.list)
    if (!Array.isArray(list)) return <>{head}<p className="quiet">There is no list at "{o.list || 'the top'}" in the last answer.</p></>
    if (!list.length) return <>{head}<p className="quiet">The list is empty.</p></>
    return <>{head}<ul className="lines">{list.slice(0, 50).map((x, i) => <li key={i}><div className="line"><span><b>{own[0] ? val(x, own[0]) : say(x, h24)}</b>{own.length > 1 && <small>{own.slice(1).map((c) => `${name(c)}: ${val(x, c)}`).join(' · ')}</small>}</span></div></li>)}</ul></>
  }
  if (o.look === 'big') return <div className="md-big">{head}<b className="digits">{val(json, own[0]!)}</b><span>{name(own[0]!)}</span>{own.length > 1 && <dl>{own.slice(1).map((c) => <div key={c.path}><dt>{name(c)}</dt><dd>{val(json, c)}</dd></div>)}</dl>}</div>
  if (o.look === 'bar') {
    const nums = own.map((c) => asNumber(dig(json, c.path)))
    const top = Math.max(0, ...nums.map((n) => n ?? 0))
    return <>{head}<ul className="md-bars">{own.map((c, i) => <li key={c.path}><span>{name(c)}</span><b className="digits">{val(json, c)}</b><i aria-hidden><i style={{ width: `${top ? (Math.max(0, nums[i] ?? 0) / top) * 100 : 0}%` }} /></i></li>)}</ul></>
  }
  return <>{head}<dl className="md-rows">{own.map((c) => <div key={c.path}><dt>{name(c)}</dt><dd className="digits">{val(json, c)}</dd></div>)}</dl></>
}

/** The answer as it came, to point at. Up to four fields, or a list and what to show of each entry. */
function Picker({ json, from, o, close, start }: { json: unknown; from: string; o: Set; close?: () => void; start: () => void }) {
  const w = useContext(ThisWidget)
  const all = useMemo(() => leaves(json), [json])
  const [find, setFind] = useState('')
  // Inside a list the path of the first entry stands for every entry.
  const base = o.look === 'list' && o.list ? `${o.list}/0/` : ''
  const own = SLOTS.map((i) => o[`p${i}`])
  const put = (patch: Parameters<ReturnType<typeof useLayout.getState>['setWidget']>[1]) => { if (w) { start(); change('Change My data', () => useLayout.getState().setWidget(w.id, patch)) } }
  const toggle = (path: string) => {
    const p = base && path.startsWith(base) ? path.slice(base.length) : path
    const at = own.indexOf(p)
    const free = own.indexOf('')
    if (at >= 0) put({ [`p${at + 1}`]: undefined, [`n${at + 1}`]: undefined, [`u${at + 1}`]: undefined })
    else if (free >= 0) put({ [`p${free + 1}`]: p, ...(!o.from && { from }) })
  }
  const useList = (path: string) => put({ look: 'list', list: path, ...(!o.from && { from }), ...Object.fromEntries(SLOTS.flatMap((i) => [[`p${i}`, undefined], [`n${i}`, undefined], [`u${i}`, undefined]])) })
  const q = find.trim().toLowerCase()
  const rows = all.filter((l) => (!base || l.path.startsWith(base) || l.list) && (!q || `${l.path} ${say(l.value)}`.toLowerCase().includes(q)))
  const full = !own.includes('')
  return (
    <div className="md-pick">
      <p className="fine">{base ? 'Pick what to show of each entry.' : 'Pick up to four values, or a list.'}</p>
      {all.length > 12 && <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a field" aria-label="Find a field" />}
      <ul>{rows.map((l) => {
        const p = base && l.path.startsWith(base) ? l.path.slice(base.length) : l.path
        const on = l.list ? o.look === 'list' && o.list === l.path : own.includes(p)
        return <li key={l.path + l.list}><button type="button" aria-pressed={on} disabled={!l.list && !on && full} className={cx(l.list && 'is-list')} onClick={() => (l.list ? (on ? put({ look: undefined, list: undefined }) : useList(l.path)) : toggle(l.path))}>{l.list && <ListIcon size={14} aria-hidden />}<span>{p.replaceAll('/', ' › ').replaceAll('~1', '/').replaceAll('~0', '~') || (l.list ? 'The whole list' : 'The value')}</span><em>{say(l.value)}</em></button></li>
      })}</ul>
      {!rows.length && <p className="quiet">Nothing like that is in the answer.</p>}
      {close && <Button small tone="main" onClick={close}>Done</Button>}
    </div>
  )
}
