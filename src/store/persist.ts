import { create, type StateCreator, type StoreApi, type UseBoundStore } from 'zustand'
import { hear, say } from '../platform/channel'
import { PREFIX } from '../platform/storage'

/**
 * Saved stores, shared by every window and tab.
 *
 * A change shows at once and is kept as an operation, not as a finished state. Saving opens one database
 * transaction, reads what is there now, and when another window got there first, plays the waiting operations
 * on top of that. Two windows can therefore never overwrite each other, in whatever order they run.
 * Operations have to give the same result when they are played twice, so ids are made outside them.
 */
type Patch<T> = Partial<T> | ((s: T) => Partial<T>)
export interface Doc { rev: string; version: number; state: object }
/** Saved stores by name. Null for one that has never been saved and still has its first state. */
export type Docs = Record<string, Doc | null>
interface Entry {
  name: string
  version: number
  /** The saved copy this window last saw. Empty when nothing is saved. */
  rev: string
  ops: { op: Patch<any>; at: number }[]
  first: () => any
  now: () => any
  show: (s: any) => void
  pick: (s: any) => object
  read: (d: Doc | undefined) => any
  after?: (was: any, is: any) => void
}
export type Saved<T extends object> = UseBoundStore<StoreApi<T>> & { entry: Entry }

let failed: ((e: unknown) => void) | null = null
/** Called when a change could not be saved, so the person hears about it instead of losing work quietly. */
export const onSaveFailed = (cb: (e: unknown) => void) => { failed = cb }

const NAME = `${PREFIX}state`
/** Where ./backup keeps its copies. A database of its own, so that nothing about them can get in the way of this one. */
export const BACKUPS = `${PREFIX}backups`
let makeRoom: (() => Promise<boolean>) | null = null
/** Called when the disk is full. True when something was given up for it, so that saving is worth another try. */
export const onFull = (cb: () => Promise<boolean>) => { makeRoom = cb }
let opening: Promise<IDBDatabase> | null = null
const open = () => (opening ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(NAME, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('stores')
  r.onsuccess = () => {
    r.result.onversionchange = () => { r.result.close(); opening = null }
    r.result.onclose = () => { opening = null }
    ok(r.result)
  }
  r.onerror = () => no(r.error)
}).catch((e) => { opening = null; throw e }))

const entries = new Map<string, Entry>()
// A fault in something that reacts to a save must not make it look unsaved.
const safely = (job: () => void) => { try { job() } catch (x) { console.error(x) } }
const stateOf = (e: Entry, d?: Doc | null) => ({ ...e.first(), ...e.read(d ?? undefined) })
const step = (s: any, op: Patch<any>) => ({ ...s, ...(typeof op === 'function' ? op(s) : op) })
const play = (s: any, ops: Entry['ops']) => ops.reduce((x, o) => step(x, o.op), s)
/** Counts changes, so it is known which came before a transaction was asked for and which after. */
let clock = 0

/**
 * Changes every time everything is erased. A window that knew an older one has changes for data that is gone,
 * so it drops them and starts over instead of writing any of it back.
 */
const ERA = '#era'
let era: unknown
let over = false
class Erased extends Error {}
const check = (now: unknown) => {
  if (era === undefined) era = now ?? null
  if (over || era !== (now ?? null)) throw new Erased('Everything was erased in another window.')
}
function startOver() {
  if (over) return
  over = true
  for (const e of entries.values()) e.ops = []
  // Keys kept for one tab only are out of reach of the tab that erased everything.
  for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k)
  location.reload()
}

/** Jobs run one after the other, so a window never races itself. */
let tail: Promise<unknown> = Promise.resolve()
const queue = <R,>(job: () => Promise<R>): Promise<R> => {
  const p = tail.then(job)
  tail = p.catch(() => {})
  return p
}

