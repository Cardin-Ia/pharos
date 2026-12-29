import { dayKey } from '../core/numbers'
import type { Deadline, Note, Reminder, Task } from '../core/types'
import { atOf } from './dates'

/**
 * Things to do and dates as one address, small enough for a QR code. For a phone that Pharos in this browser cannot
 * reach, since two browsers have no way to find each other without a server in between. It is a copy: nothing stays in step.
 * Everything is behind the #, which a browser never sends anywhere.
 */
export interface Copy { tasks: Task[]; deadlines: Deadline[]; reminders: Reminder[]; notes: Note[] }
/** What a phone's camera still reads well from a screen. */
const ROOM = 1500
/** What the other side reads at most. Nothing beyond it is sent, so nothing gets lost there without a word. */
const MOST = { title: 300, note: 4000, rows: 500, bytes: 200_000 }
const ID = /^[\w~:.-]{1,80}$/
export const PLACE = 'https://cardin-ia.github.io/pharos/'

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const through = async (data: BlobPart, how: ReadableWritablePair<Uint8Array, BufferSource>, most = Infinity) => {
  const read = new Blob([data]).stream().pipeThrough(how as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>).getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) { const { done, value } = await read.read(); if (done) break; size += value.length; if (size > most) { void read.cancel(); throw new Error('Too big') } parts.push(value) }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

/** The address, and by name what did not fit and what was cut short. The nearest dates go first, and notes last. Reminders that repeat stay behind. */
export async function makeCopy(c: Copy, now = Date.now(), place = PLACE): Promise<{ url: string; sent: number; left: number; out: string[]; cut: string[]; repeats: number }> {
  const things = [...c.deadlines.filter((d) => !d.doneAt && d.at > now).map((d) => d.id), ...c.tasks.filter((t) => !t.done).map((t) => t.id)].filter((id) => ID.test(id))
  const all = [
    ...c.deadlines.filter((d) => !d.doneAt && d.at > now).sort((a, b) => a.at - b.at).map((d) => ['d', d.id, d.title, d.at]),
    ...c.tasks.filter((t) => !t.done).map((t) => ['t', t.id, t.title, ...(t.due ? [t.due, ...(t.dueDay ? [1, dayKey(t.due)] : [])] : [])]),
    // One that goes by a task or a date goes along with it, and stays behind when that does. They come after both, so whatever is cut off, what they go by is in.
    ...c.reminders.filter((r) => !r.firedAt && !r.repeat && r.at > now && (!r.before || things.includes(r.before.id))).map((r) => ['r', r.id, r.title, r.at, ...(r.before ? [r.before.kind, r.before.id, r.before.ms] : [])]),
    ...c.notes.filter((n) => n.text.trim()).map((n) => ['n', n.id, n.text]),
  ] as [string, string, string, ...unknown[]][]
  const rows = all.filter(([, id]) => ID.test(id)).slice(0, MOST.rows)
  const room = ([kind]: (typeof all)[number]) => (kind === 'n' ? MOST.note : MOST.title)
  const short = rows.map((r) => [r[0], r[1], r[2].slice(0, room(r)), ...r.slice(3)])
  const pack = async (n: number) => { const raw = new TextEncoder().encode(JSON.stringify(short.slice(0, n))); return raw.length > MOST.bytes ? null : `${place}#copy=${b64(await through(raw, new CompressionStream('deflate-raw')))}` }
  let fits = 0
  let url = (await pack(0))!
  // Halving finds the most that fits in a few tries.
  for (let lo = 1, hi = rows.length; lo <= hi;) { const n = (lo + hi) >> 1; const u = await pack(n); if (u && u.length <= ROOM) { fits = n; url = u; lo = n + 1 } else hi = n - 1 }
  const sent = rows.slice(0, fits)
  const name = (r: (typeof all)[number]) => r[2].trim().split('\n')[0]!.slice(0, 60)
  const out = all.filter((r) => !sent.includes(r)).map(name)
  return { url, sent: fits, left: out.length, out, cut: sent.filter((r) => r[2].length > room(r)).map(name), repeats: c.reminders.filter((r) => r.repeat).length }
}

