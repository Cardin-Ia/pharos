import '../../../styles/ownboard.css'
import { Check, ChevronLeft, ChevronRight, GripVertical, Plus, SlidersHorizontal } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { parseWhen } from '../../../core/capture'
import { columnOf, COLUMNS, onDay, type Column } from '../../../core/life'
import { dayKey, hoursText } from '../../../core/numbers'
import type { BoardCard, Paper } from '../../../core/things'
import type { Task } from '../../../core/types'
import { dueText } from '../../../core/when'
import { useData } from '../../../store/data'
import { setWidget } from '../../../store/contents'
import { useLife, write as writeLife } from '../../../store/life'
import { byDue, TaskSize } from './life-boards'
import { useSettings } from '../../../store/settings'
import { drop, moved, paper, putBack, uid, useThings, write } from '../../../store/things'
import { cheer, toast } from '../../../store/ui'
import { Button, cx, Empty, IconButton, Switch, useNow } from '../../../ui/kit'
import { hasFiles, hasText, linesOf, Sign, useLanding } from '../../landing'
import { useMine } from '../../options'
import { options } from '../ownboard'
import { AddLine, DayInput, Edit, F, LeftOver, Tints, useAllWidgets, useCarry, useWidgetId } from './bits'
import { focusSoon } from './life-bits'
import { HeldRow } from '../../../ui/HeldRow'
import { intoColumn, taskThing, type Thing } from '../../across'
import { changeLine, removeLine, taskMenu, type Moves } from '../../rowmenu'

type Board = Extract<Paper, { kind: 'board' }>
/** What lies in a column: a card of the board, or a task. */
type Lies = { id: string; title: string; col: string; done: boolean } & ({ card: BoardCard; task?: undefined } | { task: Task; card?: undefined })
const MOST = 1000, COLS = 12
const data = useData.getState

