import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { BUDDIES } from '../src/buddies/list'
import { pick } from '../src/buddies/lines'
import { ALERTS, alertIn, alertOf, carrierOf, REST, wordsFor } from '../src/buddies/who'
import type { Notif } from '../src/core/types'

const n = (x: Partial<Notif>): Notif => ({ id: 'a', ts: 0, read: false, title: 'x', source: 'Test', kind: 'info', priority: 'normal', ...x })
const [a, b, c, d] = BUDDIES.map((x) => x.id) as [any, any, any, any]
const base = { buddy: { on: true, id: a, size: 1, x: 0 }, sources: {} }

describe('who brings what', () => {
  it('knows each kind by its own example', () => { for (const x of ALERTS) expect(alertOf(n(x.sample))).toBe(x.id); expect(alertOf(n({}))).toBe(REST) })
  it('tells a build from other GitHub news', () => {
    expect(alertOf(n({ source: 'GitHub', kind: 'code', title: 'CI workflow run failed', body: 'me/boat · ci activity' }))).toBe('builds')
    expect(alertOf(n({ source: 'GitHub', kind: 'code', title: 'Failed tests are back', body: 'me/boat · review requested' }))).toBe('code')
  })
  it('goes from the source to the kind to the default to the main buddy', () => {
    expect(carrierOf(base, 'mail', 'Inbox')).toBe(a)
    expect(carrierOf({ ...base, carriers: { rest: b } }, 'mail', 'Inbox')).toBe(b)
    expect(carrierOf({ ...base, carriers: { rest: b, mail: c } }, 'mail', 'Inbox')).toBe(c)
    expect(carrierOf({ ...base, carriers: { rest: b, mail: c }, sources: { Inbox: { buddy: d } } }, 'mail', 'Inbox')).toBe(d)
  })
  it('passes over a buddy that is not on the list any more', () => { expect(carrierOf({ ...base, carriers: { rest: b, mail: 'gone' as any } }, 'mail')).toBe(b); expect(carrierOf({ ...base, buddy: { ...base.buddy, id: 'gone' as any } }, 'mail')).toBe(a) })
  it('takes every buddy there is, each with words and a picture', () => {
    for (const x of BUDDIES) {
      expect(carrierOf({ ...base, carriers: { builds: x.id } }, 'builds')).toBe(x.id)
      expect(existsSync(`public/buddies/${x.id}.webp`)).toBe(true)
      for (const s of ALERTS) { const w = wordsFor(n(s.sample), [], 0); if (w) expect(pick(x.id, w.situation, w.values)?.text, `${x.id} ${s.id}`).toBeTruthy() }
    }
  })
  it('sends weather remarks to the weather buddy, and small talk to nobody else', () => { expect(alertIn('rainSoon')).toBe('weather'); expect(alertIn('overdue', { kind: 'task', id: '1' })).toBe('tasks'); expect(alertIn('helloMorning')).toBeNull() })
  it('says when a deadline is, and nothing it would have to guess', () => {
    const due = n({ kind: 'deadline', about: { kind: 'deadline', id: 'q' } })
    expect(wordsFor(due, [{ id: 'q', title: 'Essay', at: 3600e3 } as any], 0)).toMatchObject({ situation: 'deadlineNear', values: { title: 'Essay', left: '1 hour' } })
    expect(wordsFor(due, [], 0)).toBeNull(); expect(wordsFor(n({ title: 'Hello' }), [], 0)).toBeNull()
  })
})
