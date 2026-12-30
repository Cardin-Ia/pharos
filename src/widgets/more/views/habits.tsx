import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { daysText } from '../../../core/classes'
import { habitRate, habitStreak, isDone, wanted, type Habit } from '../../../core/habits'
import { dayKey, plusDays } from '../../../core/numbers'
import { change, reorder, takeOut, tickHabit, uid, useThings } from '../../../store/things'
import { cheer } from '../../../store/ui'
import { Button, cx, Empty, IconButton, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../habits'
import { Days, Edit, F, Grip, useBox, useCarry } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { changeLine, removeLine } from '../../rowmenu'

const blank = (): Habit => ({ id: uid(), title: '', days: [], done: [], createdAt: Date.now() })

export default function Habits() {
  const o = useMine(options)
  const habits = useThings((s) => s.habits)
  const now = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const [form, setForm] = useState<Habit | null>(null)
  const move = (id: string, onto: string) => reorder('habits', id, onto)
  const carry = useCarry('data-row', move)
  const sheet = form && <Form key={form.id} first={form} old={habits.some((h) => h.id === form.id)} close={() => setForm(null)} />
  if (!habits.length) return <><Empty title="Start with one habit" action={<Button small onClick={() => setForm(blank())}><Plus size={14} /> Add a habit</Button>}>Something small, every day or on the days you choose.</Empty>{sheet}</>
  const today = habits.filter((h) => wanted(h, now) || isDone(h, now))
  const done = today.filter((h) => isDone(h, now)).length
  const list = (o.all ? habits : today).slice()
  if (o.order === 'open') list.sort((a, b) => Number(isDone(a, now)) - Number(isDone(b, now)))
  // As many whole weeks as there is room for next to the names.
  const weeks = box.w < 330 ? 0 : Math.min(5, Math.max(1, Math.floor((box.w - 230) / 118)))
  const toggle = (h: Habit, day: number) => { const on = !isDone(h, day); tickHabit(h.id, dayKey(day), on); if (on && today.every((x) => x.id === h.id || isDone(x, now))) cheer() }
  return (
    <div className="habits" ref={ref}>
      <header className="thing-top"><span><b>{done}</b> of {today.length} today</span><IconButton label="Add a habit" onClick={() => setForm(blank())}><Plus size={16} /></IconButton></header>
      <ul>{list.map((h) => {
        const s = habitStreak(h, now)
        const on = isDone(h, now)
        const free = !wanted(h, now) && !on
        return (
          <HeldRow name={h.title} menu={() => [{ label: on ? 'Not done today' : 'Done today', icon: <Check size={16} />, run: () => toggle(h, now) }, changeLine(() => setForm(h)), 'line', removeLine(() => takeOut('habits', h.id, h.title))]} key={h.id} data-row={h.id} className={cx(carry.held?.id === h.id && 'held', carry.held?.over === h.id && carry.held.id !== h.id && 'over')}>
            <button type="button" className={cx('tick', free && 'free')} role="checkbox" aria-checked={on} aria-label={`${h.title}, today`} onClick={() => toggle(h, now)}><Check size={13} strokeWidth={3} /></button>
            <button type="button" className="habit-name" onClick={() => setForm(h)}><b>{h.title}</b><small>{free ? `Not today. ${daysText(h.days)}` : s.now ? `${s.now} in a row${s.best > s.now ? `, best ${s.best}` : ''}` : s.best ? `Best ${s.best} in a row` : daysText(h.days)}</small></button>
            {weeks > 0 && <span className="habit-days" role="group" aria-label={`Last ${weeks * 7} days of ${h.title}`}>{Array.from({ length: weeks * 7 }, (_, i) => {
              const day = plusDays(now, i + 1 - weeks * 7)
              const was = isDone(h, day)
              const name = new Date(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
              // Only the last week can be put right here. Tab would never end otherwise.
              return i >= weeks * 7 - 7 ? <button key={i} type="button" role="checkbox" aria-checked={was} aria-label={name} title={name} className={cx(was && 'on', !wanted(h, day) && 'free')} onClick={() => toggle(h, day)} /> : <i key={i} title={`${name}${was ? ', done' : ''}`} className={cx(was && 'on', !wanted(h, day) && 'free')} />
            })}</span>}
            {o.order === 'mine' && <Grip name={h.title} id={h.id} ids={list.map((x) => x.id)} move={move} start={carry.start} />}
          </HeldRow>
        )
      })}</ul>
      {sheet}
    </div>
  )
}

function Form({ first, old, close }: { first: Habit; old: boolean; close: () => void }) {
  const [h, set] = useState(first)
  const now = Date.now()
  const s = habitStreak(h, now)
  const r = habitRate(h, now, 30)
  return (
    <Edit title={old ? first.title : 'Add a habit'} onClose={close} can={!!h.title.trim()} onSave={() => change('habits', first, { ...h, title: h.title.trim() }, old, first.title)} onDelete={old ? () => takeOut('habits', h.id, first.title) : undefined}>
      <F name="What" wide><input data-first value={h.title} maxLength={120} placeholder="Read for ten minutes" onChange={(e) => set({ ...h, title: e.target.value })} /></F>
      <div className="f all"><span>{daysText(h.days)}{!h.days.length && ', or only on these'}</span><Days label="Days" value={h.days} set={(d) => set({ ...h, days: d.length > 6 ? [] : d })} /></div>
      {old && <p className="quiet all">{s.now} in a row now, {s.best} at best. {r.of > 0 && `Done ${r.done} of ${r.of} times in the last 30 days.`}</p>}
    </Edit>
  )
}
