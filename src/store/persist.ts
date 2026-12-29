import { create, type StateCreator } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { PREFIX } from '../platform/storage'

/** A saved store that stays in step across windows and tabs through storage events. */
export function saved<T extends object>(name: string, init: StateCreator<T, [['zustand/persist', unknown]]>, opts: { version?: number; pick?: (s: T) => Partial<T> } = {}) {
  const key = PREFIX + name
  const store = create<T>()(
    persist(init, { name: key, version: opts.version ?? 1, storage: createJSONStorage(() => localStorage), partialize: (opts.pick ?? ((s) => s)) as (s: T) => T }),
  )
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === key && e.newValue) void store.persist.rehydrate()
    })
  }
  return store
}

export const uid = () => crypto.randomUUID().slice(0, 8) + Date.now().toString(36).slice(-4)
