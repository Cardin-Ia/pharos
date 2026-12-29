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
}

export function inQuietHours(q: QuietHours, now: Date): boolean {
  if (!q.enabled || q.from === q.to) return false
  const m = now.getHours() * 60 + now.getMinutes()
  return q.from < q.to ? m >= q.from && m < q.to : m >= q.from || m < q.to
}

export const dndActive = (r: DeliveryRules, now: number) => r.dnd && (!r.dndUntil || r.dndUntil > now)

/** Held notifications still land in the list. They just arrive without motion, sound or a buddy. */
export function heldBy(n: Pick<Notif, 'priority'>, r: DeliveryRules, now: Date): 'dnd' | 'quiet' | undefined {
  if (n.priority === 'urgent' && r.urgentBreaksThrough) return undefined
  if (dndActive(r, now.getTime())) return 'dnd'
  if (inQuietHours(r.quiet, now)) return 'quiet'
  return undefined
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
