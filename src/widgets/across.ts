import { columnOf, COLUMNS, onDay, quadOf, type Column } from '../core/life'
import { dayKey, plusDays } from '../core/numbers'
import { valuesOf } from '../core/options'
import { asClip, type Paper } from '../core/things'
import { toUrl } from '../core/embed'
import type { Deadline, Task } from '../core/types'
import { useData } from '../store/data'
import { activePage, useLayout, type WidgetRef, type WidgetType } from '../store/layout'
import { useLife, write as writeLife } from '../store/life'
import { settings } from '../store/settings'
import { paper, shelve, uid, unshelve, useThings, write } from '../store/things'
import { cheer, toast } from '../store/ui'
import { WIDGETS } from './index'
import { linesOf } from './landing'
import { optionsFor } from './options'

/** Something from a row that can go to another widget. It stays where it was, the other one gets it as well. */
export interface Thing {
  kind: 'task' | 'deadline' | 'note' | 'text' | 'link' | 'picture'
  title: string
  id?: string
  /** All of it, when that is more than the title. */
  text?: string
  url?: string
  at?: number
  allDay?: boolean
  /** The kind of widget it is in. What two of a kind share is there already. */
  from?: string
}
type Back = () => void
/** What would happen in one place: words when it can, `no` when it cannot. `run` does it and gives the way back. */
export interface Would { says: string; no?: boolean; done?: string; run?: () => Back }
export interface Spot { key: string; name: string }

export const taskThing = (id: string): Thing | null => { const t = useData.getState().tasks.find((x) => x.id === id); return t ? { kind: 'task', id, title: t.title, at: t.due, allDay: t.dueDay } : null }
export const deadlineThing = (d: Deadline): Thing => ({ kind: 'deadline', id: d.id, title: d.title, at: d.at })
/** A message, an article or an assignment. Without an address only its words can go somewhere. */
export const webThing = (title: string, url?: string, at?: number): Thing => ({ kind: url ? 'link' : 'text', title, url, at })

const WORDS: Record<Thing['kind'], string> = { task: 'tasks', deadline: 'deadlines', note: 'notes', text: 'text', link: 'links', picture: 'pictures' }
const no = (says: string): Would => ({ says, no: true })
const data = useData.getState
const things = useThings.getState
export const optionsOf = (w: WidgetRef) => valuesOf(optionsFor(w.type), w.set)
export const nameOf = (w: WidgetRef) => (typeof w.set?.title === 'string' && w.set.title.trim()) || WIDGETS[w.type as WidgetType]?.name || 'This widget'
const boardOf = (id: string) => paper(things(), id, 'board')
export const columnsOf = (w: WidgetRef): Column[] => { const own = w.type === 'ownboard' ? boardOf(w.id)?.columns : useLife.getState().columns; return own?.length ? own : COLUMNS }
export const QUADS = [{ id: 1, name: 'Do now', hint: 'Urgent and important' }, { id: 2, name: 'Plan it', hint: 'Important, not urgent' }, { id: 3, name: 'Keep it short', hint: 'Urgent, less important' }, { id: 4, name: 'Later', hint: 'Neither' }]
export const dayWords = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

const words = (x: Thing) => (x.text ?? x.title).trim()
const theTask = (x: Thing) => (x.kind === 'task' && x.id ? data().tasks.find((t) => t.id === x.id) : undefined)
/** The task itself, or a new one from the words. */
function asTask(x: Thing): { id: string; back: Back } {
  const t = theTask(x)
  if (t) return { id: t.id, back: () => {} }
  const id = data().addTask((linesOf(x.kind === 'link' ? x.title : words(x))[0] ?? x.title).slice(0, 300), x.at, x.allDay)
  return { id, back: () => data().removeTask(id) }
}
const setDone = (id: string, done: boolean) => { const t = data().tasks.find((y) => y.id === id); if (t && t.done !== done && data().toggleTask(id)) cheer() }
const setDue = (id: string, t: Pick<Task, 'due' | 'dueDay'>) => data().editTask(id, { due: t.due, dueDay: t.dueDay })
function toDay(x: Thing, day: string): Back {
  const { id, back } = asTask(x), old = data().tasks.find((t) => t.id === id)!
  setDue(id, day ? onDay(old, day) : {})
  return () => { setDue(id, old); back() }
}
function onADay(x: Thing, day: string): Would {
  const t = theTask(x)
  if (t?.done) return no('This task is done already')
  if (t && (t.due ? dayKey(t.due) : '') === day) return no(day ? 'It is on that day already' : 'It has no day already')
  if (!day) return { says: t ? 'Drop to take its day away' : 'Drop to make a task without a day', done: t ? 'It has no day now.' : 'Task added.', run: () => toDay(t ? x : { ...x, at: undefined, allDay: undefined }, '') }
  const name = dayWords(day)
  return { says: t ? `Drop to do it on ${name}` : `Drop to make a task for ${name}`, done: `It is on ${name} now.`, run: () => toDay(x, day) }
}
/** Puts a task in a column of the Kanban board. */
export function intoColumn(id: string, to: Column): Back {
  const was = useLife.getState().cards[id], done = !!data().tasks.find((t) => t.id === id)?.done
  writeLife('cards', id, to.id); setDone(id, !!to.done)
  return () => { writeLife('cards', id, was); setDone(id, done) }
}

