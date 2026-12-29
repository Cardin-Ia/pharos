import { Bell, Pause, Play } from 'lucide-react'
import { WayBack, useUnread } from '../app/Bars'
import { useData } from '../store/data'
import { ui } from '../store/ui'
import { Button } from '../ui/kit'
import { Clock } from '../widgets/basic'
import { useNext } from './next'
import { Parts } from './Parts'

/** The time, the next thing, and nothing that asks for attention. */
export function Minimal() {
  const { list, open, timer } = useNext(1)
  const n = useUnread()
  const { pauseTimer, resumeTimer } = useData()
  const next = list[0]
  return (
    <main className="minimal">
      <Parts place="minimal" own={(p) => {
        if (p.type === '@clock') return <Clock />
        if (p.type === '@next' && !p.set?.count) return <div className="minimal-next">{next ? <p><b>{next.title}</b> <span>{next.when}</span></p> : <p><span>Nothing ahead that has a time on it.</span></p>}</div>
        if (p.type === '@chips') return (
          <div className="minimal-next"><div className="btn-line">
            {timer && <Button small onClick={timer.running ? pauseTimer : resumeTimer}>{timer.running ? <Pause size={13} /> : <Play size={13} />} {timer.text}</Button>}
            {open > 0 && <Button small onClick={() => ui({ palette: true })}>{open} open task{open === 1 ? '' : 's'}</Button>}
            {n > 0 && <Button small onClick={() => ui({ sheet: 'signals' })}><Bell size={13} /> {n} new signal{n === 1 ? '' : 's'}</Button>}
          </div></div>
        )
        return undefined
      }} />
      <WayBack edit="minimal" />
    </main>
  )
}
