import { FEET, freeSpans, type Box } from '../buddies/space'
import { boxes, pieces } from '../buddies/page'
import type { Ledge } from './move'

/** Where the crew can stand on this page: the floor, and the top edge of every widget, wherever there is nothing to read or press behind it. */
export function ledgesOf(o: { width: number; ground: number; size: number }): Ledge[] {
  const { width, ground, size } = o, half = size / 2, out: Ledge[] = []
  const bar = document.querySelector('.top')?.getBoundingClientRect(), under = bar && bar.bottom > 0 ? bar.bottom : 0
  const cards = [...document.querySelectorAll<HTMLElement>('.stage [data-item]')].map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > size && r.bottom > 0 && r.top < innerHeight)
  const things: Box[] = pieces({ left: 0, right: width, top: 0, bottom: innerHeight })
  for (const guide of document.querySelectorAll('.overview, .guide')) things.push(guide.getBoundingClientRect())
  if (bar && under) things.push({ left: 0, right: width, top: -99, bottom: under })
  const me = document.querySelector('.buddy')?.getBoundingClientRect()
  if (me?.width) things.push({ left: me.left + me.width * 0.18, right: me.right - me.width * 0.18, top: me.top + me.height * 0.2, bottom: me.bottom })
  const add = (id: string, y: number, from: number, to: number, all: Box[]) => {
    for (const [i, [a, b]] of freeSpans(width, size, y - size * FEET, all, 2, { left: 0.24, right: 0.76, top: 0.2, bottom: FEET - 0.02 }).entries()) {
      const x0 = Math.max(a + half, from + size * 0.3), x1 = Math.min(b + half, to - size * 0.3)
      if (x1 - x0 > 6) out.push({ id: i ? `${id}~${i}` : id, x0, x1, y,
        ...(id !== 'bar' && id !== 'deck' && { edges: [from + size * 0.3, to - size * 0.3] }) })
    }
  }
  add('deck', ground, 0, width, [...things, ...(cards.length ? [] : boxes())])
  // The bar at the top is something to hang from. The feet are where they would be with the hands on its edge.
  if (under) { const n = out.length; add('bar', under + size * (FEET - 0.1), 0, width, things.filter((b) => b.bottom > under + 2)); for (const l of out.slice(n)) l.hang = true }
  for (const { el, r } of cards) if (r.top > under + size * 0.5 && r.top < ground - size * 0.4) add(el.dataset.item!, r.top + 2, r.left, r.right, things)
  return out
}
/** The same ledge on the newest list, or what is left of it at this spot. */
export const again = (l: Ledge | null, all: Ledge[], x: number) => { if (!l) return null; const id = l.id.split('~')[0]; return all.filter((n) => n.id.split('~')[0] === id).sort((a, b) => gap(a, x) - gap(b, x))[0] ?? null }
const gap = (l: Ledge, x: number) => Math.max(l.x0 - x, x - l.x1, 0)
export const closest = (all: Ledge[], x: number, y: number) => all.reduce<Ledge | null>((best, l) => { const d = (n: Ledge) => gap(n, x) + Math.abs(n.y - y); return !best || d(l) < d(best) ? l : best }, null)
