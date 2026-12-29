import { Flag, Pause, Play, RotateCcw } from 'lucide-react'
import { span, watchTime } from '../../../core/timers'
import { useThings, watchClear, watchGo, watchLap, watchStop } from '../../../store/things'
import { Button, cx, Digits, IconButton, useNow } from '../../../ui/kit'
import { useBox } from './bits'

export default function Stopwatch() {
  const w = useThings((s) => s.watch)
  const on = !!w.since
  // Whole seconds while it runs. The tenths show once it stands still, and at each lap.
  const now = useNow(on ? 1000 : 60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const t = watchTime(w, on ? Math.max(now, w.since!) : 0)
  const laps = w.laps.map((x, i) => x - (w.laps[i - 1] ?? 0))
  const [fast, slow] = [Math.min(...laps), Math.max(...laps)]
  return (
    <div className={cx('watch', on && 'running')} ref={ref}>
      <span className="watch-time" role="timer" style={{ fontSize: `min(${Math.min(box.w / (t >= 3600e3 ? 4.6 : 3.4), Math.max(30, (box.h - 44) * 0.6), 84)}px, 5.2rem)` }}><Digits>{span(t, !on)}</Digits></span>
      <div className="btn-line">
        <Button small tone="main" onClick={on ? watchStop : watchGo}>{on ? <><Pause size={14} /> Stop</> : <><Play size={14} /> {t ? 'Go on' : 'Start'}</>}</Button>
        {on && <IconButton label="Lap" onClick={watchLap}><Flag size={15} /></IconButton>}
        {!on && t > 0 && <IconButton label="Set back to zero" onClick={watchClear}><RotateCcw size={15} /></IconButton>}
      </div>
      {laps.length > 0 && box.h > 130 && <ol className="laps">{laps.map((x, i) => <li key={i}><span>Lap {i + 1}</span>{laps.length > 2 && (x === fast || x === slow) && <small>{x === fast ? 'Fastest' : 'Slowest'}</small>}<b>{span(x, true)}</b><time>{span(w.laps[i]!, true)}</time></li>).reverse()}</ol>}
    </div>
  )
}
