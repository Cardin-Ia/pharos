import { describe, expect, it, vi } from 'vitest'
import type { Notif } from '../src/core/types'

const n = (id: string, more: Partial<Notif> = {}) => ({ id, title: id, priority: 'urgent', kind: 'info', source: 'x', ts: 1, ...more }) as Notif

describe('cards on screen', () => {
  it('go away when their signal is dismissed, put off or gone, and stay otherwise', async () => {
    const { waiting } = await import('../src/ui/Beam')
    const cards = ['a', 'b', 'c', 'd'].map((id) => n(id))
    expect(waiting(cards, [n('a'), n('b', { dismissedAt: 5 }), n('c', { snoozedUntil: 9 })]).map((x) => x.id)).toEqual(['a'])
  })
})

describe('the frame clock', () => {
  it('counts drawn time only, never runs backwards and skips frames on fast screens', async () => {
    let now = 0
    let next: ((t: number) => void) | null = null
    let changed = () => {}
    const doc = { hidden: false, addEventListener: (_: string, f: () => void) => { changed = f }, removeEventListener: () => {} }
    vi.stubGlobal('document', doc)
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { next = f; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { next = null })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const { pace } = await import('../src/backgrounds/pace')
    const seen: number[] = []
    const stop = pace((s) => { seen.push(s) })
    const run = (ms: number, hz: number) => { for (const end = now + ms; now < end;) { now += 1000 / hz; const f = next; next = null; f?.(now) } }
    run(1000, 120)
    expect(seen.length).toBeGreaterThan(55); expect(seen.length).toBeLessThan(65)
    const before = seen.at(-1)!
    doc.hidden = true; changed(); now += 60_000
    doc.hidden = false; changed(); run(100, 60)
    expect(seen.at(-1)! - before).toBeLessThan(0.2)
    expect(seen.every((s, i) => !i || s >= seen[i - 1]!)).toBe(true)
    stop(); vi.unstubAllGlobals(); vi.restoreAllMocks()
  })
})