/** Reads such an address. It can come from anybody, so everything in it is checked, and it can only hold these four things. */
export async function readCopy(hash: string, now = Date.now()): Promise<Copy | null> {
  const text = /^#copy=([\w-]{1,4000})$/.exec(hash)?.[1]
  if (!text) return null
  try {
    const raw = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0))
    const rows: unknown = JSON.parse(new TextDecoder().decode(await through(raw, new DecompressionStream('deflate-raw'), MOST.bytes)))
    if (!Array.isArray(rows)) return null
    const c: Copy = { tasks: [], deadlines: [], reminders: [], notes: [] }
    for (const r of rows.slice(0, MOST.rows)) {
      if (!Array.isArray(r)) continue
      const [kind, id, title, at, whole, day, ms] = r as unknown[]
      if (typeof id !== 'string' || !ID.test(id) || typeof title !== 'string' || !title.trim()) continue
      const time = typeof at === 'number' && Number.isFinite(at) && at > 0 && at < 1e14 ? at : undefined
      // A day is the same day in every time zone. Older copies hold only the moment.
      const due = time && whole === 1 && typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && day !== dayKey(time) ? atOf(time, day) || time : time
      if (kind === 't') c.tasks.push({ id, title: title.slice(0, MOST.title), done: false, createdAt: now, ...(due && { due }), ...(due && whole === 1 && { dueDay: true }) })
      if (kind === 'd' && time) c.deadlines.push({ id, title: title.slice(0, MOST.title), at: time, createdAt: now })
      if (kind === 'r' && time) {
        const mine = { id, title: title.slice(0, MOST.title), at: time, priority: 'high' as const }
        if (whole === undefined) c.reminders.push(mine)
        else if ((whole === 'task' || whole === 'deadline') && typeof day === 'string' && typeof ms === 'number' && ms >= 0 && ms < 1e11) c.reminders.push(...along({ ...mine, before: { kind: whole, id: day, ms } }, c))
      }
      if (kind === 'n') c.notes.push({ id, text: title.slice(0, MOST.note), updatedAt: now, tint: 0 })
    }
    return c
  } catch { return null }
}

/** A reminder that goes by something, at the time that follows from it. None when that is done or not there. */
function along(r: Reminder, all: Pick<Copy, 'tasks' | 'deadlines'>): Reminder[] {
  if (!r.before) return [r]
  const { kind, id, ms } = r.before
  const t = kind === 'task' ? all.tasks.find((x) => x.id === id && !x.done)?.due : all.deadlines.find((x) => x.id === id && !x.doneAt)?.at
  return t ? [{ ...r, at: t - ms }] : []
}
/** What of a copy is not there yet. A reminder goes by the task or date as it is here, which may have moved since. */
export function freshOf(d: Copy, c: Copy, now = Date.now()): Copy {
  const not = <X extends { id: string }>(have: X[], more: X[]) => more.filter((m, i) => !have.some((h) => h.id === m.id) && more.findIndex((x) => x.id === m.id) === i)
  const tasks = not(d.tasks, c.tasks), deadlines = not(d.deadlines, c.deadlines)
  const here = { tasks: [...d.tasks, ...tasks], deadlines: [...d.deadlines, ...deadlines] }
  return { tasks, deadlines, reminders: not(d.reminders, c.reminders).flatMap((r) => along(r, here)).filter((r) => !r.before || r.at > now), notes: not(d.notes, c.notes) }
}
/** Adds what is not there yet. Nothing that is there is changed or taken away. */
export function withCopy<T extends Copy>(d: T, c: Copy): Partial<Copy> {
  const f = freshOf(d, c)
  return { tasks: [...d.tasks, ...f.tasks], deadlines: [...d.deadlines, ...f.deadlines].sort((a, b) => a.at - b.at), reminders: [...d.reminders, ...f.reminders].sort((a, b) => a.at - b.at), notes: [...d.notes, ...f.notes] }
}
