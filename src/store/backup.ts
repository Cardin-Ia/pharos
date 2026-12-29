import { allActions } from '../core/actions'
import { isDemo } from '../platform/storage'
import { useData } from './data'
import { useDeck } from './deck'
import { useLayout } from './layout'
import { BACKUPS, onFull, readSaved, replaceSaved, uid, type Docs } from './persist'

/** Made by itself once a day, by hand, or just before a file or an older backup takes the place of what is there. */
export type Why = 'day' | 'hand' | 'import' | 'restore'
export interface Backup { id: string; at: number; why: Why; /** In bytes, roughly. */ size: number; tasks: number; notes: number; buttons: number; layouts: number }

const DAY = 86400e3
/** How many of each kind stay. The ones made before an import or a restore share one place. */
const KEEP = { day: 7, hand: 1, before: 1 }
const kind = (w: Why) => (w === 'import' || w === 'restore' ? 'before' : w)
/** Files brought in by hand are big and still where they came from. */
const without = ({ bulk: _, ...rest }: Docs): Docs => rest
const full = (e: unknown) => (e as DOMException | null)?.name === 'QuotaExceededError'

/** Opened for one job and closed again, so that no window stands in the way of erasing everything. */
async function shelves<T>(mode: IDBTransactionMode, job: (list: IDBObjectStore, docs: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(BACKUPS, 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('list', { keyPath: 'id' }); r.result.createObjectStore('docs') }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
  try {
    return await new Promise<T>((ok, no) => {
      const tx = db.transaction(['list', 'docs'], mode)
      let r: IDBRequest<T> | void
      let wrong: unknown
      tx.oncomplete = () => ok(r?.result as T)
      tx.onabort = () => no(wrong ?? tx.error ?? new Error('Not saved'))
      // All of a job or none of it, also when it stops halfway.
      try { r = job(tx.objectStore('list'), tx.objectStore('docs')) } catch (e) { wrong = e; tx.abort() }
    })
  } finally { db.close() }
}

const newest = (all: Backup[]) => all.sort((a, b) => b.at - a.at)
/** The newest one first. */
export const backups = async () => newest(await shelves<Backup[]>('readonly', (list) => list.getAll()))
export const removeBackup = (id: string) => shelves<void>('readwrite', (list, docs) => { list.delete(id); docs.delete(id) })

/** Writes one and clears out what it replaces. `spare` is one that is still needed. */
async function keep(docs: Docs, why: Why, spare?: string): Promise<Backup> {
  const state = (name: string, first: object): any => docs[name]?.state ?? first
  const data = state('data', useData.getInitialState())
  const b: Backup = {
    id: uid(), at: Date.now(), why, size: new Blob([JSON.stringify(docs)]).size,
    tasks: data.tasks?.length ?? 0, notes: data.notes?.length ?? 0,
    buttons: allActions(state('deck', useDeck.getInitialState())).length, layouts: state('layout', useLayout.getInitialState()).profiles?.length ?? 0,
  }
  for (;;) {
    try {
      await shelves<void>('readwrite', (list, shelf) => {
        list.put(b); shelf.put(docs, b.id)
        const r = list.getAll()
        r.onsuccess = () => {
          const same = newest(r.result as Backup[]).filter((x) => kind(x.why) === kind(why) && x.id !== b.id)
          for (const x of same.slice(KEEP[kind(why)] - 1)) if (x.id !== spare) { list.delete(x.id); shelf.delete(x.id) }
        }
      })
      return b
    } catch (e) { if (!full(e) || !(await dropOldest(spare))) throw e }
  }
}

/** Gives up the oldest one when the disk is full. The last one stays, because it is worth more than none at all. */
async function dropOldest(spare?: string) {
  const all = await backups()
  const old = all.filter((x) => x.id !== spare).at(-1)
  if (!old || all.length < 2) return false
  await removeBackup(old.id)
  return true
}
// What the person does now matters more than how it was last week.
onFull(() => dropOldest())

/** Copies everything that is saved. Null when there is nothing yet. */
export async function backupNow(why: Why): Promise<Backup | null> {
  const docs = without(await readSaved())
  if (!Object.values(docs).some(Boolean)) return null
  const b = await keep(docs, why)
  // Everything may have been erased while this was being written. Then this copy has to go as well.
  try { await readSaved([]) } catch (e) { await removeBackup(b.id); throw e }
  return b
}

/** Putting things back should not make everything ring again that has rung since, or start the setup over. */
function mend(docs: Docs, present: Docs): Docs {
  const now = Date.now()
  const patch = (name: string, fn: (then: any, today: any) => object): Docs => {
    if (!(name in docs)) return {}
    // One that had never been saved back then starts empty, and still learns what has happened since.
    const today = present[name]
    const d = docs[name] ?? (today && { ...today, state: {} })
    return { [name]: d && { ...d, state: { ...d.state, ...fn(d.state, today?.state ?? {}) } } }
  }
  return {
    ...docs,
    ...patch('data', (s) => ({
      reminders: s.reminders?.map((r: any) => (!r.firedAt && !r.repeat && r.at <= now ? { ...r, firedAt: r.at } : r)) ?? [],
      timer: s.timer?.endsAt && s.timer.endsAt <= now ? null : (s.timer ?? null),
    })),
    ...patch('notifs', (s, t) => ({ sent: { ...s.sent, ...t.sent }, seen: { ...s.seen, ...t.seen } })),
    ...patch('buddy', (s, t) => ({ memory: t.memory ?? s.memory, seen: t.seen ?? s.seen })),
    ...patch('rules', (s, t) => ({ ran: { ...s.ran, ...t.ran } })),
    ...patch('settings', (s, t) => ({ welcomed: t.welcomed ?? s.welcomed, mode: t.mode ?? s.mode })),
  }
}

/** Puts everything back to how it was in this backup, in every window. What is there now is kept as a backup first. */
export async function restore(id: string): Promise<void> {
  let before: Backup | null = null
  try {
    // Called right away, so that whatever is changed while this is going on counts as changed afterwards.
    await replaceSaved(async (now) => {
      const docs = await shelves<Docs | undefined>('readonly', (_, shelf) => shelf.get(id))
      if (!docs) throw new Error('That backup is no longer there.')
      if (before) await removeBackup(before.id)
      before = await keep(without(now), 'restore', id)
      return mend(docs, now)
    })
  } catch (e) {
    // Nothing was changed, so there is nothing to go back to either.
    if (before) await removeBackup((before as Backup).id).catch(() => {})
    throw full(e) ? new Error('There is no room to keep a copy of what you have now, so nothing was changed.') : e
  }
}

let going = false
/** One a day, for as long as Pharos is open. Only for the window that leads. One that fails is tried again an hour later. */
export function keepBackups() {
  // The demo is made up and gets thrown away.
  if (isDemo || going) return
  going = true
  const look = async () => {
    const now = Date.now()
    // A few minutes less than a day, or a look that comes a moment too early would put it off by another hour.
    if (!(await backups()).some((b) => b.why === 'day' && b.at <= now && now - b.at < DAY - 600e3)) await backupNow('day')
  }
  void look().catch(() => {})
  setInterval(() => void look().catch(() => {}), 3600e3)
}