type Takes = (x: Thing, w: WidgetRef, spot: string | null) => Would
/** Text that a widget keeps line by line. */
const lines = (x: Thing) => linesOf(x.kind === 'link' ? `${x.title === x.url ? '' : x.title} ${x.url ?? ''}` : words(x))

/** Which widgets take something from another one, and what they make of it. The drag and the menu of a row both go by this. */
export const TAKES: Record<string, Takes> = {
  tasks: (x) => {
    if (x.kind === 'task') return no('It is in your tasks already')
    if (x.kind === 'picture') return no('Pictures cannot become tasks')
    const all = x.kind === 'link' || x.at ? [x.title] : lines(x).slice(0, 50)
    return { says: all.length > 1 ? 'Drop to add a task for each line' : 'Drop to make it a task', done: all.length > 1 ? `${all.length} tasks added.` : 'Task added.', run: () => { const ids = [...all].reverse().map((s) => data().addTask(s.slice(0, 300), x.at, x.allDay)); return () => ids.forEach((i) => data().removeTask(i)) } }
  },
  notes: (x) => {
    if (x.kind === 'note') return no('It is in your notes already')
    if (x.kind === 'picture') return no('Pictures cannot become notes')
    return { says: 'Drop to make a note of it', done: 'Note added.', run: () => { const id = data().addNote(x.kind === 'link' && x.url && x.title !== x.url ? `${x.title}\n${x.url}` : words(x)); return () => data().removeNote(id) } }
  },
  checklist: (x, w) => {
    if (x.kind === 'picture') return no('Pictures cannot go on a list')
    const items = paper(things(), w.id, 'check')?.items ?? [], all = lines(x).slice(0, 200)
    if (items.length + all.length > 1000) return no('1000 lines are the most that fit here')
    return { says: all.length > 1 ? 'Drop to add each line to the list' : 'Drop to add it to the list', done: 'Added to the list.', run: () => {
      const now = all.map((t) => ({ id: uid(), text: t.slice(0, 500), done: false }))
      write(w.id, 'check', (p) => ({ items: [...p.items, ...now] }))
      return () => write(w.id, 'check', (p) => ({ items: p.items.filter((i) => !now.some((n) => n.id === i.id)) }))
    } }
  },
  shelf: (x, w) => {
    if (x.from === 'shelf') return no('It is on the shelf already')
    const c = asClip(x.url ?? words(x))
    if (x.kind === 'picture' || !c) return no('This cannot go on the shelf')
    return { says: 'Drop to keep it here', done: 'Added to the shelf.', run: () => { const was = things().clips; shelve({ id: uid(), at: Date.now(), ...c }, optionsOf(w).most as number); return unshelve(was) } }
  },
  quicklinks: (x, w) => {
    const url = x.url ?? (/^\S+$/.test(words(x)) ? toUrl(words(x)) : undefined), links = paper(things(), w.id, 'links')?.links ?? []
    if (!url || x.kind === 'picture') return no('Only links can go here')
    if (links.some((l) => l.url === url)) return no('That link is here already')
    if (links.length >= 200) return no('200 links are the most that fit here')
    const host = new URL(url).hostname.replace(/^www\./, ''), title = (x.title && x.title !== url && !/^https?:/.test(x.title) ? x.title : host).slice(0, 80)
    return { says: 'Drop to add a link', done: 'Link added.', run: () => { const id = uid(); write(w.id, 'links', (p) => ({ links: [...p.links, { id, title, url }] })); return () => write(w.id, 'links', (p) => ({ links: p.links.filter((l) => l.id !== id) })) } }
  },
  photos: (x, w) => (x.kind !== 'picture' || !x.id ? no('Only pictures can go in the frame') : { says: 'Drop to add it to the frame', done: 'Picture added.', run: () => {
    const id = uid()
    // Both go by the same picture, which stays for as long as one of them does.
    useThings.setState((s) => ({ photos: [...s.photos, { id, frame: w.id, name: x.title.replace(/\.[^.]+$/, '').slice(0, 80) || 'Picture', of: x.id }] }))
    return () => useThings.setState((s) => ({ photos: s.photos.filter((p) => p.id !== id) }))
  } }),
  weekplan: (x, _w, day) => (x.kind === 'picture' ? no('Pictures cannot go on a day') : day === null ? no('Drop it on one of the days') : onADay(x, day)),
  calendar: (x, w, day) => {
    if (x.kind === 'picture') return no('Pictures cannot go on a day')
    if (day === null) return no('Connect a calendar first, then this can go on a day')
    const is = onADay(x, day)
    if (!is.run) return is
    const shown = !!optionsOf(w).tasks, show = (on: boolean) => useLayout.getState().setWidget(w.id, { tasks: on || undefined })
    // Otherwise the task would seem to be gone.
    return { ...is, done: shown ? is.done : `${is.done} The calendar shows your tasks as well.`, run: () => { const back = is.run!(); if (!shown) show(true); return () => { back(); if (!shown) show(false) } } }
  },
  today: (x) => { const is = x.kind === 'picture' ? no('Pictures cannot go on a day') : onADay(x, dayKey(Date.now())); return is.run ? { ...is, says: 'Drop to do it today', done: 'It is for today now.' } : is },
  kanban: (x, w, spot) => {
    const cols = columnsOf(w), to = cols.find((c) => c.id === spot), t = theTask(x)
    if (x.kind === 'picture') return no('Pictures cannot become tasks')
    if (!to) return no('Drop it on one of the columns')
    if (t && columnOf(t, useLife.getState().cards, cols) === to.id) return no(`It is in ${to.title} already`)
    return { says: `Drop to put it in ${to.title}`, done: `It is in ${to.title} now.`, run: () => { const k = asTask(x), back = intoColumn(k.id, to); return () => { back(); k.back() } } }
  },
  eisenhower: (x, _w, spot) => {
    const q = QUADS.find((y) => String(y.id) === spot), t = theTask(x)
    if (x.kind === 'picture') return no('Pictures cannot become tasks')
    if (!q) return no('Drop it on one of the four boxes')
    if (t?.done) return no('This task is done already')
    if (t && quadOf(t, useLife.getState().quads, Date.now()) === q.id) return no(`It is in ${q.name} already`)
    return { says: `Drop to put it in ${q.name}`, done: `It is in ${q.name} now.`, run: () => { const k = asTask(x), was = useLife.getState().quads[k.id]; writeLife('quads', k.id, q.id); return () => { writeLife('quads', k.id, was); k.back() } } }
  },
  ownboard: (x, w, spot) => {
    const cols = columnsOf(w), to = cols.find((c) => c.id === spot), t = theTask(x), b = boardOf(w.id), from = optionsOf(w).from
    if (x.kind === 'picture') return no('Pictures cannot become cards')
    if (!to) return no('Drop it on one of the columns')
    const says = { says: `Drop to put it in ${to.title}`, done: `It is in ${to.title} now.` }
    const put = (fn: (p: Extract<Paper, { kind: 'board' }>) => Partial<Extract<Paper, { kind: 'board' }>>) => write(w.id, 'board', fn)
    if (from === 'tasks' || (t && from === 'both')) {
      if (t && columnOf(t, b?.at ?? {}, cols) === to.id) return no(`It is in ${to.title} already`)
      return { ...says, run: () => {
        const k = asTask(x), was = boardOf(w.id)?.at?.[k.id], done = !!data().tasks.find((y) => y.id === k.id)?.done
        const at = (c: string | undefined) => put((p) => { const { [k.id]: _, ...rest } = p.at; return { at: c ? { ...rest, [k.id]: c } : rest } })
        at(to.id); setDone(k.id, !!to.done)
        return () => { at(was); setDone(k.id, done); k.back() }
      } }
    }
    if ((b?.cards.length ?? 0) >= 1000) return no('1000 cards are the most that fit here')
    return { ...says, run: () => {
      const id = uid(), [first, ...more] = words(x).split('\n'), note = x.kind === 'link' ? x.url : more.join('\n').trim().slice(0, 5000)
      put((p) => ({ cards: [...p.cards, { id, title: (x.kind === 'link' ? x.title : first || x.title).slice(0, 300), col: to.id, ...(note && { note }) }] }))
      return () => put((p) => ({ cards: p.cards.filter((c) => c.id !== id) }))
    } }
  },
  focus: (x) => {
    if (x.kind === 'picture') return no('Pictures cannot be worked on here')
    if (theTask(x)?.done) return no('This task is done already')
    if (data().timer) return no('A timer is already on. Stop that one first')
    const min = settings().focus.work
    return { says: `Drop to focus on it for ${min} minutes`, done: `${min} minutes of focus on ${x.title}.`, run: () => { data().startTimer(min, 'work', x.title.slice(0, 120)); const id = data().timer?.id; return () => { if (data().timer?.id === id) data().stopTimer() } } }
  },
  reminders: (x) => {
    if (x.from === 'reminders') return no('It is a reminder already')
    if (!x.at) return no('Give it a day or a time first')
    if (x.at <= Date.now()) return no('Its time has passed already')
    const by = x.id && (x.kind === 'task' || x.kind === 'deadline') ? { kind: x.kind, id: x.id, ms: 0 } : undefined
    if (data().reminders.some((r) => !r.firedAt && (by ? r.before?.id === by.id && r.before.ms === 0 : r.title === x.title && r.at === x.at))) return no('That reminder is set already')
    return { says: 'Drop to be reminded when it is due', done: 'It will ring when it is due.', run: () => {
      const had = new Set(data().reminders.map((r) => r.id))
      data().addReminder({ title: x.title, at: x.at!, priority: 'high', ...(by && { before: by }) })
      const made = data().reminders.find((r) => !had.has(r.id))
      return () => { if (made) data().removeReminder(made.id) }
    } }
  },
  deadlines: (x) => {
    if (x.kind === 'deadline') return no('It is a deadline already')
    if (!x.at) return no('Give it a day first')
    const at = x.allDay ? new Date(x.at).setHours(23, 59, 0, 0) : x.at
    if (at <= Date.now()) return no('Its time has passed already')
    return { says: 'Drop to count down to it', done: 'Deadline added.', run: () => { const id = data().addDeadline({ title: x.title, at }); return () => data().removeDeadline(id) } }
  },
}

