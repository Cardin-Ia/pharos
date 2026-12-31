import { addTo } from '../core/goals'
import { dayKey, plusDays } from '../core/numbers'
import { type Clip, EMPTY, moveTo, type Cup, type Job, type Paper, type Stage, type ThingsData } from '../core/things'
import { timeLeft, watchTime } from '../core/timers'
import { saved, uid } from './persist'
import { toast } from './ui'

/** What the everyday widgets keep, all in one place. The shapes are in src/core/things.ts. */
export const useThings = saved<ThingsData>('things', () => EMPTY)
const get = useThings.getState
const set = useThings.setState

type ListName = { [K in keyof ThingsData]: ThingsData[K] extends { id: string }[] ? K : never }[keyof ThingsData]
type Row<K extends ListName> = ThingsData[K][number]
const of = <K extends ListName>(s: ThingsData, k: K) => s[k] as Row<K>[]

/** Puts one in, or in the place of the one with the same id. */
export const keep = <K extends ListName>(k: K, x: Row<K>, first = false) => set((s) => { const l = of(s, k); return { [k]: l.some((o) => o.id === x.id) ? l.map((o) => (o.id === x.id ? x : o)) : first ? [x, ...l] : [...l, x] } })
export const edit = <K extends ListName>(k: K, id: string, fn: (x: Row<K>) => Row<K>) => set((s) => ({ [k]: of(s, k).map((o) => (o.id === id ? fn(o) : o)) }))
export const drop = <K extends ListName>(k: K, ids: string[]) => set((s) => ({ [k]: of(s, k).filter((o) => !ids.includes(o.id)) }))
/** Saves a form that was open for a while. Only what was changed in it goes in, so what happened to the row meanwhile stays. */
export function change<K extends ListName>(k: K, first: Row<K>, next: Row<K>, old: boolean, name: string) {
  if (!old) { keep(k, next, true); return }
  let gone = false
  const parts = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  const merge = (was: Record<string, unknown>, will: Record<string, unknown>, now: Record<string, unknown>) => {
    const out = { ...now }
    for (const f of new Set([...Object.keys(was), ...Object.keys(will)])) {
      if (JSON.stringify(was[f]) === JSON.stringify(will[f])) continue
      const v = parts(was[f]) && parts(will[f]) && parts(now[f]) ? merge(was[f], will[f], now[f]) : will[f]
      if (v === undefined) delete out[f]; else out[f] = v
    }
    return out
  }
  set((s) => {
    gone = !of(s, k).some((o) => o.id === next.id)
    return gone ? {} : { [k]: of(s, k).map((o) => (o.id === next.id ? (merge(first as never, next as never, o as never) as unknown as Row<K>) : o)) }
  })
  if (gone) toast(`"${name}" was deleted in the meantime, so there was nothing to change.`, 'bad')
}
/** Moves one to the place of another. */
export const reorder = <K extends ListName>(k: K, id: string, onto: string) => set((s) => ({ [k]: moved(of(s, k), id, onto) }))
export function moved<T extends { id: string }>(list: T[], id: string, onto: string): T[] {
  const [i, j] = [list.findIndex((x) => x.id === id), list.findIndex((x) => x.id === onto)]
  if (i < 0 || j < 0 || i === j) return list
  const out = [...list]
  out.splice(j, 0, ...out.splice(i, 1))
  return out
}
/** Puts something back where it was in a list, unless it is there already. */
export const putBack = <T extends { id: string }>(list: T[], x: T, at: number): T[] => (list.some((o) => o.id === x.id) ? list : [...list.slice(0, at), x, ...list.slice(at)])

/** Deletes one and offers the way back. */
export function takeOut<K extends ListName>(k: K, id: string, name: string) {
  const l = of(get(), k)
  const at = l.findIndex((x) => x.id === id)
  const x = l[at]
  if (!x) return
  drop(k, [id])
  toast(`"${name}" deleted.`, 'info', { label: 'Undo', run: () => set((s) => ({ [k]: putBack(of(s, k), x, at) })) })
}

export const tickHabit = (id: string, day: string, on: boolean) => edit('habits', id, (h) => ({ ...h, done: on ? [...new Set([...h.done, day])].sort() : h.done.filter((d) => d !== day) }))
export const addGoal = (id: string, n: number) => { const now = Date.now(); edit('goals', id, (g) => addTo(g, n, now)) }
/** Takes a move back, unless it has been moved on since. */
export const unmoveJob = (was: Job, to: Stage) => edit('jobs', was.id, (j) => { if (j.stage !== to) return j; const { [to]: _, ...dates } = j.dates; return { ...j, stage: was.stage, dates: was.dates[to] ? { ...dates, [to]: was.dates[to] } : dates } })
export const moveJob = (id: string, stage: Stage) => { const now = Date.now(); edit('jobs', id, (j) => moveTo(j, stage, now)) }

