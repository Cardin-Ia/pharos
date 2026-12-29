import { heldBy, HISTORY_LIMIT } from '../core/notify'
import type { NewNotif, Notif } from '../core/types'
import { saved, uid } from './persist'
import { settings } from './settings'

interface NotifState {
  list: Notif[]
  push: (n: NewNotif) => Notif | null
  dismiss: (ids: string[]) => void
  restore: (id: string) => void
  snooze: (id: string, until: number) => void
  /** Brings back snoozed items whose time has come. */
  wake: (now: number) => void
  read: (ids: string[]) => void
  clearHistory: () => void
}

export const useNotifs = saved<NotifState>('notifs', (set, get) => ({
  list: [],
  push: (n) => {
    if (n.dedupeKey && get().list.some((x) => x.dedupeKey === n.dedupeKey)) return null
    const now = Date.now()
    const item: Notif = { ...n, id: uid(), ts: n.ts ?? now, read: false, held: heldBy(n, settings(), new Date(now)) }
    set((s) => ({ list: [item, ...s.list].slice(0, HISTORY_LIMIT) }))
    return item
  },
  dismiss: (ids) => set((s) => ({ list: s.list.map((n) => (ids.includes(n.id) ? { ...n, dismissedAt: Date.now(), read: true, snoozedUntil: undefined } : n)) })),
  restore: (id) => set((s) => ({ list: s.list.map((n) => (n.id === id ? { ...n, dismissedAt: undefined } : n)) })),
  snooze: (id, until) => set((s) => ({ list: s.list.map((n) => (n.id === id ? { ...n, snoozedUntil: until, read: true } : n)) })),
  wake: (now) => {
    if (!get().list.some((n) => n.snoozedUntil && n.snoozedUntil <= now)) return
    // A woken item gets a new id so every window treats it as a fresh arrival.
    set((s) => ({ list: s.list.map((n) => (n.snoozedUntil && n.snoozedUntil <= now ? { ...n, id: uid(), ts: now, snoozedUntil: undefined, read: false, held: heldBy(n, settings(), new Date(now)) } : n)) }))
  },
  read: (ids) => { if (ids.length) set((s) => ({ list: s.list.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)) })) },
  clearHistory: () => set((s) => ({ list: s.list.filter((n) => !n.dismissedAt) })),
}))

/** Calls back once for each notification that lands from now on, in any window. */
export function onArrival(cb: (n: Notif) => void) {
  const seen = new Set(useNotifs.getState().list.map((n) => n.id))
  return useNotifs.subscribe((s) => {
    for (const n of s.list) {
      if (seen.has(n.id)) continue
      seen.add(n.id)
      if (!n.dismissedAt && !n.snoozedUntil && Date.now() - n.ts < 60_000) cb(n)
    }
  })
}

export const notify = (n: Omit<NewNotif, 'priority' | 'kind'> & Partial<Pick<NewNotif, 'priority' | 'kind'>>) => useNotifs.getState().push({ priority: 'normal', kind: 'info', ...n })
