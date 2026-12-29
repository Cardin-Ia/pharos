import type { Deadline, Note, Reminder, Task } from '../core/types'

/**
 * Things to do and dates as one address, small enough for a QR code. For a phone that Pharos in this browser cannot
 * reach, since two browsers have no way to find each other without a server in between. It is a copy: nothing stays in step.
 * Everything is behind the #, which a browser never sends anywhere.
 */
export interface Copy { tasks: Task[]; deadlines: Deadline[]; reminders: Reminder[]; notes: Note[] }
/** What a phone's camera still reads well from a screen. */
const ROOM = 1500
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

/** The address, and how many did not fit. The nearest dates go first, and notes last. */
export async function makeCopy(c: Copy, now = Date.now(), place = PLACE): Promise<{ url: string; sent: number; left: number }> {
  const rows = [
    ...c.deadlines.filter((d) => !d.doneAt && d.at > now).sort((a, b) => a.at - b.at).map((d) => ['d', d.id, d.title, d.at]),
    ...c.tasks.filter((t) => !t.done).map((t) => ['t', t.id, t.title, ...(t.due ? [t.due, ...(t.dueDay ? [1] : [])] : [])]),
    ...c.reminders.filter((r) => !r.firedAt && !r.repeat && r.at > now).map((r) => ['r', r.id, r.title, r.at]),
    ...c.notes.filter((n) => n.text.trim()).map((n) => ['n', n.id, n.text]),
  ]
  const pack = async (n: number) => `${place}#copy=${b64(await through(new TextEncoder().encode(JSON.stringify(rows.slice(0, n))), new CompressionStream('deflate-raw')))}`
  let fits = 0
  let url = await pack(0)
  // Halving finds the most that fits in a few tries.
  for (let lo = 1, hi = rows.length; lo <= hi;) { const n = (lo + hi) >> 1; const u = await pack(n); if (u.length <= ROOM) { fits = n; url = u; lo = n + 1 } else hi = n - 1 }
  return { url, sent: fits, left: rows.length - fits }
}

/** Reads such an address. It can come from anybody, so everything in it is checked, and it can only hold these four things. */
export async function readCopy(hash: string, now = Date.now()): Promise<Copy | null> {
  const text = /^#copy=([\w-]{1,4000})$/.exec(hash)?.[1]
  if (!text) return null
  try {
    const raw = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0))
    const rows: unknown = JSON.parse(new TextDecoder().decode(await through(raw, new DecompressionStream('deflate-raw'), 200_000)))
    if (!Array.isArray(rows)) return null
    const c: Copy = { tasks: [], deadlines: [], reminders: [], notes: [] }
    for (const r of rows.slice(0, 500)) {
      if (!Array.isArray(r)) continue
      const [kind, id, title, at, day] = r as unknown[]
      if (typeof id !== 'string' || !/^[\w~:.-]{1,80}$/.test(id) || typeof title !== 'string' || !title.trim()) continue
      const time = typeof at === 'number' && Number.isFinite(at) && at > 0 && at < 1e14 ? at : undefined
      if (kind === 't') c.tasks.push({ id, title: title.slice(0, 300), done: false, createdAt: now, ...(time && { due: time }), ...(time && day === 1 && { dueDay: true }) })
      if (kind === 'd' && time) c.deadlines.push({ id, title: title.slice(0, 300), at: time, createdAt: now })
      if (kind === 'r' && time) c.reminders.push({ id, title: title.slice(0, 300), at: time, priority: 'high' })
      if (kind === 'n') c.notes.push({ id, text: title.slice(0, 4000), updatedAt: now, tint: 0 })
    }
    return c
  } catch { return null }
}

/** Adds what is not there yet. Nothing that is there is changed or taken away. */
export function withCopy<T extends Copy>(d: T, c: Copy): Partial<Copy> {
  const add = <X extends { id: string }>(have: X[], more: X[]) => [...have, ...more.filter((m) => !have.some((h) => h.id === m.id))]
  return { tasks: add(d.tasks, c.tasks), deadlines: add(d.deadlines, c.deadlines).sort((a, b) => a.at - b.at), reminders: add(d.reminders, c.reminders).sort((a, b) => a.at - b.at), notes: add(d.notes, c.notes) }
}
