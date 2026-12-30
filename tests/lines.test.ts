import { describe, expect, it } from 'vitest'
import { fill, LINES, pick, REMEMBER, SITUATIONS, usable, type Said, type Situation, type Values } from '../src/buddies/lines'
import type { BuddyId } from '../src/store/settings'

const WHO: BuddyId[] = ['wick', 'gus', 'pinch', 'bob', 'wisp']
const ALL: Values = { title: 'Essay', left: '3 hours', time: '5 PM', name: 'Sam', n: 4 }
/** What a line has to say, or it would leave out the news itself. */
const MUST: Partial<Record<Situation, RegExp>> = { deadlineNear: /\{title\}/, overdue: /\{title\}/, eventSoon: /\{title\}/, reminderRang: /\{title\}/, buildFailed: /\{title\}/, buildFixed: /\{title\}/, newMail: /\{title\}/, rainSoon: /\{time\}/, snowSoon: /\{time\}/, longFocus: /\{n\}/, streakKept: /\{n\}/, streakAtRisk: /\{n\}/ }
let seed = 7
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

describe('what buddies say', () => {
  it('has at least five ways to say everything, for each of them', () => {
    for (const b of WHO) for (const s of SITUATIONS) expect(LINES[b][s].length, `${b} ${s}`).toBeGreaterThanOrEqual(5)
  })
  it('is short, plain and never shouts', () => {
    for (const b of WHO) for (const s of SITUATIONS) for (const l of LINES[b][s]) {
      expect(l.length, l).toBeLessThanOrEqual(80)
      expect(l, l).not.toMatch(/[\u2013\u2014]|!!|\?\?|\.\.\./)
      expect((l.match(/!/g) ?? []).length, l).toBeLessThanOrEqual(2)
      expect(l.replace(/\{(title|left|time|name|n)\}/g, ''), l).not.toMatch(/[{}]/)
    }
    const loud = (b: BuddyId) => SITUATIONS.flatMap((s) => LINES[b][s]).filter((l) => l.includes('!')).length
    expect(Math.max(loud('wick'), loud('pinch'), loud('bob'))).toBeLessThan(10)
  })
  it('gives each of them words of their own', () => {
    const lines = WHO.flatMap((b) => SITUATIONS.flatMap((s) => LINES[b][s]))
    expect(new Set(lines).size).toBe(lines.length)
  })
  it('always says what the news is', () => {
    for (const b of WHO) for (const [s, must] of Object.entries(MUST)) for (const l of LINES[b][s as Situation]) expect(l, `${b} ${s}`).toMatch(must)
  })
  it('never needs a name, a length or a title to greet or to cheer', () => {
    for (const b of WHO) for (const s of ['helloMorning', 'helloNight', 'back', 'poked', 'pokedLots', 'ignored', 'dragged', 'dropped', 'taskDone', 'allDone', 'newSong', 'focusStarted', 'focusEnded', 'breakOver', 'snow', 'veryHot', 'veryCold', 'lateNight', 'weekend', 'nothingDue', 'briefing', 'wrapUp'] as const) expect(usable(b, s).length, `${b} ${s}`).toBeGreaterThanOrEqual(3)
  })
})

describe('picking a line', () => {
  it('never says the same thing twice in a row, and leaves out the last few', () => {
    for (const b of WHO) for (const s of SITUATIONS) {
      let said: Said = {}
      const heard: string[] = []
      for (let i = 0; i < 60; i++) { const p = pick(b, s, ALL, said, rand)!; expect(p.text).not.toBe(heard.at(-1)); heard.push(p.text); said = p.said }
      // All of them come round before any comes back.
      const n = usable(b, s, ALL).length
      expect(new Set(heard.slice(0, n)).size, `${b} ${s}`).toBe(n)
      expect(said[b]!.length).toBeLessThanOrEqual(REMEMBER)
    }
  })
  it('remembers for each buddy apart', () => {
    const p = pick('wick', 'poked', {}, {}, () => 0)!
    expect(pick('gus', 'poked', {}, p.said, () => 0)!.said.wick).toEqual(p.said.wick)
  })
  it('leaves out a line whose value is missing', () => {
    for (const b of WHO) for (const s of SITUATIONS) for (let i = 0; i < 20; i++) { const p = pick(b, s, { title: '  ', n: NaN }, {}, rand); if (p) expect(p.text).not.toMatch(/[{}]|NaN|undefined/) }
    expect(pick('wick', 'deadlineNear', { title: 'Essay' }, {})).toBeNull()
    expect(pick('wick', 'reminderRang', {}, {})).toBeNull()
  })
  it('takes any number from the dice, also one', () => { for (const r of [0, 0.5, 0.999999, 1]) expect(pick('bob', 'poked', {}, {}, () => r)!.text).toBeTruthy() })
  it('fills in values the way a person would write them', () => {
    expect(fill('{n} days in a row.', { n: 1 })).toBe('1 day in a row.')
    expect(fill('{n} days in a row.', { n: 12 })).toBe('12 days in a row.')
    expect(fill('It is time: {title}.', { title: 'Done yet?' })).toBe('It is time: Done yet?')
    const long = fill('{title}.', { title: 'x'.repeat(200) })
    expect(long.length).toBe(60); expect(long.endsWith('…')).toBe(true)
    // A title is text and never a pattern.
    expect(fill('{title}. {left}', { title: '$& {left} $1', left: '1 hour' })).toBe('$& {left} $1. 1 hour')
  })
})
