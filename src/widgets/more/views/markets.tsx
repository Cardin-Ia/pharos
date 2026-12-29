import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { change, type MarketData, type Quote } from '../../../connect/sources/markets'
import { cx, timeOf, useNow } from '../../../ui/kit'
import { useSettings } from '../../../store/settings'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../markets'

const price = (q: Quote) => q.price.toLocaleString(undefined, { style: 'currency', currency: q.currency, maximumFractionDigits: q.price < 1 ? 5 : 2 })
function Line({ q }: { q: Quote }) {
  if (q.line.length < 2) return null
  const all = [...q.line, q.before || q.line[0]!]
  const [lo, hi] = [Math.min(...all), Math.max(...all)]
  const c = change(q)
  const y = (v: number) => 38 - ((v - lo) / (hi - lo || 1)) * 36
  const path = q.line.map((v, i) => `${i ? 'L' : 'M'}${(i / (q.line.length - 1)) * 100} ${y(v).toFixed(2)}`).join('')
  // The dashed line is where it stood before, so being over or under it does not hang on color.
  return <svg className={cx('mk-line', c !== null && c < 0 && 'down')} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>{q.before && <path className="was" d={`M0 ${y(q.before)}H100`} />}<path d={path} /></svg>
}
function Move({ q }: { q: Quote }) {
  const c = change(q)
  if (c === null) return <small>no change known</small>
  return <small className={cx('mk-move', c < 0 && 'down')}>{c < 0 ? <ArrowDown size={13} aria-label="down" /> : <ArrowUp size={13} aria-label="up" />}{Math.abs(c).toFixed(2)}%</small>
}

export default function Markets() {
  const o = useMine(options)
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(60e3)
  const [at, setAt] = useState('')
  return (
    <LinkView<MarketData> source="markets" only={o.from} say="Prices go here">{(all) => {
      const list = [...new Map(all.flatMap((x) => x.data.quotes).map((q) => [q.symbol, q])).values()]
      const one = list.find((q) => q.symbol === at) ?? list[0]
      if (!one) return <p className="quiet">Nothing to show.</p>
      // Markets close and services lag, so the time of the price is always said when it is not from right now.
      const old = (q: Quote) => (!q.at ? 'time not known' : now - q.at > 20 * 60e3 ? `as of ${new Date(q.at).toDateString() === new Date(now).toDateString() ? timeOf(q.at, h24) : new Date(q.at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: !h24 })}` : q.coin ? 'last 24 hours' : 'today')
      if (o.look === 'big') return (
        <div className="mk-big">
          <div><span>{one.name}</span><b className="digits">{price(one)}</b><span className="mk-said"><Move q={one} /><small>{old(one)}</small></span></div>
          {o.line && <Line q={one} />}
          {list.length > 1 && <div className="mk-pick" role="group" aria-label="Which one">{list.map((q) => <button key={q.symbol} type="button" aria-pressed={q === one} onClick={() => setAt(q.symbol)}>{q.symbol}</button>)}</div>}
        </div>
      )
      const late = list.filter((q) => !q.coin).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))[0]
      return <><ul className="mk">{list.map((q) => <li key={q.symbol} title={`${q.name}, ${old(q)}`}><b>{q.symbol}</b>{o.line ? <Line q={q} /> : <span />}<span className="mk-num"><b className="digits">{price(q)}</b><Move q={q} /></span></li>)}</ul>{late && now - (late.at ?? 0) > 20 * 60e3 && <p className="fine">Stocks {old(late)}</p>}</>
    }}</LinkView>
  )
}
