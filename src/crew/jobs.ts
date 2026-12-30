import { dayKey, plusDays } from '../core/numbers'
import { clockText, dueText } from '../core/when'
import type { BuddyId } from '../store/settings'
import { settings } from '../store/settings'
import { useData } from '../store/data'
import { useNotifs } from '../store/notifs'
import { useThings } from '../store/things'
import { toast } from '../store/ui'
import { budgetState } from '../engine'
import { nowOn } from '../engine/player'
import { roomFor, type Day } from '../today/day'
import { addPlan, dropPlan, usePlans } from '../today/plan'
import { reveal } from '../ui/reveal'
import { crew, mark, note, useCrew, type JobKind, type Offer, type Undo } from './state'

/** What the crew really does. It only ever proposes. Nothing is changed before somebody says yes, and what was changed can be put back. */
export interface Idea { key: string; text: string; detail?: string; offer?: Offer }
const MIN = 60e3, H = 3600e3
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** The day as it is now. The host keeps it fresh, because putting a day together needs the page's own data. */
export const today: { day: ((t: number) => Day) | null } = { day: null }

export function openTasks(now: number) {
  const { tasks } = useData.getState()
  const open = tasks.filter((t) => !t.done)
  return { open, late: open.filter((t) => t.due && (t.dueDay ? plusDays(t.due, 1) : t.due) <= now), soon: open.filter((t) => t.due && t.due < plusDays(now, 2)) }
}

/** Blocks of focus for what matters most, only where the day still has room, and with a breath in between. */
export function planDay(day: Day, now: number, wants: { label: string; task?: string; minutes: number }[], last: number): Extract<Offer, { do: 'plan' }>['blocks'] {
  const blocks: Extract<Offer, { do: 'plan' }>['blocks'] = []
  let d = day
  for (const w of wants) {
    const at = roomFor(d, w.minutes, now), end = at + w.minutes * MIN
    if (at < now - 15 * MIN || end > last || d.timed.some((r) => r.end !== undefined && r.kind !== 'focus' && r.at < end && r.end > at)) continue
    blocks.push({ at, ...w })
    d = { ...d, timed: [...d.timed, { key: `new${blocks.length}`, kind: 'plan', id: `new${blocks.length}`, title: w.label, at, end: end + 10 * MIN }] }
  }
  return blocks
}
/** Cuts a task at its commas and its ands. Without any it gives the three steps nearly every piece of work has. */
export function splitTask(title: string): string[] {
  const parts = title.split(/\s*(?:,|;|\+|\band then\b|\band\b|\bthen\b)\s*/i).map((x) => x.trim()).filter((x) => x.length > 2)
  if (parts.length > 1) return parts.slice(0, 8).map((x) => x[0]!.toUpperCase() + x.slice(1))
  const t = title.replace(/^(finish|write|do|make|prepare|complete)\s+/i, '')
  return [`Collect what is needed for ${t}`, `First rough version of ${t}`, `Finish and check ${t}`]
}

const wantsOf = (now: number) => {
  const { deadlines } = useData.getState(), planned = new Set(usePlans.getState().plans.map((p) => p.task ?? p.label))
  const { open } = openTasks(now)
  return [
    ...deadlines.filter((d) => !d.doneAt && d.at > now && d.at < now + 4 * 24 * H && !planned.has(d.title)).map((d) => ({ at: d.at, label: d.title, minutes: 50 })),
    ...open.filter((t) => t.due && t.due < plusDays(now, 2) && !planned.has(t.id)).map((t) => ({ at: t.due!, label: t.title, task: t.id, minutes: 25 })),
    ...open.filter((t) => !t.due && !planned.has(t.id)).slice(0, 2).map((t) => ({ at: now + 9 * 24 * H, label: t.title, task: t.id, minutes: 25 })),
  ].sort((a, b) => a.at - b.at).slice(0, 4).map(({ label, minutes, ...x }) => ({ label, minutes, ...('task' in x && { task: x.task as string }) }))
}

