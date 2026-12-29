import { Coffee, GlassWater, Minus, Plus } from 'lucide-react'
import { dayKey, plusDays } from '../../../core/numbers'
import type { Cup } from '../../../core/things'
import { pour, useThings } from '../../../store/things'
import { cheer } from '../../../store/ui'
import { cx, IconButton, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../nudges'
import { useBox } from './bits'

const gone = (at: number | undefined, now: number) => { if (!at || dayKey(at) !== dayKey(now)) return ''; const m = Math.floor((now - at) / 60e3); return m < 1 ? 'Last one just now' : m < 60 ? `Last one ${m} min ago` : `Last one ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''} ago` }

export default function Nudges() {
  const o = useMine(options)
  const cups = useThings((s) => s.cups)
  const cupAt = useThings((s) => s.cupAt)
  const now = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const what = (['water', 'breaks'] as const).filter((x) => o.what === 'both' || o.what === x)
  const room = box.h / what.length
  const week = Array.from({ length: 7 }, (_, i) => plusDays(now, i - 6))
  const one = (k: keyof Cup) => {
    const n = cups[dayKey(now)]?.[k] ?? 0
    const water = k === 'water'
    const more = () => { pour(k, 1); if (water && n + 1 === o.goal) cheer() }
    const top = Math.max(water ? o.goal : 4, ...week.map((d) => cups[dayKey(d)]?.[k] ?? 0))
    const said = o[k] ? `Every ${o[k]} min` : ''
    return (
      <section key={k} aria-label={water ? 'Water' : 'Breaks'}>
        <div className="cup-top">
          {water ? <GlassWater size={18} aria-hidden /> : <Coffee size={18} aria-hidden />}
          <span><b className="cup-n">{n}</b>{water ? ` of ${o.goal} glasses` : ` break${n === 1 ? '' : 's'} today`}</span>
          <IconButton label={water ? 'One glass less' : 'One break less'} disabled={!n} onClick={() => pour(k, -1)}><Minus size={14} /></IconButton>
          <IconButton className="main" label={water ? 'Add a glass' : 'Add a break'} onClick={more}><Plus size={15} /></IconButton>
        </div>
        {water && room > 78 && <div className="glasses" role="group" aria-label="Glasses today">{Array.from({ length: Math.max(o.goal, n) }, (_, i) => <button key={i} type="button" aria-pressed={i < n} aria-label={`${i + 1} glass${i ? 'es' : ''}`} onClick={() => { pour(k, 0, i + 1 === n ? i : i + 1); if (i + 1 >= o.goal && n < o.goal) cheer() }}><i /></button>)}</div>}
        {room > 120 && <small className="quiet">{[gone(cupAt[k], now), said].filter(Boolean).join('. ') || (water ? 'Press a glass to fill it.' : 'Get up, look at something far away.')}</small>}
        {room > 180 && <div className="cup-week" role="img" aria-label={`Last 7 days: ${week.map((d) => cups[dayKey(d)]?.[k] ?? 0).join(', ')}`}>{week.map((d) => { const v = cups[dayKey(d)]?.[k] ?? 0; return <span key={d} className={cx(dayKey(d) === dayKey(now) && 'today')}><i style={{ height: `${(v / top) * 100}%` }} className={cx(!v && 'nil')} title={`${v}`} /><small>{new Date(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</small></span> })}</div>}
      </section>
    )
  }
  return <div className={cx('cups', what.length > 1 && 'two-of')} ref={ref}>{what.map(one)}</div>
}
