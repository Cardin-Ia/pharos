import { expect, it } from 'vitest'
import { cleanThings, EMPTY, heldToo } from '../src/core/things'

const board = (id: string) => ({ id, kind: 'board' as const, updatedAt: 1, columns: [{ id: 'todo', title: 'Ideas', tint: 2 }, { id: 'done', title: 'Out', tint: 0, done: true }], cards: [{ id: 'a', title: 'Logo', col: 'todo', note: 'Blue', tint: 3 }], at: { t1: 'done' } })
let n = 0
const uid = () => `new${++n}`

it('brings two boards back from a backup as they were, also with the same column ids', () => {
  const papers = [board('x'), board('y')]
  expect(cleanThings({ papers }, uid)).toEqual({ things: { papers }, lost: 0 })
})
it('leaves out what is not a card or a column', () => {
  const { things, lost } = cleanThings({ papers: [{ ...board('x'), columns: [{ id: 'a', title: '' }, { id: 'b', title: 'Ok', tint: 99 }], cards: [{ title: 5 }, { id: '<b>', title: 'Fine', col: '<i>' }], at: { t: 4, ok: 'b' } }] }, uid)
  expect(things.papers).toEqual([{ id: 'x', kind: 'board', updatedAt: 1, columns: [{ id: 'b', title: 'Ok', tint: 0 }], cards: [{ id: expect.stringMatching(/^new/), title: 'Fine', col: '' }], at: { ok: 'b' } }]); expect(lost).toBe(2)
})
it('gives a copied board a copy of its cards', () => { expect(heldToo({ ...EMPTY, papers: [board('x')] }, [['x', 'z']]).papers[1]).toEqual(board('z')) })
