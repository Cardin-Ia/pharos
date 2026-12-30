import { Play } from 'lucide-react'
import { useState } from 'react'
import { garden, plantOf, type Plant } from '../../../core/life'
import { hoursText, weekStartOf } from '../../../core/numbers'
import { useData } from '../../../store/data'
import { useSettings } from '../../../store/settings'
import { Button, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../garden'
import './life-bits'

/** Five plants, each drawn from the ground up at 0,0. */
function Draw({ kind }: { kind: number }) {
  const leaf = (x: number, y: number, r: number, s = 1) => <path className="leaf" d={`M0 0 Q ${5 * s} -6 ${11 * s} -3 Q ${7 * s} 3 0 0`} transform={`translate(${x} ${y}) rotate(${r})`} />
  if (kind === 0) return <><path className="stem" d="M0 0 Q -3 -14 1 -29" />{leaf(-1, -9, -12)}{leaf(-1, -15, 16, -1)}{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} className="petal a" rx="4.4" ry="7.4" cy="-6" transform={`translate(1 -31) rotate(${a})`} />)}<circle className="heart" cx="1" cy="-31" r="4" /></>
  if (kind === 1) return <><path className="trunk" d="M-2.6 0 L-1.4 -17 H1.4 L2.6 0 Z" /><path className="tree a" d="M0 -56 L12 -34 H-12 Z" /><path className="tree b" d="M0 -46 L15 -22 H-15 Z" /><path className="tree a" d="M0 -34 L18 -10 H-18 Z" /></>
  if (kind === 2) return <><path className="stem" d="M0 0 Q 3 -12 0 -25" />{leaf(1, -5, -34)}{leaf(1, -5, 34, -1)}<path className="petal b" d="M-8 -36 Q -9 -23 0 -23 Q 9 -23 8 -36 L4 -31 L0 -38 L-4 -31 Z" /></>
  if (kind === 3) return <><path className="trunk" d="M-3 0 Q -1 -12 -2 -22 H2 Q 1 -12 3 0 Z" /><circle className="tree b" cx="-9" cy="-28" r="11" /><circle className="tree a" cx="9" cy="-29" r="12" /><circle className="tree b" cx="0" cy="-39" r="13" />{[[-10, -30], [7, -34], [0, -44], [12, -25]].map(([x, y]) => <circle key={x} className="fruit" cx={x} cy={y} r="2.1" />)}</>
  return <>{[[-7, -17, -9], [0, -25, 0], [7, -18, 9]].map(([x, y, r]) => <g key={x}><path className="stem" d={`M0 0 Q ${x! / 3} -10 ${x} ${y}`} /><g transform={`translate(${x} ${y}) rotate(${r})`}>{[0, 1, 2, 3].map((i) => <ellipse key={i} className="petal c" cy={-i * 3.6} rx={3.1 - i * 0.5} ry="2.5" />)}</g></g>)}</>
}
export function Garden() {
  const o = useMine(options)
  const log = useData((s) => s.focusLog)
  const timer = useData((s) => s.timer)
  const work = useSettings((s) => s.focus.work)
  const now = useNow(timer ? 5000 : 60e3)
  const [on, setOn] = useState<number | null>(null)
  const from = o.span === 'week' ? weekStartOf(now) : o.span === 'month' ? new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime() : 0
  const all = garden(log, from)
  const min = all.reduce((a, p) => a + p.minutes, 0)
  const growing = timer?.kind === 'work' ? Math.min(1, 1 - (timer.endsAt ? Math.max(0, timer.endsAt - now) : (timer.left ?? 0)) / timer.total) : null
  // Rows go back up the hill. The newest stand in front, in the middle first.
  const spots = (growing === null ? all : [{ kind: plantOf(timer!.endsAt ?? now), grown: 0.12 + growing * 0.5, at: -1, minutes: 0 } as Plant, ...all]).slice(0, 56).map((p, i) => {
    let row = 0, left = i
    while (left >= 5 + row * 2) { left -= 5 + row * 2; row++ }
    const n = 5 + row * 2, side = left % 2 ? 1 : -1, k = Math.ceil(left / 2) * side
    return { p, x: 160 + k * (280 / n) + (((p.at / 7000) | 0) % 9) - 4, y: 146 - row * 13 + Math.abs(k) * 2.4, s: p.grown * 1.7 * (1 - row * 0.09), row }
  }).sort((a, b) => a.y - b.y)
  const p = on === null ? null : all.find((x) => x.at === on)
  return (
    <div className="life gard">
      <svg viewBox="0 0 320 190" preserveAspectRatio="xMidYMax slice" role="img" aria-label={`A garden of ${all.length} plants, from ${hoursText(min)} of focus`}>
        <circle className="g-sun" cx="256" cy="36" r="16" />
        <path className="g-hill far" d="M-120 104 Q 40 54 170 90 T 440 74 V 260 H -120 Z" /><path className="g-hill mid" d="M-120 120 Q 80 78 220 106 T 440 102 V 260 H -120 Z" /><path className="g-hill near" d="M-120 138 Q 120 110 330 134 T 440 130 V 260 H -120 Z" />
        {spots.map(({ p, x, y, s }) => <g key={p.at} transform={`translate(${x} ${y})`} onPointerEnter={() => setOn(p.at)} onPointerLeave={() => setOn(null)}><ellipse className="g-shade" rx={11 * s} ry={2.6 * s} /><g transform={`scale(${s})`}><g className="g-grow"><Draw kind={p.kind} /></g></g></g>)}
      </svg>
      <div className="gard-foot"><p aria-live="polite"><b>{p ? (p.label || 'Focus') : all.length ? `${all.length} plant${all.length === 1 ? '' : 's'}` : log.length ? 'Good soil' : 'What will you grow?'}</b><small>{p ? `${hoursText(p.minutes)}, ${new Date(p.at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}` : growing !== null ? 'One is growing right now' : all.length ? `${hoursText(min)} of focus` : log.length ? 'A focus session plants the first seed.' : `Every focus session you finish grows a plant here. ${o.start ? 'Press the button to start one.' : 'Start one with the focus timer.'}`}</small></p>
        {o.start && !timer && <Button small tone="main" onClick={() => useData.getState().startTimer(work, 'work')}><Play size={13} /> {work} min</Button>}</div>
    </div>
  )
}
