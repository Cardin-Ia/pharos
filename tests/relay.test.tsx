// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Notif } from '../src/core/types'
import { useTalk } from '../src/buddies/useTalk'

const body = { chat() {}, show: () => false, done() {}, play() {}, live() {} }
const card = { current: null }
const seen: string[] = []
let talk: ReturnType<typeof useTalk>
let draw: (top?: Notif) => void, stop: () => void
function Stand({ top }: { top?: Notif }) { talk = useTalk('wick', card, top, body); const t = top ? `card ${top.id}` : talk.words?.text ?? ''; if (t && t !== seen.at(-1)) seen.push(t); return null }
beforeEach(() => { vi.useFakeTimers(); seen.length = 0; const r = createRoot(document.createElement('div')); draw = (top) => r.render(<Stand top={top} />); stop = () => r.unmount(); draw() })
afterEach(async () => { await wait(20_000); stop(); await wait(100); vi.useRealTimers() })
const breathe = setImmediate
/** React draws between two timers, on a clock that is not the pretend one. */
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 100) { await vi.advanceTimersByTimeAsync(100); await new Promise((r) => breathe(r)) } }
const card1 = { id: 'one', title: 'Welcome', priority: 'high' } as Notif

it('says a line of a rule even when something else is said in the same moment', async () => {
  await wait(50)
  talk.relay('The kettle is on'); talk.react('poked')
  await wait(30_000)
  expect(seen).toContain('The kettle is on')
})
it('keeps every line that came while a signal was up', async () => {
  draw(card1); await wait(50)
  talk.relay('First'); talk.relay('Second')
  await wait(500); expect(seen).not.toContain('First')
  draw(); await wait(20_000)
  expect(seen.filter((x) => x === 'First' || x === 'Second')).toEqual(['First', 'Second'])
})
it('says it again when a signal came right on top of it, or the buddy was put away', async () => {
  await wait(50)
  talk.relay('Again'); draw(card1); await wait(50); draw(); await wait(300)
  expect(seen.at(-1)).toBe('Again')
  stop(); await wait(50)
  const r = createRoot(document.createElement('div')); stop = () => r.unmount(); seen.length = 0; r.render(<Stand />); await wait(300)
  expect(seen).toContain('Again')
})
it('gives the time to read once the words are there, however long the card before them takes to leave', async () => {
  const el = document.createElement('div'); (card as { current: HTMLElement | null }).current = el
  try {
    await wait(50); talk.relay('Slow machine'); await wait(9000)
    expect(talk.words?.text).toBe('Slow machine')
    el.innerHTML = '<div class="says"><p>Slow machine</p></div>'; await wait(3000)
    expect(talk.words?.text).toBe('Slow machine')
    await wait(3000); expect(talk.words).toBe(null)
  } finally { card.current = null }
})