/**
 * Saves the waiting changes of these stores in one transaction, plus whatever `fn` decides after seeing what is
 * really saved. Either all of it is on disk when this resolves, or none of it is and it throws.
 */
async function save<R>(es: Entry[], asked: number, fn?: (states: any[]) => readonly [patches: (object | null)[], result: R]): Promise<R> {
  const db = await open()
  return new Promise<R>((ok, no) => {
    const tx = db.transaction('stores', 'readwrite', fn ? { durability: 'strict' } : undefined)
    const shelf = tx.objectStore('stores')
    const docs: (Doc | undefined)[] = []
    const next: { rev: string; took: number; state: any; was: any; show: boolean }[] = []
    let result!: R
    let wrong: unknown
    const write = () => {
      // Leave later edits in the queue. Another transaction may be waiting between this save and those edits.
      const ops = es.map((e) => e.ops.filter((o) => o.at <= asked))
      const states = es.map((e, i) => {
        const d = docs[i]
        // Nobody else saved since: what is on screen is the saved copy plus this window's own changes.
        const early = ops[i]!
        if ((d?.rev ?? '') === e.rev && early.length === e.ops.length) return { ...e.now() }
        return play(stateOf(e, d), early)
      })
      const [patches, r] = fn ? fn(states) : [[], undefined as R]
      result = r
      es.forEach((e, i) => {
        const state = step(states[i], patches[i] ?? {})
        const took = ops[i]!.length
        const rev = crypto.randomUUID()
        next[i] = { rev, took, state, was: stateOf(e, docs[i]), show: !!patches[i] || (docs[i]?.rev ?? '') !== e.rev }
        if (patches[i] || took) shelf.put({ rev, version: e.version, state: e.pick(state) } satisfies Doc, e.name)
        else next[i]!.rev = docs[i]?.rev ?? ''
      })
    }
    let left = es.length
    const mark = shelf.get(ERA)
    mark.onsuccess = () => { try { check(mark.result) } catch (x) { wrong = x; tx.abort() } }
    es.forEach((e, i) => {
      const r = shelf.get(e.name)
      r.onsuccess = () => {
        docs[i] = r.result
        if (--left) return
        try { write() } catch (x) { wrong = x; tx.abort(); return }
        // Left alone, the browser only finishes this after one more turn of the page, and drops it if a busy page closes first.
        tx.commit()
      }
    })
    tx.oncomplete = () => {
      es.forEach((e, i) => {
        const n = next[i]!
        e.ops.splice(0, n.took)
        e.rev = n.rev
        if (n.show) safely(() => e.show(play(n.state, e.ops)))
        safely(() => e.after?.(n.was, n.state))
      })
      safely(() => say({ saved: es.map((e) => e.name) }))
      ok(result)
    }
    tx.onabort = () => { if (wrong instanceof Erased) startOver(); no(wrong ?? tx.error ?? new Error('Not saved')) }
  })
}

/** The same, and gives up old backups before it gives up. */
async function saveFirmly(...what: Parameters<typeof save<any>>): Promise<any> {
  for (;;) try { return await save(...what) } catch (x) { if ((x as DOMException | null)?.name !== 'QuotaExceededError' || !(await makeRoom?.().catch(() => false))) throw x }
}

/** Brings in what is saved now. Changes still waiting to be saved stay on top of it. */
async function load(es: Entry[]) {
  if (!es.length) return
  const db = await open()
  await new Promise<void>((ok, no) => {
    const tx = db.transaction('stores')
    let gone = false
    const mark = tx.objectStore('stores').get(ERA)
    mark.onsuccess = () => { try { check(mark.result) } catch { gone = true } }
    for (const e of es) {
      const r = tx.objectStore('stores').get(e.name)
      r.onsuccess = () => {
        const d = r.result as Doc | undefined
        if (gone) return
        if ((d?.rev ?? '') === e.rev) return
        e.rev = d?.rev ?? ''
        e.show(play(stateOf(e, d), e.ops))
      }
    }
    tx.oncomplete = () => { if (gone) startOver(); ok() }
    tx.onabort = () => no(tx.error)
  })
}