export default function OwnBoard() {
  const o = useMine(options)
  const id = useWidgetId('ownboard')
  const shared = o.from === 'shared'
  const local = useThings(s => shared ? null : paper(s, id, 'board'))
  const sharedColumns = useLife(s => shared ? s.columns : null)
  const sharedPlaces = useLife(s => shared ? s.cards : null)
  const sizes = useLife(s => shared ? s.sizes : null)
  const papers = useThings((s) => s.papers)
  const here = useAllWidgets()
  const tasks = useData((s) => s.tasks)
  const now = useNow(60e3)
  const h24 = useSettings((s) => s.clock24)
  const [adding, setAdding] = useState<string | null>(null)
  const [form, setForm] = useState<{ c: Column; old: boolean } | null>(null)
  const [open, setOpen] = useState<Lies | null>(null)
  const [told, setTold] = useState('')
  const saved = sharedColumns ?? local?.columns
  const columns = saved?.length ? saved : COLUMNS
  const at = sharedPlaces ?? local?.at ?? {}
  const cards = local?.cards ?? []
  const [own, theirs] = [!shared && o.from !== 'tasks', o.from !== 'own']
  const put = (fn: (p: Board) => Partial<Board>) => write(id, 'board', fn)
  const changeColumns = (fn: (columns: Column[]) => Column[]) => {
    if (shared) useLife.setState(s => ({ columns: fn(s.columns.length ? s.columns : COLUMNS) }))
    else put(p => ({ columns: fn(p.columns.length ? p.columns : COLUMNS) }))
  }
  // A card whose column went away falls back to the first one.
  const colOf = (c: BoardCard) => columns.find((x) => x.id === c.col) ?? columns[0]!
  const all: Lies[] = [
    ...(own ? cards.map((c): Lies => ({ id: c.id, title: c.title, col: colOf(c).id, done: !!colOf(c).done, card: c })) : []),
    ...(theirs ? (shared ? [...tasks].sort(byDue) : tasks).map((t): Lies => ({ id: t.id, title: t.title, col: columnOf(t, at, columns), done: t.done, task: t })) : []),
  ]
  const tick = (t: string) => { if (data().toggleTask(t)) cheer() }

  /** Puts one in another column. Gives back the way to undo it. */
  const place = (x: Lies, to: Column) => {
    if (x.card) {
      const was = cards.indexOf(x.card)
      put((p) => { const c = p.cards.find((y) => y.id === x.id); return c ? { cards: [...p.cards.filter((y) => y !== c), { ...c, col: to.id }] } : {} })
      return () => put((p) => { const c = p.cards.find((y) => y.id === x.id); return c ? { cards: putBack(p.cards.filter((y) => y !== c), { ...c, col: x.card.col }, was) } : {} })
    }
    if (shared) return intoColumn(x.id, to)
    const set = (col: string, done: boolean) => {
      put((p) => ({ at: { ...p.at, [x.id]: col } }))
      const t = data().tasks.find((y) => y.id === x.id)
      if (t && t.done !== done) { if (done) tick(t.id); else data().toggleTask(t.id) }
    }
    set(to.id, !!to.done)
    return () => set(x.col, x.done)
  }
  const go = (x: Lies, to: Column) => {
    if (x.col === to.id) return
    const back = place(x, to)
    setTold(`${x.title}: ${to.title}`)
    toast(`Moved to ${to.title}.`, 'info', { label: 'Undo', run: back })
  }
  /** Places are `c:` and a column, or `k:` and a card. A card only counts as a place inside its own column. */
  const land = (it: string, onto: string) => {
    const x = all.find((y) => y.id === it), on = all.find((y) => `k:${y.id}` === onto)
    const to = columns.find((c) => c.id === (on ? on.col : onto.slice(2)))
    if (!x || !to) return
    if (x.col !== to.id) go(x, to)
    else if (x.card && on?.card) put((p) => ({ cards: moved(p.cards, x.id, on.id) }))
  }
  const carry = useCarry('data-spot', land, (k) => { const x = all.find((y) => y.id === k); return x ? thingOf(x) : null })
  const thingOf = (x: Lies): Thing => (x.task ? taskThing(x.id)! : { kind: 'text', title: x.title, text: x.card.note ? `${x.title}\n${x.card.note}` : undefined })
  const held = carry.held && all.find((x) => x.id === carry.held!.id)
  const over = carry.held?.over
  const overCol = over && (over.startsWith('c:') ? over.slice(2) : all.find((x) => `k:${x.id}` === over)?.col)

  const add = (texts: string[], to: Column) => {
    if (own) {
      const now = texts.slice(0, Math.max(0, MOST - cards.length)).map((t): BoardCard => ({ id: uid(), title: t.slice(0, 300), col: to.id }))
      if (now.length < texts.length) toast(`${MOST} cards are the most that fit here.`, 'bad')
      put((p) => ({ cards: [...p.cards, ...now] }))
      return () => put((p) => ({ cards: p.cards.filter((c) => !now.some((n) => n.id === c.id)) }))
    }
    const ids = texts.map((t) => { const w = /^https?:/.test(t) ? null : parseWhen(t); const k = data().addTask(w?.rest || t, w?.rest ? w.at : undefined, !!w && !w.timed); if (to.done) data().toggleTask(k); return k })
    const places = Object.fromEntries(ids.map(k => [k, to.id]))
    if (shared) useLife.setState(s => ({ cards: { ...s.cards, ...places } }))
    else put(p => ({ at: { ...p.at, ...places } }))
    return () => ids.forEach(k => { data().removeTask(k); if (shared) writeLife('cards', k, undefined) })
  }
  const { ref, sign } = useLanding(
    (d) => (hasFiles(d) ? { says: 'Only text and links can become cards', no: true } : hasText(d) ? { says: `Drop to add a card to ${columns[0]!.title} for each line` } : null),
    (d) => {
      const lines = linesOf(d.getData('text/plain')).slice(0, 50)
      if (!lines.length) return
      const back = add(lines, columns[0]!)
      toast(lines.length === 1 ? 'Card added.' : `${lines.length} cards added.`, 'info', { label: 'Undo', run: back })
    },
  )
  const remove = (x: Lies) => {
    if (x.card) {
      const c = x.card, at = cards.indexOf(c)
      put((p) => ({ cards: p.cards.filter((y) => y.id !== c.id) }))
      toast(`"${c.title}" deleted.`, 'info', { label: 'Undo', run: () => put((p) => ({ cards: putBack(p.cards, c, at) })) })
      return
    }
    const t = x.task, { reminders } = data(), at = data().tasks.findIndex((y) => y.id === t.id)
    data().removeTask(t.id)
    toast(`"${t.title}" deleted, also from your tasks.`, 'info', { label: 'Undo', run: () => useData.setState((s) => (s.tasks.some((y) => y.id === t.id) ? {} : { tasks: putBack(s.tasks, t, at), reminders: [...s.reminders, ...reminders.filter((r) => r.before?.id === t.id && !s.reminders.some((y) => y.id === r.id))], doneLog: t.done ? s.doneLog : s.doneLog.filter((d) => d.id !== t.id) })) })
  }
  const keys = (x: Lies, list: Lies[]) => (e: KeyboardEvent<HTMLElement>) => {
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key], up = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!side && !up) return
    e.preventDefault()
    const to = side && columns[columns.findIndex((c) => c.id === x.col) + side]
    const next = up && list[list.indexOf(x) + up]
    if (to) go(x, to)
    else if (next && next.card && x.card) land(x.id, `k:${next.id}`)
    else return
    const box = e.currentTarget.closest('.ownb')
    focusSoon(box, `[data-grip="${x.id}"]`)
  }
  const newColumn = () => setForm({ c: { id: uid(), title: '', tint: columns.length % 6 }, old: false })

  const lost = shared || local ? [] : papers.flatMap((p) => (p.kind === 'board' && p.cards.length && !here.has(p.id) ? [{ id: p.id, name: p.cards.map((c) => c.title).join(', ').slice(0, 80) }] : []))
  const sheet = <>
    {form && <ColumnForm {...form} columns={columns} change={changeColumns} close={() => setForm(null)} />}
    {open && <CardForm x={open} size={sizes?.[open.id] ?? 0} shared={shared} columns={columns} close={() => setOpen(null)} remove={() => remove(open)} put={put} go={(to) => place(open, to)} />}
  </>
  const customColumns = shared ? columns.length !== COLUMNS.length || columns.some((c, i) => c.id !== COLUMNS[i]?.id || c.title !== COLUMNS[i]?.title) : !!saved?.length
  if (!all.length && !customColumns && !adding) return (
    <div className="life ownb none-yet" ref={ref}>
      <Empty title="What are you working through?" action={<span className="btn-line">
        <Button small onClick={() => setAdding(columns[0]!.id)}><Plus size={14} /> {own ? 'Add a card' : 'Add a task'}</Button>
        <Button small onClick={newColumn}>Add a column</Button>
        {!theirs && tasks.length > 0 && <Button small onClick={() => setWidget(id, { from: 'tasks' })}>Use my tasks</Button>}
      </span>}>{shared ? 'These are your tasks. Moving one changes its column on every shared task board.' : 'A board with columns you name, like ideas, this week and done. Add a card, then drag it along as you get on with it.'}<span className="by-mouse"> You can also drop text here, one card for each line.</span></Empty>
      <LeftOver list={lost} use={(from) => { const old = paper(useThings.getState(), from, 'board'); if (old) { put(() => ({ columns: old.columns, cards: old.cards, at: old.at })); drop('papers', [from]) } }} bin={(x) => drop('papers', [x])} />
      {sheet}{sign}
    </div>
  )
  return (
    <div className="life ownb" ref={ref}>
      <span className="sr" aria-live="polite">{told}</span>
      <div className="kan-board">
        {columns.map((c) => {
          const list = all.filter((x) => x.col === c.id)
          const shown = o.done ? list : list.filter((x) => !x.done)
          return (
            <section key={c.id} data-spot={`c:${c.id}`} data-tint={c.tint} className="kan-col" aria-label={`${c.title}, ${list.length}`}>
              <header><i aria-hidden /><h3>{c.title}</h3><b>{o.count && list.length}</b><IconButton label={`Change ${c.title}`} onClick={() => setForm({ c, old: true })}><SlidersHorizontal size={13} /></IconButton><IconButton label={`Add to ${c.title}`} onClick={() => setAdding(adding === c.id ? null : c.id)}><Plus size={14} /></IconButton></header>
              {adding === c.id && <AddLine focus hint={own ? 'New card' : 'New task, maybe friday'} label={`Add to ${c.title}`} add={(t) => { add([t], c) }} />}
              <ul>{shown.slice(0, 100).map((x) => (
                <HeldRow name={x.title} menu={() => {
                  const moves: Moves = columns.filter((y) => y.id !== c.id).map((y) => [y.title, () => go(x, y)])
                  return x.task ? taskMenu(x.id, { change: () => setOpen(x), moves, remove: () => remove(x) }) : [changeLine(() => setOpen(x)), ...(moves.length ? ['line' as const] : []), ...moves.map(([n, run]) => ({ label: `Move to ${n}`, run })), 'line', removeLine(() => remove(x))]
                }} give={() => thingOf(x)} key={x.id} data-spot={`k:${x.id}`} data-tint={x.card?.tint} className={cx('l-card', x.done && 'done', held?.id === x.id && 'held', over === `k:${x.id}` && held?.card && x.card && held.id !== x.id && held.col === c.id && 'before')} onPointerDown={carry.start(x.id, x.title, true)}>
                  {x.task && <button type="button" className="l-tick" role="checkbox" aria-checked={x.done} aria-label={`${x.title} is done`} onPointerDown={(e) => e.stopPropagation()} onClick={() => tick(x.id)}>{x.done && <Check size={11} strokeWidth={3.5} />}</button>}
                  <button type="button" className="l-open" onClick={() => setOpen(x)}><b>{x.title}</b>{x.task && (x.task.due || sizes?.[x.id]) && !x.done ? <small className={cx(!!x.task.due && x.task.due < now && (!x.task.dueDay || dayKey(x.task.due) < dayKey(now)) && 'late')}>{[x.task.due && dueText(x.task.due, now, { h24, allDay: x.task.dueDay }), sizes?.[x.id] && hoursText(sizes[x.id]!)].filter(Boolean).join(' · ')}</small> : x.card?.note && <small className="own-note">{x.card.note}</small>}</button>
                  <button type="button" className="icon-btn grip" data-grip={x.id} aria-label={`Move ${x.title}, now ${c.title}. Drag it, or use the arrow keys.`} title="Drag to move" onPointerDown={(e) => { e.stopPropagation(); carry.start(x.id, x.title)(e) }} onKeyDown={keys(x, shown)}><GripVertical size={13} aria-hidden /></button>
                </HeldRow>
              ))}
                {!shown.length && adding !== c.id && <li className="quiet none">{list.length ? 'Finished cards are hidden.' : 'Nothing here yet.'}</li>}
                {shown.length > 100 && <li className="quiet none">And {shown.length - 100} more.</li>}</ul>
              {held && overCol === c.id && held.col !== c.id && <Sign says={`Drop to move it to ${c.title}`} />}
            </section>
          )
        })}
        {(shared || columns.length < COLS) && <button type="button" className="kan-new" onClick={newColumn}><Plus size={15} aria-hidden /><span>Column</span></button>}
      </div>
      {sheet}{sign}
    </div>
  )
}

