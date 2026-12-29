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
interface Doc { rev: string; version: number; state: object }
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
  dirty.clear()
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
async function save<R>(es: Entry[], fn?: (states: any[]) => readonly [patches: (object | null)[], result: R], asked = Infinity): Promise<R> {
  const db = await open()
  return new Promise<R>((ok, no) => {
    const tx = db.transaction('stores', 'readwrite', fn ? { durability: 'strict' } : undefined)
    const shelf = tx.objectStore('stores')
    const docs: (Doc | undefined)[] = []
    const next: { rev: string; took: number; state: any; was: any; show: boolean }[] = []
    let result!: R
    let wrong: unknown
    const write = () => {
      const states = es.map((e, i) => {
        const d = docs[i]
        // Nobody else saved since: what is on screen is the saved copy plus this window's own changes.
        const early = e.ops.filter((o) => o.at <= asked)
        if ((d?.rev ?? '') === e.rev && early.length === e.ops.length) return { ...e.now() }
        return play({ ...e.first(), ...e.read(d) }, early)
      })
      const [patches, r] = fn ? fn(states) : [[], undefined as R]
      result = r
      es.forEach((e, i) => {
        // What was changed after this was asked for goes on top of it, not underneath.
        const state = play(step(states[i], patches[i] ?? {}), e.ops.filter((o) => o.at > asked))
        const rev = crypto.randomUUID()
        next[i] = { rev, took: e.ops.length, state, was: { ...e.first(), ...e.read(docs[i]) }, show: !!patches[i] || (docs[i]?.rev ?? '') !== e.rev }
        if (patches[i] || e.ops.length) shelf.put({ rev, version: e.version, state: e.pick(state) } satisfies Doc, e.name)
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
        try { write() } catch (x) { wrong = x; tx.abort() }
      }
    })
    tx.oncomplete = () => {
      // It is on disk. A fault in something that only reacts to that must not make it look unsaved or hold up the next save.
      const safely = (job: () => void) => { try { job() } catch (x) { console.error(x) } }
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
        e.show(play({ ...e.first(), ...e.read(d) }, e.ops))
      }
    }
    tx.oncomplete = () => { if (gone) startOver(); ok() }
    tx.onabort = () => no(tx.error)
  })
}

const dirty = new Set<Entry>()
let waiting = false
function saveSoon(e: Entry) {
  if (over) return
  dirty.add(e)
  if (waiting) return
  waiting = true
  void queue(async () => {
    waiting = false
    const es = [...dirty]
    dirty.clear()
    // On failure the changes stay queued, and go along with the next one.
    try { await save(es) } catch (x) { if (over) return; es.forEach((q) => dirty.add(q)); failed?.(x) }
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
    entry.ops.push({ op: p, at: ++clock })
    saveSoon(entry)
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
  return queue(() => save(stores.map((s) => s.entry), (states) => fn(...(states as any)) as any, asked))
}

/** Reads everything that is saved. The app waits for this before it draws anything. */
export const ready = () => queue(() => load([...entries.values()])).catch((e) => failed?.(e))
/** Resolves once every change made so far has been saved, or has failed to. */
export async function settled() {
  for (let t; t !== tail;) { t = tail; await t }
}
/** Empties the saved stores. A window that still shows the old copy cannot write it back. */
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
  dirty.clear()
})

if (typeof window !== 'undefined') {
  hear((w) => {
    if ('saved' in w) void queue(() => load(w.saved.flatMap((n) => entries.get(n) ?? []))).catch(() => {})
    if ('erased' in w) startOver()
  })
}

export const uid = () => crypto.randomUUID().slice(0, 8) + Date.now().toString(36).slice(-4)
