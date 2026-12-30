import { Pause, Play, Plus, RotateCcw, X } from 'lucide-react'
import { readTimer, span, timeLeft } from '../../../core/timers'
import { useSettings } from '../../../store/settings'
import { keep, longer, pauseTimer, resetTimer, startTimer, takeOut, uid, useThings } from '../../../store/things'
import { toast } from '../../../store/ui'
import { Button, cx, Digits, Empty, IconButton, timeOf, useNow } from '../../../ui/kit'
import { AddLine, Bar, useBox } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { removeLine } from '../../rowmenu'

export default function Timers() {
  const timers = useThings((s) => s.timers)
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(timers.some((t) => t.endsAt) ? 1000 : 60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const start = (total: number, label: string) => { const id = uid(); keep('timers', { id, label, total, endsAt: Date.now() + total }, true) }
  const add = (text: string) => { const t = readTimer(text); if (!t) { toast('Say how long, like "tea 4 min" or "1:30".', 'bad'); return false } start(t.total, t.label) }
  const name = (t: (typeof timers)[number]) => t.label || `${span(t.total)} timer`
  return (
    <div className="timers" ref={ref}>
      <AddLine hint="tea 4 min" label="Start a timer" add={add} />
      {(!timers.length || box.h > 300) && <div className="chips">{[1, 5, 10, 30].map((m) => <Button key={m} small onClick={() => start(m * 60e3, '')} aria-label={`Start a ${m} minute timer`}>{m} min</Button>)}</div>}
      {!timers.length && <Empty title="What are you waiting for?">Press a time to start counting down. Or type what it is for and how long, like tea 4 min. Several can run at once.</Empty>}
      <ul>{timers.map((t) => {
        const left = timeLeft(t, now)
        const over = !!t.rang || (!!t.endsAt && left <= 0)
        const fresh = !t.endsAt && !t.rang && t.left === undefined
        return (
          <HeldRow name={name(t)} menu={() => [
              t.endsAt && !over ? { label: 'Pause', icon: <Pause size={16} />, run: () => pauseTimer(t.id) } : { label: over ? 'Start again' : 'Start', icon: <Play size={16} />, run: () => startTimer(t.id) },
              { label: 'One minute more', icon: <Plus size={16} />, run: () => longer(t.id, 60e3) }, { label: 'Five minutes more', icon: <Plus size={16} />, run: () => longer(t.id, 300e3) },
              ...(fresh ? [] : [{ label: 'Set it back', icon: <RotateCcw size={16} />, run: () => resetTimer(t.id) }]), 'line', removeLine(() => takeOut('timers', t.id, name(t))),
            ]} key={t.id} className={cx(over && 'over-now', !!t.endsAt && 'running')}>
            <span className="timer-words"><b className="timer-left" role="timer" aria-label={`${name(t)}, ${over ? 'done' : `${span(left)} left`}`}>{over ? 'Done' : <Digits>{span(left + (t.endsAt ? 999 : 0))}</Digits>}</b><small>{t.label || (over ? span(t.total) : '')}{t.rang ? `${t.label ? ', ' : ' '}at ${timeOf(t.rang, h24)}` : t.endsAt && left > 3600e3 ? `${t.label ? ', ' : ''}until ${timeOf(t.endsAt, h24)}` : ''}</small></span>
            <span className="row-do on">
              {box.w > 220 && <button type="button" className="icon-btn plus-min" aria-label={`One minute more for ${name(t)}`} title="One minute more" onClick={() => longer(t.id, 60e3)}>+1</button>}
              {!fresh && !over && box.w > 180 && <IconButton label={`Set ${name(t)} back`} onClick={() => resetTimer(t.id)}><RotateCcw size={14} /></IconButton>}
              {t.endsAt && !over ? <IconButton label={`Pause ${name(t)}`} onClick={() => pauseTimer(t.id)}><Pause size={15} /></IconButton> : <IconButton label={`${over ? 'Start again:' : 'Start'} ${name(t)}`} onClick={() => startTimer(t.id)}>{over ? <RotateCcw size={14} /> : <Play size={15} />}</IconButton>}
              <IconButton label={`Delete ${name(t)}`} onClick={() => takeOut('timers', t.id, name(t))}><X size={14} /></IconButton>
            </span>
            <Bar part={over ? 1 : 1 - left / t.total} />
          </HeldRow>
        )
      })}</ul>
    </div>
  )
}
