import { expect, it } from 'vitest'
import { makeCopy, readCopy, withCopy, type Copy } from '../src/phone/copy'

const now = 1_800_000_000_000
const day = 86400e3
const mine = (n: number): Copy => ({
  tasks: Array.from({ length: n }, (_, i) => ({ id: `t${i}-${(i * 7919).toString(36)}`, title: `Task number ${i} about ${(i * 104729).toString(36)}`, done: i === 1, createdAt: 1, ...(i === 0 && { due: now + day, dueDay: true }) })),
  deadlines: [{ id: 'd', title: 'Essay', at: now + day, createdAt: 1 }, { id: 'old', title: 'Past', at: now - day, createdAt: 1 }],
  reminders: [{ id: 'r', title: 'Call home', at: now + 1000, priority: 'high' }], notes: [{ id: 'n', text: 'Zoë\nroom 4', updatedAt: 1, tint: 3 }],
})
const hash = (u: string) => u.slice(u.indexOf('#'))

it('carries what is open in an address, and adds only what is not there', async () => {
  const c = await makeCopy(mine(3), now)
  expect(c).toMatchObject({ sent: 5, left: 0 })
  expect(new URL(c.url).search).toBe('')
  const got = (await readCopy(hash(c.url), now))!
  expect(got.tasks.map((t) => t.title)).toEqual([mine(3).tasks[0]!.title, mine(3).tasks[2]!.title])
  expect(got.tasks[0]).toMatchObject({ due: now + day, dueDay: true, done: false })
  expect(got.notes[0]!.text).toBe('Zoë\nroom 4')
  const have = { ...mine(1), notes: [{ id: 'n', text: 'Mine', updatedAt: 2, tint: 1 }] }
  const next = withCopy(have, got)
  expect(next.notes).toEqual(have.notes)
  expect(next.tasks!.map((t) => t.id)).toEqual([mine(3).tasks[0]!.id, mine(3).tasks[2]!.id])
  expect(next.deadlines!.map((d) => d.id)).toEqual(['old', 'd'])
})
it('stays small enough for a camera and says what did not fit', async () => {
  const c = await makeCopy(mine(300), now)
  expect(c.url.length).toBeLessThanOrEqual(1500)
  expect(c.sent).toBeGreaterThan(20)
  expect(c.sent + c.left).toBe(299 + 1 + 1 + 1)
})
it('reads nothing it does not know, whoever made the address', async () => {
  for (const bad of ['', '#copy=', '#copy=!!', '#copy=AAAA', '#copy=' + 'a'.repeat(5000)]) expect(await readCopy(bad)).toBeNull()
  const pack = async (x: unknown) => { const b = new Uint8Array(await new Response(new Blob([JSON.stringify(x)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return '#copy=' + Buffer.from(b).toString('base64url') }
  const got = (await readCopy(await pack([['t', 'x', 'Fine', 'soon'], ['c', 'y', 'rm -rf'], ['t', '<b>', 'No'], ['d', 'z', 'No date'], 5, null, ['t', 'w', { steps: [] }]]), now))!
  expect(got).toEqual({ tasks: [{ id: 'x', title: 'Fine', done: false, createdAt: now }], deadlines: [], reminders: [], notes: [] })
  // A few letters that unpack into a great deal are refused.
  expect(await readCopy(await pack([['n', 'x', 'a'.repeat(900_000)]]))).toBeNull()
})
