import type { NewNotif, Notif, Priority } from './types'

export interface QuietHours {
  enabled: boolean
  /** Minutes after midnight, local time. */
  from: number
  to: number
}

export interface DeliveryRules {
  dnd: boolean
  dndUntil?: number
  quiet: QuietHours
  urgentBreaksThrough: boolean
  /** Quiet hours ended early by hand. They count again after this moment. */
  quietSkip?: number
  /** What was set for a source by name. */
  sources?: Record<string, { mute?: boolean; sound?: string }>
}

export function inQuietHours(q: QuietHours, now: Date): boolean {
  if (!q.enabled || q.from === q.to) return false
  const m = now.getHours() * 60 + now.getMinutes()
  return q.from < q.to ? m >= q.from && m < q.to : m >= q.from || m < q.to
}

export const dndActive = (r: DeliveryRules, now: number) => r.dnd && (!r.dndUntil || r.dndUntil > now)

/** When the quiet hours that cover this moment end. */
export function quietEnds(q: QuietHours, now: Date): number {
  const d = new Date(now)
  d.setHours(0, q.to, 0, 0)
  if (d <= now) {
    // When the clock goes back, setHours picks the first of two matching times.
    const shift = new Date(+d + 86400e3).getTimezoneOffset() - d.getTimezoneOffset()
    const later = new Date(+d + shift * 60e3)
    if (later > now && later.getHours() * 60 + later.getMinutes() === q.to) return +later
    d.setDate(d.getDate() + 1)
    d.setHours(0, q.to, 0, 0)
  }
  return d.getTime()
}

/** Which kind of quiet is on right now, if any, and until when. */
export function quietNow(r: DeliveryRules, now: Date): { by: 'dnd' | 'quiet'; until?: number } | null {
  if (dndActive(r, now.getTime())) return { by: 'dnd', until: r.dndUntil }
  return inQuietHours(r.quiet, now) && !(r.quietSkip && r.quietSkip > now.getTime()) ? { by: 'quiet', until: quietEnds(r.quiet, now) } : null
}

/**
 * Held notifications still land in the list. They just arrive without motion, sound or a buddy.
 * What the person set themselves is never held: quiet is for things nobody asked for.
 */
export function heldBy(n: Pick<Notif, 'priority' | 'own'> & { source?: string }, r: DeliveryRules, now: Date): 'dnd' | 'quiet' | 'muted' | undefined {
  if (n.own) return undefined
  if (n.source && Object.hasOwn(r.sources ?? {}, n.source) && r.sources![n.source]!.mute) return 'muted'
  if (n.priority === 'urgent' && r.urgentBreaksThrough) return undefined
  return quietNow(r, now)?.by
}

/** The sentence that goes with a reminder or timer set for a quiet moment. Empty when nothing is quiet then. */
export function ringsAnyway(at: number, r: DeliveryRules): string {
  const q = quietNow(r, new Date(at))
  return q ? `${q.by === 'dnd' ? 'Do not disturb is on then' : 'That is during quiet hours'}, and it will still ring.` : ''
}

/** What came in while it was quiet and has not been looked at or summed up yet. */
export const heldBack = (list: Notif[]) => list.filter((n) => (n.held === 'dnd' || n.held === 'quiet') && !n.told && !n.read && !n.dismissedAt && !n.snoozedUntil)

/** "3 from GitHub, 2 from Inbox" */
export function bySource(list: Pick<Notif, 'source'>[]): string {
  const count = new Map<string, number>()
  for (const n of list) count.set(n.source, (count.get(n.source) ?? 0) + 1)
  const all = [...count].sort((a, b) => b[1] - a[1])
  const more = all.slice(4).reduce((n, [, k]) => n + k, 0)
  return [...all.slice(0, 4).map(([s, k]) => `${k} from ${s}`), ...(more ? [`${more} more`] : [])].join(', ')
}

/** One signal in place of all that was held, once the quiet is over. */
export function quietSummary(held: Notif[]): NewNotif | null {
  if (!held.length) return null
  return {
    title: held.length === 1 ? `While it was quiet: ${held[0]!.title}` : `${held.length} signals came in while it was quiet`,
    body: held.length === 1 ? held[0]!.body : `${bySource(held)}.`, source: 'Pharos', reason: 'Quiet hours or do not disturb ended.', kind: 'info', priority: held.some((n) => n.priority === 'high' || n.priority === 'urgent') ? 'high' : 'normal',
  }
}

