import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { GOAL_FROM, GOAL_SPAN, standing, unitOf, type Goal, type GoalFrom, type GoalSpan } from '../../../core/goals'
import { hoursText } from '../../../core/numbers'
import { useData } from '../../../store/data'
import { addGoal, change, takeOut, uid, useThings } from '../../../store/things'
import { cheer } from '../../../store/ui'
import { Button, cx, Empty, IconButton, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../goals'
import { Bar, DayInput, Edit, F, useBox } from './bits'

const blank = (): Goal => ({ id: uid(), title: '', target: 100, from: 'hand', span: 'ever', since: Date.now(), step: 1, days: {} })
const num = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 })
const SPAN: Record<GoalSpan, string> = { ever: '', day: 'today', week: 'this week', month: 'this month' }

export default function Goals() {
  const o = useMine(options)
  const goals = useThings((s) => s.goals)
  const kept = useData()
  const now = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const [form, setForm] = useState<Goal | null>(null)
  const list = goals.filter((g) => !o.which || g.id === o.which)
  const sheet = form && <Form key={form.id} first={form} count={(g) => standing(g, kept, now).n} old={goals.some((g) => g.id === form.id)} close={() => setForm(null)} />
  if (!list.length) return <><Empty title="What are you working toward?" action={<Button small onClick={() => setForm(blank())}><Plus size={14} /> Add a goal</Button>}>A number to reach. Add to it yourself, or let your focus minutes and finished tasks count.</Empty>{sheet}</>
  const one = list.length === 1
  const say = (g: Goal) => {
    const s = standing(g, kept, now)
    const u = unitOf(g)
    // Whole things cannot be done by halves, so what is left is rounded up.
    const per = s.perDay === undefined ? '' : g.from === 'focus' ? `${hoursText(Math.ceil(s.perDay))} a day` : `${num(s.perDay > 5 ? Math.ceil(s.perDay) : Math.ceil(s.perDay * 10) / 10)}${u ? ` ${u}` : ''} a day`
    const left = s.daysLeft === undefined ? '' : g.span === 'ever' ? (s.daysLeft === 0 ? 'the day has passed' : s.daysLeft === 1 ? 'last day' : `${s.daysLeft} days left`) : ''
    const text = s.done ? ['Reached', SPAN[g.span]].filter(Boolean).join(' ') : [o.pace && g.span !== 'day' && per && `${per} to get there`, left].filter(Boolean).join(', ') || (SPAN[g.span] && `${num(g.target - s.n)}${u ? ` ${u}` : ''} to go ${SPAN[g.span]}`)
    return { s, u, text }
  }
  const push = (g: Goal, n: number) => { const was = standing(g, kept, now); addGoal(g.id, n); if (!was.done && was.n + n >= g.target) cheer() }
  const steps = (g: Goal, name: string) => g.from === 'hand' && <span className="bump"><IconButton label={`Take ${num(g.step)} off ${name}`} disabled={standing(g, kept, now).n <= 0} onClick={() => push(g, -Math.min(g.step, standing(g, kept, now).n))}><Minus size={14} /></IconButton><IconButton label={`Add ${num(g.step)} to ${name}`} onClick={() => push(g, g.step)}><Plus size={14} /></IconButton></span>
  return (
    <div className={cx('goals', one && 'one')} ref={ref}>
      {one ? (() => { const g = list[0]!; const { s, u, text } = say(g); return (
        <div className={cx('goal-one', s.done && 'reached')}>
          <button type="button" className="goal-main" onClick={() => setForm(g)}><span className="big">{num(s.n)}</span><span className="unit">of {num(g.target)} {u}</span><b>{g.title}</b></button>
          <Bar part={s.part} label={g.title} />
          <div className="goal-foot"><small className="quiet">{text}</small>{steps(g, g.title)}</div>
        </div>
      ) })() : (
        <ul>{list.map((g) => { const { s, u, text } = say(g); return (
          <li key={g.id} className={cx(s.done && 'reached')}>
            <button type="button" onClick={() => setForm(g)}><b>{g.title}</b><span><b>{num(s.n)}</b> of {num(g.target)} {u}</span></button>
            {steps(g, g.title)}
            <Bar part={s.part} label={g.title} />
            {box.h > 120 && text && <small className="quiet">{text}</small>}
          </li>
        ) })}</ul>
      )}
      {!o.which && <button type="button" className="add-row" onClick={() => setForm(blank())}><Plus size={14} /> Add a goal</button>}
      {sheet}
    </div>
  )
}

function Form({ first, count, old, close }: { first: Goal; count: (g: Goal) => number; old: boolean; close: () => void }) {
  const [g, set] = useState(first)
  /** How much it has in the stretch that is picked now. What is typed here is counted from that. */
  const n = count(g)
  const [typed, setTyped] = useState<string | null>(null)
  const have = typed ?? String(n)
  const [target, setTarget] = useState(String(first.target))
  const [step, setStep] = useState(String(first.step))
  const [t, st, h] = [Number(target), Number(step), Number(have)]
  const good = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e9
  const hand = g.from === 'hand'
  const save = () => {
    // What was added meanwhile, here or in another window, stays.
    change('goals', first, { ...g, title: g.title.trim(), target: t, step: good(st) ? st : 1, unit: g.unit?.trim() || undefined, by: g.span === 'ever' ? g.by : undefined }, old, first.title)
    if (hand && Number.isFinite(h) && h >= 0 && h !== n) addGoal(g.id, h - n)
  }
  return (
    <Edit title={old ? first.title : 'Add a goal'} onClose={close} can={!!g.title.trim() && good(t) && (!hand || (good(st) && h >= 0))} onSave={save} onDelete={old ? () => takeOut('goals', g.id, first.title) : undefined}>
      <F name="Goal" wide><input data-first value={g.title} maxLength={120} placeholder="Pages of the thesis" onChange={(e) => set({ ...g, title: e.target.value })} /></F>
      <F name="What counts"><select value={g.from} onChange={(e) => set({ ...g, from: e.target.value as GoalFrom })}>{Object.entries(GOAL_FROM).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></F>
      <F name="How often"><select value={g.span} onChange={(e) => set({ ...g, span: e.target.value as GoalSpan })}>{Object.entries(GOAL_SPAN).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></F>
      <F name={g.from === 'focus' ? 'Minutes to reach' : g.from === 'tasks' ? 'Tasks to finish' : 'Number to reach'}><input type="number" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} /></F>
      {hand && <F name="Of what"><input value={g.unit ?? ''} maxLength={20} placeholder="pages" onChange={(e) => set({ ...g, unit: e.target.value })} /></F>}
      {hand && <F name={`So far${SPAN[g.span] && ` ${SPAN[g.span]}`}`}><input type="number" min="0" step="any" value={have} onChange={(e) => setTyped(e.target.value)} /></F>}
      {hand && <F name="One press adds"><input type="number" min="0" step="any" value={step} onChange={(e) => setStep(e.target.value)} /></F>}
      {g.span === 'ever' && <F name="By, if there is a day"><DayInput value={g.by} set={(by) => set({ ...g, by })} /></F>}
      {!hand && g.span === 'ever' && <p className="quiet all">Counts from {new Date(g.since).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })} on.</p>}
    </Edit>
  )
}
