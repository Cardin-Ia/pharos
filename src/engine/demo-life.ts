import { dayKey, plusDays } from '../core/numbers'
import { EMPTY_LIFE } from '../core/life'
import { useLife } from '../store/life'
import { uid } from '../store/persist'

/** Made up, like all of the demo. */
export function seedLife() {
  const now = Date.now()
  const day = (n: number) => dayKey(plusDays(now, n))
  const row = <T extends object>(l: T[]) => l.map((x) => ({ id: uid(), ...x }))
  // Early in the morning the two sessions would not have happened yet, so they go by the time it is now.
  const at = (hoursAgo: number) => now - hoursAgo * 3600e3
  const past = (n: number, make: (i: number) => any) => Object.fromEntries(Array.from({ length: n }, (_, i) => [day(-i - 1), make(i)]))
  useLife.setState({
    ...EMPTY_LIFE,
    projects: [
      { id: uid(), title: 'Thesis', tint: 1, due: day(28), note: 'Forty pages, and a figure that explains itself.', createdAt: now, steps: [{ id: 'a', title: 'Outline', done: true }, { id: 'b', title: 'Collect the data', done: true }, { id: 'c', title: 'First draft', done: false, needs: ['b'] }, { id: 'd', title: 'Feedback from the lab', done: false, needs: ['c'] }, { id: 'e', title: 'Hand it in', done: false, needs: ['d'] }] },
      { id: uid(), title: 'New flat', tint: 2, due: day(12), createdAt: now, steps: [{ id: 'a', title: 'Sign the lease', done: true }, { id: 'b', title: 'Book a van', done: false }, { id: 'c', title: 'Pack the books', done: false, needs: ['b'] }] },
      { id: uid(), title: 'Sail repair', tint: 3, createdAt: now, steps: [{ id: 'a', title: 'Order thread', done: true }, { id: 'b', title: 'Stitch the seam', done: true }] },
    ],
    tracks: row([{ title: 'Compilers project', from: at(2.9), to: at(1.4), tint: 1 }, { title: 'Reading', from: at(1.2), to: at(0.4), tint: 2 }, { title: 'Compilers project', from: plusDays(now, -1) + 36000e3, to: plusDays(now, -1) + 45000e3, tint: 1 }, { title: 'Side project', from: plusDays(now, -1) + 50400e3, to: plusDays(now, -1) + 57000e3, tint: 3 }]),
    wheel: row([{ title: 'Noodles' }, { title: 'Pizza' }, { title: 'Soup' }, { title: 'Curry' }, { title: 'Leftovers' }]),
    snippets: row([{ title: 'Undo the last commit', text: 'git reset --soft HEAD~1', tint: 1 }, { title: 'Polite reminder', text: 'Hi, just checking in on this. No rush, whenever you have a moment.', tint: 4 }, { title: 'Who is on this port', text: 'lsof -i :4173', tint: 2 }]),
    meals: row([{ title: 'Porridge', day: day(0), at: 'breakfast' as const }, { title: 'Lentil soup', day: day(0), at: 'lunch' as const }, { title: 'Pasta', day: day(1), at: 'dinner' as const }]),
    subs: row([{ title: 'Music', price: 10.99, every: 'month' as const, next: day(2), tint: 1 }, { title: 'Cloud storage', price: 29.99, every: 'year' as const, next: day(40), tint: 2 }, { title: 'Climbing gym', price: 42, every: 'month' as const, next: day(11), tint: 3 }, { title: 'Newspaper', price: 4.5, every: 'week' as const, next: day(5), tint: 4 }]),
    money: row([{ title: 'Tutoring', day: day(-3), amount: 640, kind: 'In' }, { title: 'Rent', day: day(-2), amount: -410, kind: 'Home' }, { title: 'Groceries', day: day(-1), amount: -58.2, kind: 'Food' }, { title: 'Train', day: day(-4), amount: -31, kind: 'Travel' }, { title: 'Tutoring', day: day(-33), amount: 560, kind: 'In' }, { title: 'Rent', day: day(-32), amount: -410, kind: 'Home' }, { title: 'Tutoring', day: day(-64), amount: 480, kind: 'In' }, { title: 'Rent', day: day(-62), amount: -445, kind: 'Home' }]),
    books: row([{ title: 'The Keeper of Tides', by: 'I. Marlow', state: 'now' as const, page: 142, pages: 318, tint: 1 }, { title: 'Small Boats', by: 'R. Aldane', state: 'want' as const, tint: 2 }, { title: 'Maps of Fog', by: 'T. Osei', state: 'want' as const, tint: 4 }, { title: 'A Room of Glass', by: 'N. Varga', state: 'want' as const, tint: 5 }, { title: 'Salt and Signal', by: 'P. Lindqvist', state: 'done' as const, stars: 4, tint: 3 }]),
    backlog: row([{ title: 'Harbor Lights', kind: 'movie' as const, state: 'want' as const, tint: 1 }, { title: 'Deep Field', kind: 'show' as const, state: 'now' as const, tint: 4 }, { title: 'Lantern Quest', kind: 'game' as const, state: 'want' as const, tint: 2 }, { title: 'Paper Moons', kind: 'game' as const, state: 'done' as const, stars: 5, tint: 3 }]),
    parcels: row([{ title: 'New keyboard', carrier: 'ups' as const, number: '1Z999AA10123456784', state: 'moving' as const, eta: day(1) }, { title: 'Sail thread', carrier: 'dhl' as const, number: '1234567890', state: 'ordered' as const, eta: day(4) }]),
    milestones: row([{ title: 'Hand in the thesis', day: day(28), tint: 1 }, { title: 'First pull request merged', day: day(-12), tint: 2, note: 'In a project other people use.' }, { title: 'Ran ten kilometres', day: day(-40), tint: 3 }, { title: 'Moved to the coast', day: day(-210), tint: 5 }]),
    moods: past(24, (i) => ({ n: [4, 3, 5, 4, 2, 4, 3, 5, 4, 1, 3, 4][i % 12] })),
    sleeps: past(6, (i) => ({ from: (1380 + [10, 45, -20, 80, 25, 0][i]!) % 1440, to: 420 + [15, 0, 40, -30, 20, 5][i]! })),
    journal: { [day(-1)]: 'Sailed out before breakfast. The fog lifted right when we turned back.', [day(-2)]: 'A slow day, and a good one.', [day(-5)]: 'Finished the parser.' },
  })
}