/** Places inside a widget, for the menu. Null when the widget is one place. */
export function spotsOf(w: WidgetRef): Spot[] | null {
  if (w.type === 'weekplan' || w.type === 'calendar') return Array.from({ length: 7 }, (_, i) => dayKey(plusDays(Date.now(), i))).map((d, i) => ({ key: d, name: i ? dayWords(d) : 'Today' }))
  if (w.type === 'kanban' || w.type === 'ownboard') return columnsOf(w).map((c) => ({ key: c.id, name: c.title }))
  return w.type === 'eisenhower' ? QUADS.map((q) => ({ key: String(q.id), name: q.name })) : null
}
/** The place in a widget that this part of it stands for. */
export function spotAt(w: WidgetRef, el: Element | null): { key: string | null; box: HTMLElement | null } {
  const [at, cut] = w.type === 'weekplan' || w.type === 'calendar' ? ['data-day', 0] : w.type === 'kanban' ? ['data-col', 0] : w.type === 'eisenhower' ? ['data-quad', 0] : w.type === 'ownboard' ? ['data-spot^="c:"', 2] : ['', 0]
  const box = at ? el?.closest<HTMLElement>(`[${at}]`) ?? null : null
  // A board that is still empty has no places to show, so the whole of it stands for the first.
  if (at && !box && w.type !== 'calendar' && !el?.closest('.card')?.querySelector(`[${at}]`)) return { box, key: spotsOf(w)![0]!.key }
  return { box, key: box ? box.getAttribute(String(at).split('^')[0]!)!.slice(Number(cut)) : null }
}
export function would(x: Thing, w: WidgetRef, spot: string | null): Would {
  return Object.hasOwn(TAKES, w.type) ? TAKES[w.type]!(x, w, spot) : { says: `${nameOf(w)} does not take ${WORDS[x.kind]}`, no: true }
}
/** Does it and offers the way back, or says why not. */
export function put(x: Thing, w: WidgetRef, spot: string | null) {
  const is = would(x, w, spot)
  if (!is.run) { toast(`${is.says}.`, 'bad'); return false }
  const run = is.run()
  toast(is.done!, 'good', { label: 'Undo', run })
  return true
}

/** Two widgets that keep their things in the same place are one place to put something. */
const SHARED = new Set(['tasks', 'notes', 'shelf', 'today', 'kanban', 'eisenhower', 'focus', 'reminders', 'deadlines', 'weekplan'])
/** Where on this page something can go, also in a widget that lies under another one. */
export function placesFor(x: Thing, own?: string): { w: WidgetRef; name: string; spots: Spot[] | null }[] {
  const seen = new Set<string>()
  return activePage(useLayout.getState()).items.flatMap((i) => i.widgets.map((w) => ({ w, item: i.id }))).flatMap(({ w, item }) => {
    if (w.id === own || !Object.hasOwn(TAKES, w.type) || (SHARED.has(w.type) && seen.has(w.type))) return []
    if (w.type === 'calendar' && !document.querySelector(`[data-item="${CSS.escape(item)}"] .cal`)) return []
    const all = spotsOf(w), spots = all && all.filter((s) => would(x, w, s.key).run)
    if (all ? !spots!.length : !would(x, w, null).run) return []
    seen.add(w.type)
    return [{ w, name: nameOf(w), spots }]
  })
}
