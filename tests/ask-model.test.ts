import { describe, expect, it } from 'vitest'
import { clean, question, upcoming } from '../src/ask-model/content'

const now = +new Date('2026-12-15T10:00')
const answer = (v: unknown) => clean(JSON.stringify(v), now)
describe('suggestions are only data for the add preview', () => {
  it('builds exactly four kinds of capture and plain text', () => {
    expect(answer({ kind: 'text', text: '  A\nB' })).toEqual({ kind: 'text', text: 'A\nB' })
    expect(answer({ kind: 'task', title: 'Walk' })).toEqual({ kind: 'task', title: 'Walk' })
    expect(answer({ kind: 'task', title: 'Walk', minutes: 20 })).toEqual({ kind: 'task', title: 'Walk', due: now + 1200e3 })
    expect(answer({ kind: 'note', text: 'Two lines\nof text' })).toEqual({ kind: 'note', text: 'Two lines\nof text' })
    expect(answer({ kind: 'deadline', title: 'Paper', date: '2026-12-15T11:00' })).toEqual({ kind: 'deadline', title: 'Paper', at: now + 3600e3 })
    expect(answer({ kind: 'reminder', title: 'Move', minutes: 1 })).toEqual({ kind: 'reminder', title: 'Move', at: now + 60000, priority: 'normal' })
  })
  it('rejects extra fields, bad dates, actions, scripts and oversized content', () => {
    for (const v of [null, [], {}, { kind: 'button' }, { kind: 'timer', minutes: 1 }, { kind: 'command', text: 'run' },
      { kind: 'task', title: 'Go', command: 'x' }, { kind: 'deadline', title: 'Go', date: '2027-02-30T10:00' },
      { kind: 'reminder', title: 'Go', minutes: 0 }, { kind: 'task', title: 'Go', minutes: '2' },
      { kind: 'note', text: 'x'.repeat(1001) }, { kind: 'task', title: 'x'.repeat(161) },
      ...['', '  ', 'a\u202eb', '<img src=x>', 'javascript:alert(1)', '[x](url)', 'https://example.test', 'x'.repeat(2001)].map((text) => ({ kind: 'text', text }))]) {
      expect(() => answer(v)).toThrow(/format/)
    }
    expect(() => clean('run this')).toThrow(/format/)
    expect(() => clean('{"kind":"text","text":"ok","__proto__":{}}')).toThrow(/format/)
  })
  it('takes only upcoming titles and dates and refuses private text', () => {
    const due = now + 3600e3
    const t = { title: 'Essay', done: false, due, notes: 'secret' }
    const e = { title: 'Lesson', start: due, allDay: true, location: 'private', url: 'secret' }
    const data = { tasks: [t, { ...t, done: true }, { ...t, due: undefined }, { ...t, due: now - 1 }, { ...t, due: +new Date('2026-12-29T10:00') }],
      events: [e, { ...e, title: 'See example.org' }], deadlines: [{ title: 'Review', at: due + 60e3 }, { title: 'token=hidden', at: due }],
      notes: ['Never'], commands: ['Never'], notifications: ['Never'] }
    expect(upcoming(data, now)).toEqual([{ kind: 'event', title: 'Lesson', date: '2026-12-15' }, { kind: 'task', title: 'Essay', date: '2026-12-15T11:00' }, { kind: 'deadline', title: 'Review', date: '2026-12-15T11:01' }])
    for (const q of ['{{token}}', 'Go to https://example.test', 'a@b.test', 'Bearer abcdefgh', 'token=hidden', 'x'.repeat(1201)]) expect(() => question(q)).toThrow()
  })
})
