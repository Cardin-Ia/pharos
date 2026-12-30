import type { NewNotif } from '../core/types'
import { fresh, land, useNotifs } from '../store/notifs'
import { transact } from '../store/persist'

const BURST = 4
/**
 * Puts a signal on the list for each item that was not there last time. The first look after connecting an account
 * only takes stock, so it does not set off a flood. A burst becomes a few signals and one that sums up the rest.
 * What counts as seen is saved together with the signals, so nothing can be marked as seen and then lost.
 */
export async function deliver<T extends { id: string; title: string; of?: string }>(name: string, items: T[], one: (x: T) => NewNotif, rest: (more: T[]) => NewNotif): Promise<void> {
  const known = useNotifs.getState().seen[name]
  if (known && items.every((i) => known.includes(i.id))) return
  await transact([useNotifs], (s) => {
    const old = s.seen[name]
    const had = new Set(old)
    const news = old ? items.filter((i) => !had.has(i.id)) : []
    // A grade that comes back to where it was is news again.
    const moving = items.flatMap((i) => i.of ?? [])
    const few = news.length > BURST + 1 ? news.slice(0, BURST) : news
    let next: Pick<typeof s, 'list' | 'sent'> = { list: s.list, sent: s.sent }
    for (const n of [...few.map(one), ...(few.length < news.length ? [rest(news.slice(few.length))] : [])]) next = land(next, fresh({ reason: name === 'mail' ? 'New unread mail matched your inbox.' : 'New updates from this connection.', ...n })) ?? next
    return [[{ ...next, seen: { ...s.seen, [name]: [...new Set([...items.map((i) => i.id), ...[...had].filter((h) => !moving.some((m) => h.startsWith(m)))])].slice(0, 1000) } }], null]
  })
}
export const listed = (x: { title: string }[]) => x.slice(0, 4).map((i) => i.title).join(', ') + (x.length > 4 ? ` and ${x.length - 4} more` : '')