function ColumnForm({ c, old, columns, change, close }: { c: Column; old: boolean; columns: Column[]; change: (fn: (l: Column[]) => Column[]) => void; close: () => void }) {
  const [x, set] = useState(c)
  const i = columns.findIndex((y) => y.id === c.id)
  const save = () => { const next = { ...x, title: x.title.trim() }; change((l) => (old ? l.map((y) => (y.id === c.id ? next : y)) : [...l, next])) }
  // Its cards keep the name of the column, so they are back in it when this is undone.
  const gone = () => { change((l) => l.filter((y) => y.id !== c.id)); toast(`"${c.title}" deleted. Its cards are in the first column.`, 'info', { label: 'Undo', run: () => change((l) => putBack(l, c, i)) }) }
  return (
    <Edit title={old ? 'Column' : 'New column'} onClose={close} can={!!x.title.trim()} onSave={save} onDelete={old && columns.length > 1 ? gone : undefined}>
      <F name="Name" wide><input data-first value={x.title} maxLength={40} placeholder="This week" onChange={(e) => set({ ...x, title: e.target.value })} /></F>
      <div className="f all"><span>Color</span><Tints value={x.tint} set={(tint) => set({ ...x, tint })} /></div>
      <div className="f all l-row"><span>What lands here is done</span><Switch label="What lands here is done" on={!!x.done} set={(done) => set({ ...x, done })} /></div>
      {old && <div className="btn-line all"><Button small disabled={i < 1} onClick={() => change((l) => moved(l, c.id, columns[i - 1]!.id))}><ChevronLeft size={14} /> Move left</Button><Button small disabled={i >= columns.length - 1} onClick={() => change((l) => moved(l, c.id, columns[i + 1]!.id))}>Move right <ChevronRight size={14} /></Button></div>}
    </Edit>
  )
}

