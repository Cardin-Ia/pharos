import { create, type StateCreator } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'
import { PREFIX } from '../platform/storage'

let saveFailed: (() => void) | null = null
/** Called when the browser has no room left, so the person hears about it instead of losing work quietly. */
export const onSaveFailed = (cb: () => void) => { saveFailed = cb }

/**
 * A saved store that stays in step across windows and tabs. Storage events bring in changes from elsewhere,
 * and every change first picks up what another window saved a moment ago, so neither overwrites the other.
 */
export function saved<T extends object>(name: string, init: StateCreator<T>, opts: { version?: number; pick?: (s: T) => Partial<T> } = {}) {
  const key = PREFIX + name
  let last: string | null = null
  let mute = false
  const storage: PersistStorage<T> = {
    getItem: () => {
      last = localStorage.getItem(key)
      try { return last ? JSON.parse(last) : null } catch { return null }
    },
    setItem: (_, v) => {
      if (mute) return
      const text = JSON.stringify(v)
      try { localStorage.setItem(key, text); last = text } catch { saveFailed?.() }
    },
    removeItem: () => { localStorage.removeItem(key); last = null },
  }
  const catchUp = () => {
    const now = localStorage.getItem(key)
    if (now === last) return
    if (now) void store.persist.rehydrate()
    else reset()
  }
  /** Back to how a new install starts, without writing anything: another window has just erased this. */
  const reset = () => { last = null; mute = true; rawSet(store.getInitialState(), true); mute = false }
  const store = create<T>()(persist((set, get, api) => {
    const s = init(set, get, api) as Record<string, unknown>
    for (const [k, fn] of Object.entries(s)) if (typeof fn === 'function') s[k] = (...a: unknown[]) => { catchUp(); return fn(...a) }
    return s as T
  }, { name: key, version: opts.version ?? 1, storage, partialize: (opts.pick ?? ((s) => s)) as (s: T) => T }))
  const rawSet = store.setState
  store.setState = ((...a: Parameters<typeof rawSet>) => { catchUp(); rawSet(...a) }) as typeof rawSet
  if (typeof window !== 'undefined') {
    // A null key means the whole storage was cleared.
    window.addEventListener('storage', (e) => { if (e.key === key || e.key === null) catchUp() })
  }
  return store
}

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === `${PREFIX}erased` && e.newValue) location.reload() })

export const uid = () => crypto.randomUUID().slice(0, 8) + Date.now().toString(36).slice(-4)
