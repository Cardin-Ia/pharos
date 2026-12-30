import { heldBy, HISTORY_LIMIT, safeUrl } from '../core/notify'
import type { NewNotif, Notif } from '../core/types'
import { saved, uid } from './persist'
import { useData } from './data'
import { settings } from './settings'

interface NotifState {
  list: Notif[]
  /** When each one-time alert went out. Kept apart from the list, so clearing history never brings an alert back. */
  sent: Record<string, number>
  /** What each account had last time. In the same store as the list, so the two can only move together. */
  seen: Record<string, string[]>
  push: (n: NewNotif) => Notif | null
  dismiss: (ids: string[]) => void
  restore: (id: string) => void
  snooze: (id: string, until: number) => void
  /** Brings back snoozed items whose time has come. */
  wake: (now: number) => void
  read: (ids: string[]) => void
  /** Puts these back exactly as they were. */
  putBack: (items: Notif[]) => void
  clearHistory: (ids?: string[]) => void
}

/** Longer than the longest lead time of any alert, so nothing can go out twice. */
const SENT_FOR = 120 * 86400e3

/** GitHub and mail bring a new key for every message. Only those are ever dropped early, and `seen` covers them too. */
const MANY = /^(gh|mail):/

/** A signal as it goes on the list. */
export const fresh = (n: NewNotif, now = Date.now()): Notif => {
  const s = settings()
  const t = useData.getState().timer
  const held = n.held ?? heldBy(n, s, new Date(now))
  const focus = !held && !n.own && !(n.priority === 'urgent' && s.urgentBreaksThrough) && t?.kind === 'work' && t.endsAt && t.endsAt > now
  return {
    id: uid(), title: n.title, body: n.body, source: n.source, kind: n.kind, priority: n.priority,
    url: safeUrl(n.url), dedupeKey: n.dedupeKey, ts: n.ts ?? now, read: false, held: focus ? 'focus' : held, ...(focus && { focusId: t.id }), ...(n.reason && { reason: n.reason }), ...(n.own && { own: true }),
    ...(n.about && { about: n.about }), ...(n.button && { button: n.button }), ...(n.rule && { rule: true }),
  }
}

type Listed = Pick<NotifState, 'list' | 'sent'>
/** Puts one on the list, or gives null when it already went out. */
export function land(s: Listed, item: Notif, now = Date.now()): Listed | null {
  const key = item.dedupeKey
  // A script may reuse its key for the next build, so its key only counts while the last one is still on the list.
  const hook = key?.startsWith('hook:')
  if (key && (hook ? s.list.some((x) => x.dedupeKey === key && !x.dismissedAt) : Object.hasOwn(s.sent, key))) return null
  let room = HISTORY_LIMIT
  let many = 3000
  return {
    // One that is put off until later is never pushed out by newer ones.
    list: [item, ...s.list].filter((n) => n.snoozedUntil || room-- > 0),
    sent: !key || hook ? s.sent : Object.fromEntries([[key, now] as const, ...Object.entries(s.sent)].filter(([k, t]) => now - t < SENT_FOR && (!MANY.test(k) || many-- > 0))),
  }
}

export const useNotifs = saved<NotifState>('notifs', (set, get) => ({
  list: [],
  sent: {},
  seen: {},
  push: (n) => {
    const item = fresh(n)
    if (!land(get(), item)) return null
    set((s) => land(s, item) ?? {})
    return item
  },
  dismiss: (ids) => { const now = Date.now(); set((s) => ({ list: s.list.map((n) => (ids.includes(n.id) ? { ...n, dismissedAt: now, read: true, snoozedUntil: undefined } : n)) })) },
  restore: (id) => set((s) => ({ list: s.list.map((n) => (n.id === id ? { ...n, dismissedAt: undefined } : n)) })),
  snooze: (id, until) => set((s) => ({ list: s.list.map((n) => (n.id === id ? { ...n, snoozedUntil: until, read: true } : n)) })),
  wake: (now) => {
    if (!get().list.some((n) => n.snoozedUntil && n.snoozedUntil <= now)) return
    // A woken item gets a new id so every window treats it as a fresh arrival.
    // It goes to the front, or the next arrival could push it straight off the end.
    // The person picked the moment it comes back, so quiet hours do not hold it.
    set((s) => {
      const due = (n: Notif) => !!n.snoozedUntil && n.snoozedUntil <= now
      return { list: [...s.list.filter(due).map((n) => ({ ...n, id: `${n.id}~${now.toString(36)}`, ts: now, snoozedUntil: undefined, read: false, held: undefined, own: true, woken: true, repeats: undefined, repeatedAt: undefined })), ...s.list.filter((n) => !due(n))] }
    })
  },
  read: (ids) => { if (ids.length) set((s) => ({ list: s.list.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)) })) },
  putBack: (items) => { const was = new Map(items.map((n) => [n.id, n])); set((s) => ({ list: s.list.map((n) => was.get(n.id) ?? n) })) },
  clearHistory: (ids) => set((s) => ({ list: s.list.filter((n) => !n.dismissedAt || (ids && !ids.includes(n.id))) })),
}))

/**
 * Calls back once for each notification that lands from now on, in any window. With `catchUp` also for those of the last
 * moments, for a part of the page that was not there yet when they came in, as right after opening Pharos.
 */
export function onArrival(cb: (n: Notif) => void, catchUp = false) {
  if (catchUp) for (const n of useNotifs.getState().list.filter((x) => !x.dismissedAt && !x.snoozedUntil && !x.read && Date.now() - x.ts < 8000).reverse()) cb(n)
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
