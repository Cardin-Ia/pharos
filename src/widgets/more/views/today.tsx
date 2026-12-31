import { ArrowUpRight, Check } from 'lucide-react'
import { plusDays } from '../../../core/numbers'
import { dueText } from '../../../core/when'
import { useData } from '../../../store/data'
import { useSettings } from '../../../store/settings'
import { ui } from '../../../store/ui'
import { hourMarks } from '../../../today/day'
import { tick } from '../../../today/do'
import { Timeline } from '../../../today/Timeline'
import { Ahead } from '../../../today/Today'
import { useDays } from '../../../today/useDay'
import { Button, cx, Empty, IconButton } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../today'
import { useBox } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { taskThing } from '../../across'
import { taskMenu } from '../../rowmenu'

/** Small shows what is next. With more height comes the timeline, and with more width the two stand side by side. */
export default function TodayWidget() {
  const o = useMine(options)
  const { of, now, gap, feed } = useDays()
  const known = useData((s) => s.tasks.length + s.deadlines.length + s.reminders.length > 0)
  const h24 = useSettings((s) => s.clock24)
  const [ref, box] = useBox<HTMLDivElement>()
  const d = of(plusDays(now, 0))
  const wide = box.w >= 430
  const room = box.h - 34 - (wide ? 0 : 92)
  const hours = hourMarks(d.lo, d.hi).length - 1
  const line = o.line && room >= 130
  const list = [...d.left.filter((r) => r.kind === 'task').map((r) => ({ id: r.id, title: r.title, late: dueText(r.at, now, { allDay: true }) })), ...d.todo.map((t) => ({ id: t.id, title: t.title, late: '' }))]
  const fit = wide ? Math.floor((box.h - 34 - 100) / 34) : line ? 0 : Math.floor((room + 8) / 34)
  return (
    <div className={cx('td-mini', wide && 'wide')} ref={ref}>
      <header><h2>{new Date(now).toLocaleDateString(undefined, { weekday: 'long' })} <span>{new Date(now).getDate()}</span></h2><IconButton label="Open your day" onClick={() => ui({ sheet: 'today' })}><ArrowUpRight size={15} /></IconButton></header>
      <div>
        {!known && !feed.data && !gap(now) && !d.timed.length && !list.length
          ? <Empty title="What is on today?" action={<Button small onClick={() => ui({ sheet: 'today' })}>Open your day</Button>}>This shows what comes next and how full the day is. Add a task with a time, a class or your calendar, and it fills up.</Empty>
          : <Ahead d={d} now={now} h24={h24} word="today" gap={gap(now)} />}
        {o.todo && fit > 0 && list.length > 0 && <ul className="td-list">{list.slice(0, fit).map((t) => <HeldRow name={t.title} menu={() => taskMenu(t.id)} give={() => taskThing(t.id)} key={t.id}><button type="button" className="tick" role="checkbox" aria-checked={false} aria-label={t.title} onClick={() => tick(t.id)}><Check size={13} strokeWidth={3} aria-hidden /></button><span><b>{t.title}</b></span>{t.late && <small>{t.late}</small>}</HeldRow>)}</ul>}
      </div>
      {line && <div className="td-mini-line"><Timeline small d={d} lo={d.lo} hi={d.hi} now={now} perHour={Math.max(11, ((wide ? box.h - 34 : room) - 17) / hours)} /></div>}
    </div>
  )
}
