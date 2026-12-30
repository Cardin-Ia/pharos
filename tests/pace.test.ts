import { afterEach, beforeEach, expect, test, vi } from 'vitest'

let now = 0
let next: ((t: number) => void) | null = null
beforeEach(() => {
  vi.resetModules(); now = 0; next = null
  vi.stubGlobal('performance', { now: () => now })
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { next = f; return 1 })
  vi.stubGlobal('cancelAnimationFrame', () => { next = null })
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} })
})
afterEach(() => vi.unstubAllGlobals())

/** Runs for so many milliseconds on a computer that needs `cost` for every picture. Gives the share of time spent drawing. */
async function on(cost: number, ms: number) {
  const { pace, sharp } = await import('../src/backgrounds/pace')
  let drawn = 0, busy = 0
  const stop = pace(() => { drawn++; busy = cost }, () => {})
  while (now < ms) { now += Math.max(16.7, busy); busy = 0; const f = next!; next = null; f(now) }
  stop()
  return { drawn, share: (drawn * cost) / now, sharp: sharp.now }
}

test('a computer that needs a second for each picture keeps half its time for everything else, and gets fewer pixels', async () => {
  const slow = await on(1000, 30_000)
  expect(slow.drawn).toBeGreaterThan(5)
  expect(slow.share).toBeLessThan(0.6)
  expect(slow.sharp).toBeLessThan(1)
})
test('a fast one is drawn at full speed and full sharpness', async () => {
  const fast = await on(5, 10_000)
  expect(fast.drawn).toBeGreaterThan(550)
  expect(fast.sharp).toBe(1)
})

test('a suspended tab does not lose quality when the clock jumps', async () => {
  const { pace, sharp } = await import('../src/backgrounds/pace')
  const stop = pace(() => {})
  for (let i = 0; i < 20; i++) { now += 80000; next!(now) }
  stop()
  expect(sharp.now).toBe(1)
})