let waiting: { through: number } | undefined
function saveSoon() {
  if (over) return
  if (waiting) { waiting.through = clock; return }
  const batch = { through: clock }
  waiting = batch
  void queue(async () => {
    if (waiting === batch) waiting = undefined
    // A failed save leaves its operations in place for the next batch to retry.
    const es = [...entries.values()].filter((e) => e.ops.length && e.ops[0]!.at <= batch.through)
    if (!es.length) return
    try { await saveFirmly(es, batch.through) } catch (x) { if (!over) failed?.(x) }
  })
}

const plain = (s: object) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== 'function'))

export function saved<T extends object>(name: string, init: StateCreator<T>, opts: {
  version?: number
  /** Turns state saved by an older version into today's shape. */
  migrate?: (old: any, from: number) => Partial<T>
  /** Runs once a change is safely on disk, with what was there before and what is there now. */
  after?: (was: T, is: T) => void
} = {}): Saved<T> {
  const version = opts.version ?? 1
  // Every change goes through setState below, including the ones the store's own actions make.
  const store: UseBoundStore<StoreApi<T>> = create<T>()((_, get, api) => init(((p: any) => store.setState(p)) as typeof api.setState, get, api))
  const show = store.setState
  const entry: Entry = {
    name, version, rev: '', ops: [], first: store.getInitialState, now: store.getState, pick: plain, after: opts.after,
    show: (s) => show(s, true),
    read: (d) => (!d ? {} : d.version < version && opts.migrate ? opts.migrate(d.state, d.version) : d.state),
  }
  store.setState = ((p: Patch<T>) => {
    show(p as T)
    if (import.meta.env.MODE === 'mirror') return
    entry.ops.push({ op: p, at: ++clock })
    saveSoon()
  }) as typeof store.setState
  entries.set(name, entry)
  return Object.assign(store, { entry })
}

type States<S> = { [K in keyof S]: S[K] extends Saved<infer T> ? T : never }
/**
 * Decides and saves in one go, across several stores, looking at what is really saved rather than at this
 * window's copy. Nothing shows until it is on disk.
 */
export const transact = <S extends readonly Saved<any>[], const R>(stores: readonly [...S], fn: (...states: States<S> & any[]) => readonly [patches: { [K in keyof S]: Partial<States<S>[K]> | null }, result: R]): Promise<R> => {
  const asked = clock
  // A new edit belongs to a separate batch after this transaction.
  waiting = undefined
  return queue(() => saveFirmly(stores.map((s) => s.entry), asked, (states) => fn(...(states as any)) as any))
}