/** What somebody with this job has to say right now. `asked` is somebody pressing the button, and then there is always an answer. */
export function think(job: JobKind, now = Date.now(), asked = false): Idea | null {
  const s = settings(), h24 = s.clock24, data = useData.getState(), key = dayKey(now)
  const nothing = (text: string): Idea | null => (asked ? { key: `none ${job}`, text } : null)
  switch (job) {
    case 'day': {
      const day = today.day?.(now)
      if (!day) return nothing('I am still putting your day together.')
      const clash = day.timed.find((a) => a.end && a.kind === 'event' && a.end > now && day.timed.some((b) => b !== a && b.kind === 'event' && b.end && b.at < a.end! && b.end > a.at && b.at >= a.at))
      if (clash && !asked) return { key: `clash ${key} ${clash.id}`, text: `Two things at once around ${clockText(clash.at, h24)}. ${clash.title} is one of them.`, offer: { do: 'open', widget: 'today' } }
      const end = new Date(now); end.setHours(21, 0, 0, 0)
      const blocks = planDay(day, now, wantsOf(now), Math.max(end.getTime(), Math.min(now + 2 * H, plusDays(now, 1))))
      if (!blocks.length) return nothing(day.timed.length ? 'Your day is full as it is. I would not add a thing.' : 'Nothing is waiting. A free day.')
      return { key: `plan ${key}`, text: `I found room for ${many(blocks.length, 'focus block')} today.`, detail: blocks.map((b) => `${clockText(b.at, h24)}, ${b.minutes} min: ${b.label}`).join('\n'), offer: { do: 'plan', blocks } }
    }
    case 'tasks': {
      const { open, late } = openTasks(now)
      if (late.length) return { key: `late ${key}`, text: `${many(late.length, 'task is', 'tasks are')} late. Shall I move ${late.length === 1 ? 'it' : 'them'} to today?`, detail: late.map((t) => t.title).join('\n'), offer: { do: 'dates', tasks: late.map((t) => ({ id: t.id, due: plusDays(now, 0) })) } }
      const big = open.find((t) => t.title.length > 42 || /,| and /i.test(t.title))
      if (big) return { key: `big ${big.id}`, text: `“${big.title.slice(0, 48)}” looks like more than one job. Shall I cut it up?`, detail: splitTask(big.title).join('\n'), offer: { do: 'split', task: big.id, parts: splitTask(big.title) } }
      return nothing(open.length ? `${many(open.length, 'task')} open, all in order.` : 'Your list is empty. Suspiciously empty.')
    }
    case 'deadlines': {
      const d = data.deadlines.filter((x) => !x.doneAt && x.at > now).sort((a, b) => a.at - b.at)[0]
      if (!d) return nothing('No deadlines in sight.')
      if (!asked && d.at - now > 48 * H) return null
      return { key: `due ${d.id} ${key}`, text: `${d.title} is due ${dueText(d.at, now)}. Work on it now?`, offer: { do: 'focus', minutes: 25, label: d.title } }
    }
    case 'breaks': {
      if (data.timer?.kind === 'work') return nothing('You are in the middle of it. I will tell you when.')
      const last = [...data.focusLog].reverse(), done = last.filter((f) => f.at > now - 3 * H).reduce((a, f) => a + f.minutes, 0)
      const rested = data.timer?.kind === 'break' || (useThings.getState().cupAt?.breaks ?? 0) > now - 45 * MIN
      if (rested) return nothing('You just had one. Well done.')
      if (done >= 75 || asked) return { key: `break ${key} ${Math.floor(now / (2 * H))}`, text: done ? `${done} minutes of work behind you. Ten minutes off?` : 'Ten minutes with nothing in them?', offer: { do: 'break', minutes: 10 } }
      return null
    }
    case 'signals': {
      const list = useNotifs.getState().list.filter((n) => !n.read && !n.dismissedAt)
      if (!list.length) return nothing('Nothing new.')
      if (!asked && list.length < 6) return null
      const by = new Map<string, number>()
      for (const n of list) by.set(n.source, (by.get(n.source) ?? 0) + 1)
      const top = list.find((n) => n.priority === 'urgent') ?? list.find((n) => n.priority === 'high')
      return { key: `signals ${key} ${Math.floor(list.length / 6)}`, text: `${many(list.length, 'signal')}: ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${n} from ${k}`).join(', ')}.${top ? ` The one that matters: ${top.title}` : ''}`, offer: { do: 'open', widget: 'inbox' } }
    }
    case 'builds': {
      const bad = useNotifs.getState().list.find((n) => !n.dismissedAt && n.kind === 'code' && n.ts > now - 12 * H && /fail|broke|error/i.test(n.title))
      if (bad) return { key: `fail ${bad.id}`, text: `${bad.title}. Shall I put fixing it on your list?`, detail: bad.body, offer: { do: 'task', title: `Fix: ${bad.title}` } }
      return nothing('No broken builds that I know of.')
    }
    case 'money': {
      const b = budgetState()
      if (!b) return nothing('I have no token use to count yet.')
      const { budget } = s, share = budget.on && budget.amount ? b.spent / budget.amount : 0
      if (!asked && share < 0.8) return null
      return { key: `money ${key} ${Math.floor(share * 10)}`, text: `$${b.spent.toFixed(2)} this ${budget.period}${budget.on ? `, ${Math.round(share * 100)}% of your budget` : ''}.`, offer: { do: 'open', widget: 'tokens' } }
    }
    case 'habits': {
      const { habits } = useThings.getState()
      if (!habits.length) return nothing('No habits yet. Tell me one and I will look after it.')
      const left = habits.filter((h) => !h.done.includes(key))
      if (!left.length) return nothing('All of today’s habits are done. I am so proud I fell over.')
      if (!asked && new Date(now).getHours() < 17) return null
      return { key: `habit ${key}`, text: `Still time for ${left[0]!.title}, if you feel like it. If not, tomorrow is fine.`, offer: { do: 'open', widget: 'habits' } }
    }
    case 'notes': return nothing('Tell me something and I write it down.')
    case 'music': { const t = nowOn(); return nothing(t?.playing ? `${t.title}, by ${t.artist}. I know this one!` : 'Nothing is playing. I can hum.') }
  }
}

/** Does what was agreed to. Gives back how to undo it. */
export function carryOut(o: Offer): { did: string; undo?: Undo } {
  const d = useData.getState()
  switch (o.do) {
    case 'plan': {
      const now = Date.now(), day = today.day?.(now), end = (b: { at: number; minutes: number }) => b.at + b.minutes * MIN
      if (o.blocks.some((b) => b.at < now - 15 * MIN || day?.timed.some((r) => r.end !== undefined && r.kind !== 'focus' && r.at < end(b) && r.end > b.at))) throw new Error('Your day has changed since. Ask me again.')
      const plans = o.blocks.map((b) => addPlan(b.at, { minutes: b.minutes, label: b.label, task: b.task }))
      return { did: `Planned ${many(plans.length, 'focus block')}`, undo: { do: 'plan', ids: plans.map((p) => p.id), at: plans.map((p) => p.at) } }
    }
    case 'split': {
      const t = d.tasks.find((x) => x.id === o.task)
      if (!t || t.done) throw new Error('That task is gone or done.')
      // The task itself stays, so nothing that hangs on it is lost.
      return { did: `Cut “${t.title.slice(0, 40)}” into ${o.parts.length}`, undo: { do: 'tasks', names: [...o.parts].reverse(), ids: [...o.parts].reverse().map((p) => d.addTask(p, t.due, t.dueDay)) } }
    }
    case 'dates': {
      const due = plusDays(Date.now(), 0)
      const was = o.tasks.flatMap(({ id }) => { const t = d.tasks.find((x) => x.id === id); return t && !t.done ? [{ id, due: t.due, dueDay: t.dueDay }] : [] })
      if (!was.length) throw new Error('Those tasks are gone or done.')
      for (const t of was) d.editTask(t.id, { due, dueDay: true })
      return { did: `Moved ${many(was.length, 'task')} to today`, undo: { do: 'dates', was, to: due } }
    }
    case 'focus': if (d.timer) throw new Error('A timer is already on.'); d.startTimer(o.minutes, 'work', o.label); return { did: `Started ${o.minutes} minutes of focus${o.label ? ` on ${o.label}` : ''}` }
    case 'break': if (d.timer) throw new Error('A timer is already on.'); d.startTimer(o.minutes, 'break'); return { did: `Started a ${o.minutes} minute break` }
    case 'task': return { did: `Added “${o.title.slice(0, 48)}”`, undo: { do: 'tasks', names: [o.title], ids: [d.addTask(o.title)] } }
    case 'open': reveal(o.widget); return { did: 'Showed you where it is' }
  }
}
export function accept(id: string) {
  const e = crew().log.find((x) => x.id === id)
  if (!e?.plan || (e.state !== 'offer' && e.state !== 'failed')) return
  try { const { did, undo } = carryOut(e.plan); mark(id, { state: 'done', text: did, undo, why: undefined, at: Date.now() }) } catch (x) { const why = x instanceof Error ? x.message : 'That did not work.'; mark(id, { state: 'failed', why }); toast(why, 'bad') }
}
export const decline = (id: string) => mark(id, { state: 'no' })
export function undoEntry(id: string) {
  const e = crew().log.find((x) => x.id === id), u = e?.undo, d = useData.getState()
  if (!u || e.state !== 'done') return
  // Whatever the person changed, moved or ticked off since then is theirs by now, and stays.
  if (u.do === 'plan') u.ids.forEach((p, i) => { if (usePlans.getState().plans.find((x) => x.id === p)?.at === u.at[i]) dropPlan(p) })
  else if (u.do === 'tasks') u.ids.forEach((t, i) => { const now = d.tasks.find((x) => x.id === t); if (now && !now.done && now.title === u.names[i] && !d.reminders.some((r) => r.before?.id === t)) d.removeTask(t) })
  else u.was.forEach(({ id: t, due, dueDay }) => { if (d.tasks.find((x) => x.id === t)?.due === u.to) d.editTask(t, { due, dueDay }) })
  mark(id, { state: 'undone', undo: undefined })
}
/** Puts an idea on the list of the crew, unless it is there already. */
export function propose(who: BuddyId, job: JobKind, i: Idea): string | null {
  const old = crew().log.find((e) => e.state === 'offer' && e.who === who && e.job === job)
  if (old && old.text === i.text && old.detail === i.detail) return old.id
  // A new idea never slips in behind the Yes of the old one.
  if (old) useCrew.setState((s) => ({ log: s.log.filter((e) => e.id !== old.id) }))
  return note({ who, job, text: i.text, detail: i.detail, state: i.offer ? 'offer' : 'done', plan: i.offer })
}
export const waiting = () => useCrew((s) => s.log.filter((e) => e.state === 'offer').length)