export function repeatDue(n: Notif, now: number, s: DeliveryRules) {
  const delay = [5, 10, 20][n.repeats ?? 0]
  return !!delay && n.priority === 'urgent' && !n.read && !n.dismissedAt && !n.snoozedUntil && !n.held &&
    !heldBy({ ...n, own: false }, s, new Date(now)) && now - n.ts < 3600e3 && now - (n.repeatedAt ?? n.ts) >= delay * 60e3
}

export function whySignal(n: Notif) {
  const key = n.dedupeKey?.split(':')[0]
  const reasons: Record<string, string> = {
    dl: 'A deadline is near or due.', task: 'The due date on this task arrived.', brief: 'Morning briefing is on.',
    budget: 'Your token budget reached an alert threshold.', hook: 'An incoming webhook sent this.',
    mail: 'New unread mail matched your inbox.', gh: 'New GitHub notification.', ln: 'Updates from this connection are on.',
    follow: 'Your follow-up date arrived.', ev: 'Calendar event alert.',
  }
  const reason = n.reason || (n.rule ? 'A saved rule ran.' : key && Object.hasOwn(reasons, key) ? reasons[key] :
    n.kind === 'focus' ? 'Your timer ended.' : n.own ? 'A reminder or alert you set.' : 'No trigger details were saved.')
  return `${n.source} · ${reason}${n.woken ? ' Your snooze ended.' : ''}`
}

const RANK: Record<Priority, number> = { urgent: 3, high: 2, normal: 1, low: 0 }

export interface NotifGroup {
  source: string
  items: Notif[]
  top: Priority
  latest: number
  unread: number
}

export const isActive = (n: Notif, now: number) => !n.dismissedAt && !(n.snoozedUntil && n.snoozedUntil > now)

export function groupNotifs(list: Notif[], now: number): NotifGroup[] {
  const groups = new Map<string, NotifGroup>()
  for (const n of list) {
    if (!isActive(n, now)) continue
    let g = groups.get(n.source)
    if (!g) {
      g = { source: n.source, items: [], top: 'low', latest: 0, unread: 0 }
      groups.set(n.source, g)
    }
    g.items.push(n)
    if (RANK[n.priority] > RANK[g.top]) g.top = n.priority
    g.latest = Math.max(g.latest, n.ts)
    if (!n.read) g.unread++
  }
  for (const g of groups.values()) g.items.sort((a, b) => RANK[b.priority] - RANK[a.priority] || b.ts - a.ts)
  return [...groups.values()].sort((a, b) => RANK[b.top] - RANK[a.top] || b.latest - a.latest)
}

export const HISTORY_LIMIT = 400

const clip = (s: unknown, max: number) =>
  typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max) : ''

export const safeUrl = (u: unknown): string | undefined => {
  if (typeof u !== 'string') return undefined
  try {
    const x = new URL(u)
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : undefined
  } catch {
    return undefined
  }
}

const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent']
const KINDS = ['info', 'deadline', 'event', 'mail', 'code', 'money', 'focus', 'success', 'warning', 'weather'] as const

/**
 * The only door from the webhook into the app. It copies known text fields and nothing else,
 * so a payload can never carry an action, a command or a deck change.
 */
export function parseWebhook(body: unknown): NewNotif | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send a JSON object.' }
  const b = body as Record<string, unknown>
  const title = clip(b.title, 140)
  if (!title) return { error: 'A "title" is required.' }
  const priority = PRIORITIES.includes(b.priority as Priority) ? (b.priority as Priority) : 'normal'
  const kind = (KINDS as readonly unknown[]).includes(b.kind) ? (b.kind as (typeof KINDS)[number]) : 'info'
  const source = clip(b.source, 40) || 'Webhook'
  const key = clip(b.key, 80)
  return {
    title, body: clip(b.body, 600) || undefined, priority, kind, source,
    url: safeUrl(b.url), dedupeKey: key ? `hook:${source}:${key}` : undefined,
  }
}
