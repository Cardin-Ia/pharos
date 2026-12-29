import { expect, it } from 'vitest'
import { freshOf, makeCopy, readCopy, withCopy, type Copy } from '../src/phone/copy'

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
it('says what is cut and what stays behind, by name', async () => {
  const none: Copy = { tasks: [], deadlines: [], reminders: [], notes: [] }
  const long = await makeCopy({ ...none, notes: [{ id: 'n', text: 'a'.repeat(5000), updatedAt: 1, tint: 0 }], reminders: [{ id: 'r', title: 'Pills', at: now + 1, priority: 'high', repeat: { every: 'day', n: 1 } }] }, now)
  expect(long).toMatchObject({ sent: 1, left: 0, out: [], cut: ['a'.repeat(60)], repeats: 1 })
  expect((await readCopy(hash(long.url), now))!.notes[0]!.text.length).toBe(4000)
  // Letters that pack well fit in the picture, and still have to be few enough to be read again.
  const many = await makeCopy({ ...none, notes: Array.from({ length: 90 }, (_, i) => ({ id: `n${i}`, text: 'b'.repeat(4000), updatedAt: 1, tint: 0 })) }, now)
  expect(many.sent).toBeGreaterThan(0)
  expect(many.out.length).toBe(90 - many.sent)
  expect((await readCopy(hash(many.url), now))!.notes).toHaveLength(many.sent)
})
it('counts only what was not there yet', async () => {
  const c = await makeCopy(mine(3), now)
  const got = (await readCopy(hash(c.url), now))!
  const first = freshOf(mine(1), got)
  expect([first.tasks.length, first.deadlines.length, first.reminders.length, first.notes.length]).toEqual([1, 0, 0, 0])
  const after = { ...mine(1), ...withCopy(mine(1), got) }
  expect(Object.values(freshOf(after, got)).flat()).toEqual([])
})
it('takes a reminder that goes by something along with it, and leaves it out when that is done or stays behind', async () => {
  const by = (id: string, kind: 'task' | 'deadline', of: string) => ({ id, title: 'Before', at: now + 1000, priority: 'high' as const, before: { kind, id: of, ms: day - 1000 } })
  const c: Copy = {
    tasks: [{ id: 'open', title: 'Essay', done: false, createdAt: 1, due: now + day }, { id: 'done', title: 'Bins', done: true, createdAt: 1, due: now + day }], notes: [],
    deadlines: [{ id: 'exam', title: 'Exam', at: now + day, createdAt: 1 }, { id: 'in', title: 'Handed in', at: now + day, doneAt: 5, createdAt: 1 }],
    reminders: [by('a', 'task', 'open'), by('b', 'task', 'done'), by('c', 'deadline', 'exam'), by('d', 'deadline', 'in'), by('e', 'task', 'gone')],
  }
  const got = (await readCopy(hash((await makeCopy(c, now)).url), now))!
  expect(got.reminders).toEqual([c.reminders[0], c.reminders[2]])
  // On the phone the exam has moved and the essay is done, so its reminder goes by that.
  const here = { tasks: [{ ...c.tasks[0]!, done: true }], deadlines: [{ ...c.deadlines[0]!, at: now + 3 * day }], reminders: [], notes: [] }
  expect(freshOf(here, got, now).reminders).toEqual([{ ...c.reminders[2], at: now + 2 * day + 1000 }])
  // Nothing that would ring at once, for something that has been brought forward.
  expect(freshOf({ ...here, deadlines: [{ ...c.deadlines[0]!, at: now + 1000 }] }, got, now).reminders).toEqual([])
  // Each cut still holds what its reminders go by.
  const many = await makeCopy({ ...c, tasks: Array.from({ length: 200 }, (_, i) => ({ id: `t${i}-${(i * 7919).toString(36)}`, title: `Number ${(i * 104729).toString(36)}`, done: false, createdAt: 1, due: now + day })), reminders: Array.from({ length: 200 }, (_, i) => by(`r${i}`, 'task', `t${i}-${(i * 7919).toString(36)}`)) }, now)
  expect(many.left).toBeGreaterThan(0)
  const part = (await readCopy(hash(many.url), now))!
  expect(part.tasks.length + part.deadlines.length + part.reminders.length).toBe(many.sent)
})
it('takes a day along as a day', async () => {
  const zone = process.env.TZ
  try {
    process.env.TZ = 'Europe/Brussels'
    const c = await makeCopy({ tasks: [{ id: 't', title: 'Pack', done: false, createdAt: 1, due: new Date(2030, 0, 5).getTime(), dueDay: true }], deadlines: [], reminders: [], notes: [] }, now)
    process.env.TZ = 'America/Los_Angeles'
    expect((await readCopy(hash(c.url), now))!.tasks[0]).toMatchObject({ due: new Date(2030, 0, 5).getTime(), dueDay: true })
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone }
})