type Kind = Paper['kind']
const blank = { sticky: { text: '', tint: 0 }, pad: { text: '', tint: 0 }, check: { items: [] }, links: { links: [] }, board: { columns: [], cards: [], at: {} } }
export const paper = <K extends Kind>(s: ThingsData, id: string, kind: K) => (s.papers.find((p) => p.id === id && p.kind === kind) ?? null) as Extract<Paper, { kind: K }> | null
/** Changes what a widget holds, and starts it off when there is nothing yet. */
export const write = <K extends Kind>(id: string, kind: K, fn: (p: Extract<Paper, { kind: K }>) => Partial<Extract<Paper, { kind: K }>>) => {
  const now = Date.now()
  set((s) => {
    const old = paper(s, id, kind) ?? ({ id, kind, updatedAt: now, ...blank[kind] } as unknown as Extract<Paper, { kind: K }>)
    const next = { ...old, ...fn(old), updatedAt: now }
    return { papers: s.papers.some((p) => p.id === id) ? s.papers.map((p) => (p.id === id ? next : p)) : [...s.papers, next] }
  })
}

/** Counts one glass or break more, or one less. */
export const pour = (what: keyof Cup, by: number, exact?: number) => {
  const now = Date.now()
  const day = dayKey(now)
  set((s) => {
    const n = Math.min(99, Math.max(0, exact ?? (s.cups[day]?.[what] ?? 0) + by))
    // Two months are enough for the little chart.
    const from = dayKey(plusDays(now, -60))
    const cups = Object.fromEntries(Object.entries({ ...s.cups, [day]: { ...s.cups[day], [what]: n } }).filter(([k]) => k >= from))
    return { cups, ...(n > (s.cups[day]?.[what] ?? 0) && { cupAt: { ...s.cupAt, [what]: now } }) }
  })
}

export const startTimer = (id: string) => { const now = Date.now(); edit('timers', id, (t) => ({ id: t.id, label: t.label, total: t.total, endsAt: now + (t.rang || (t.endsAt && t.endsAt <= now) ? t.total : timeLeft(t, now)) })) }
export const pauseTimer = (id: string) => { const now = Date.now(); edit('timers', id, (t) => (t.endsAt ? { id: t.id, label: t.label, total: t.total, left: timeLeft(t, now) } : t)) }
export const resetTimer = (id: string) => edit('timers', id, (t) => ({ id: t.id, label: t.label, total: t.total }))
export const longer = (id: string, ms: number) => { const now = Date.now(); edit('timers', id, (t) => (t.endsAt ? { ...t, endsAt: Math.max(t.endsAt, now) + ms, total: Math.max(t.total, timeLeft(t, now) + ms) } : t.rang ? { id: t.id, label: t.label, total: t.total, endsAt: now + ms } : { ...t, left: timeLeft(t, now) + ms, total: Math.max(t.total, timeLeft(t, now) + ms) })) }

export const watchGo = () => { const now = Date.now(); set((s) => (s.watch.since ? {} : { watch: { ...s.watch, since: now } })) }
export const watchStop = () => { const now = Date.now(); set((s) => ({ watch: { had: watchTime(s.watch, now), laps: s.watch.laps } })) }
export const watchLap = () => { const now = Date.now(); set((s) => ({ watch: { ...s.watch, laps: [...s.watch.laps, watchTime(s.watch, now)].slice(-200) } })) }
export const watchClear = () => { const old = get().watch; set({ watch: EMPTY.watch }); if (watchTime(old, Date.now())) toast('Stopwatch cleared.', 'info', { label: 'Undo', run: () => set((s) => (s.watch.had || s.watch.since ? {} : { watch: old })) }) }
/** Puts one on the clipboard shelf. The same text again only moves up. */
export const shelve = (c: Clip, most: number) => set((s) => {
  const same = s.clips.find((x) => x.kind !== 'picture' && c.kind !== 'picture' && x.text === c.text)
  let room = most
  return { clips: [same ? { ...same, at: c.at } : c, ...s.clips.filter((x) => x !== same)].filter((x) => x.pinned || room-- > 0) }
})
/** Back to the order it was in, with what had to make room. What came or went since then stays that way. */
export const unshelve = (was: Clip[]) => {
  const after = get().clips, has = (l: Clip[], id: string) => l.some((c) => c.id === id)
  return () => set((s) => ({ clips: [...s.clips.filter((c) => !has(was, c.id) && !has(after, c.id)), ...was.filter((c) => has(s.clips, c.id) || !has(after, c.id)).map((c) => ({ ...(s.clips.find((x) => x.id === c.id) ?? c), at: c.at }))] }))
}
export { uid }