/** The column is in here too, as on a phone the next one is often off the screen. */
function CardForm({ x, columns, close, remove, put, go, shared, size }: { x: Lies; shared: boolean; size: number; columns: Column[]; close: () => void; remove: () => void; put: (fn: (p: Board) => Partial<Board>) => void; go: (to: Column) => void }) {
  const [title, setTitle] = useState(x.title)
  const [min, setMin] = useState(size)
  const [col, setCol] = useState(x.col)
  const [note, setNote] = useState(x.card?.note ?? '')
  const [tint, setTint] = useState(x.card?.tint ?? 0)
  const was = x.task?.due ? dayKey(x.task.due) : undefined
  const [day, setDay] = useState(was)
  const save = () => {
    if (x.card) put((p) => ({ cards: p.cards.map((c) => (c.id === x.id ? { id: c.id, col: c.col, title: title.trim(), ...(note.trim() && { note: note.trim() }), ...(tint && { tint }) } : c)) }))
    else data().editTask(x.id, { title: title.trim(), ...(day !== was && (day ? onDay(x.task, day) : { due: undefined, dueDay: undefined })) })
    if (shared && min !== size) writeLife('sizes', x.id, min || undefined)
    const to = columns.find((c) => c.id === col)
    if (to && col !== x.col) go(to)
  }
  return (
    <Edit title={x.card ? 'Card' : 'Task'} onClose={close} can={!!title.trim()} onSave={save} onDelete={remove}>
      <F name={x.card ? 'Card' : 'Task'} wide><input data-first value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} /></F>
      <F name="Column"><select value={col} onChange={(e) => setCol(e.target.value)}>{columns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></F>
      {shared && <TaskSize min={min} setMin={setMin} />}
      {x.task ? <F name="Day"><DayInput value={day} set={setDay} /></F> : <>
        <div className="f"><span>Color</span><Tints value={tint} set={setTint} /></div>
        <F name="Note" wide><textarea rows={3} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} /></F></>}
    </Edit>
  )
}