/** Reads everything that is saved. The app waits for this before it draws anything. */
export const ready = () => queue(() => load([...entries.values()])).catch((e) => failed?.(e))
/** Resolves once every change made so far has been saved, or has failed to. */
export async function settled() {
  for (let t; t !== tail;) { t = tail; await t }
}
/** Whether something could not be saved and is only here, in this window. */
export const unsaved = () => [...entries.values()].some((e) => e.ops.length > 0)
/** Works on all that is saved in one transaction. `fn` gets it and says what to put in its place, if anything. */
async function onDisk(names: string[], fn?: (now: Docs) => Docs): Promise<Docs> {
  const db = await open()
  return new Promise<Docs>((ok, no) => {
    const tx = db.transaction('stores', fn ? 'readwrite' : 'readonly', fn ? { durability: 'strict' } : undefined)
    const shelf = tx.objectStore('stores')
    let out: Docs = {}
    let wrong: unknown
    const asked = [ERA, ...names].map((n) => shelf.get(n))
    asked.at(-1)!.onsuccess = () => {
      try {
        check(asked[0]!.result)
        out = Object.fromEntries(names.map((n, i) => [n, (asked[i + 1]!.result as Doc | undefined) ?? null]))
        if (!fn) return
        out = Object.fromEntries(Object.entries(fn(out)).map(([n, d]) => [n, d && { ...d, rev: crypto.randomUUID() }]))
        for (const [n, d] of Object.entries(out)) { if (d) shelf.put(d, n); else shelf.delete(n) }
      } catch (x) { wrong = x; tx.abort() }
    }
    tx.oncomplete = () => ok(out)
    tx.onabort = () => { if (wrong instanceof Erased) startOver(); no(wrong ?? tx.error ?? new Error('Not saved')) }
  })
}
/** What is on disk once every change made so far is there too. With no names it only finds out whether all of it was erased. */
export const readSaved = (names = [...entries.keys()]) => queue(() => onDisk(names))
/** Applies a partial change to a snapshot, including defaults and migrations for older copies. */
export function patchSaved<T extends object>(now: Docs, store: Saved<T>, patch: Patch<T> | null): Docs {
  if (!patch) return {}
  const e = store.entry
  const state = step(stateOf(e, now[e.name]), patch)
  return { [e.name]: { version: e.version, rev: '', state: e.pick(state) } }
}
/**
 * Puts other documents in place of the saved ones, all at once, in every window. `decide` sees what is there now and may
 * take its time. When another window saves something meanwhile it is asked again, so nothing goes unseen.
 * What this window changes from here on lands on top.
 */
export function replaceSaved(decide: (now: Docs) => Promise<Docs>): Promise<void> {
  const asked = clock
  waiting = undefined
  return queue(async () => {
    const late = [...entries.values()].filter((e) => e.ops.length && e.ops[0]!.at <= asked)
    if (late.length) await save(late, asked)
    let put: Docs | null = null
    let seen: Docs = {}
    for (let tries = 0; !put; tries++) {
      seen = await onDisk([...entries.keys()])
      const next = await decide(seen)
      const moved = new Error('Another window keeps saving. Try again in a moment.')
      put = await onDisk([...entries.keys()], (now) => {
        if (Object.keys(now).some((n) => now[n]?.rev !== seen[n]?.rev)) throw moved
        return next
      }).catch((x) => { if (x !== moved || tries > 3) throw x; return null })
    }
    for (const [n, d] of Object.entries(put)) {
      const e = entries.get(n)
      if (!e) continue
      e.rev = d?.rev ?? ''
      const state = stateOf(e, d)
      safely(() => e.show(play(state, e.ops)))
      safely(() => e.after?.(stateOf(e, seen[n]), state))
    }
    safely(() => say({ saved: Object.keys(put) }))
  })
}

/** Deletes a whole database. "Blocked" means another window still has it open, and it goes as soon as that one lets go. */
const dropDatabase = (name: string) => new Promise<void>((ok) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => ok() })
/** Empties the saved stores and takes the backups with them. A window that still shows the old copy cannot write it back. */
export const clearSaved = () => queue(async () => {
  const db = await open()
  const next = crypto.randomUUID()
  await new Promise<void>((ok, no) => {
    const tx = db.transaction('stores', 'readwrite', { durability: 'strict' })
    tx.objectStore('stores').clear()
    tx.objectStore('stores').put(next, ERA)
    tx.oncomplete = () => ok()
    tx.onabort = () => no(tx.error)
  })
  era = next
  for (const e of entries.values()) { e.ops = []; e.rev = 'erased' }
  // Afterwards, so that a backup another window is making right now sees that it is too late.
  await dropDatabase(BACKUPS)
})

if (import.meta.env.MODE !== 'mirror' && typeof window !== 'undefined') {
  hear((w) => {
    if ('saved' in w) void queue(() => load(w.saved.flatMap((n) => entries.get(n) ?? []))).catch(() => {})
    if ('erased' in w) startOver()
  })
}

export const uid = () => crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0') + Date.now().toString(36).slice(-4)
