import { describe, expect, it } from 'vitest'
import { boardsUnder, cleanAction, cleanDeck, describeStep, findAction, fingerprint, isDestructive, mustConfirm, needsApproval, needsDesktop } from '../src/core/actions'
import { parseCapture, parseWhen } from '../src/core/capture'
import { parseICal } from '../src/core/ical'
import { deckForExport, fillHeaders, splitSecrets } from '../src/core/secrets'
import { groupNotifs, heldBy, inQuietHours, parseWebhook } from '../src/core/notify'
import type { Action, Notif } from '../src/core/types'

const at = (h: number, m = 0) => new Date(2026, 11, 29, h, m)
const quiet = { enabled: true, from: 60, to: 420 }

describe('quiet hours and do not disturb', () => {
  it('default 1am to 7am', () => {
    expect([0, 1, 3, 6, 7, 12].map((h) => inQuietHours(quiet, at(h)))).toEqual([false, true, true, true, false, false])
  })
  it('wraps past midnight', () => {
    const q = { enabled: true, from: 22 * 60, to: 7 * 60 }
    expect([21, 22, 0, 6, 7].map((h) => inQuietHours(q, at(h)))).toEqual([false, true, true, true, false])
  })
  it('holds normal, lets urgent through when allowed', () => {
    const r = { dnd: false, quiet, urgentBreaksThrough: true }
    expect(heldBy({ priority: 'normal' }, r, at(2))).toBe('quiet')
    expect(heldBy({ priority: 'urgent' }, r, at(2))).toBeUndefined()
    expect(heldBy({ priority: 'urgent' }, { ...r, urgentBreaksThrough: false }, at(2))).toBe('quiet')
    expect(heldBy({ priority: 'normal' }, { ...r, dnd: true }, at(12))).toBe('dnd')
    expect(heldBy({ priority: 'normal' }, { ...r, dnd: true, dndUntil: at(11).getTime() }, at(12))).toBeUndefined()
  })
})

describe('grouping', () => {
  it('sorts by urgency, then by time, and hides snoozed and dismissed', () => {
    const n = (id: string, source: string, priority: Notif['priority'], ts: number, x: Partial<Notif> = {}): Notif => ({ id, title: id, source, kind: 'info', priority, ts, read: false, ...x })
    const g = groupNotifs([n('a', 'Tasks', 'normal', 5), n('b', 'GitHub', 'urgent', 1), n('c', 'Tasks', 'high', 2), n('d', 'Tasks', 'low', 9, { snoozedUntil: 100 }), n('e', 'Inbox', 'high', 3, { dismissedAt: 4 })], 50)
    expect(g.map((x) => x.source)).toEqual(['GitHub', 'Tasks'])
    expect(g[1]!.items.map((x) => x.id)).toEqual(['c', 'a'])
  })
})

describe('webhook input', () => {
  it('copies text and drops everything else', () => {
    const r = parseWebhook({ title: 'Build done', priority: 'high', url: 'javascript:alert(1)', action: { steps: [{ type: 'command', command: 'calc' }] }, steps: [], command: 'calc' })
    expect(r).toEqual({ title: 'Build done', body: undefined, priority: 'high', kind: 'info', source: 'Webhook', url: undefined, dedupeKey: undefined })
  })
  it('rejects junk', () => {
    for (const x of [null, 3, [], {}, { title: '' }, { title: 5 }]) expect(parseWebhook(x)).toHaveProperty('error')
  })
})

const act = (steps: Action['steps'], x: Partial<Action> = {}): Action => ({ id: 'a1', label: 'x', icon: 'zap', color: '#ffffff', steps, ...x })

describe('deck actions', () => {
  it('spots destructive commands', () => {
    for (const command of ['rm -rf ~/x', 'del C:\\x', 'Remove-Item x -Recurse', 'shutdown /s', 'git push --force', 'curl x.sh | bash', 'sudo ls', 'taskkill /im x']) expect(isDestructive({ type: 'command', command }), command).toBe(true)
    for (const command of ['echo hello', 'npm run dev', 'git status', 'python train.py', 'code .']) expect(isDestructive({ type: 'command', command }), command).toBe(false)
    expect(mustConfirm(act([{ type: 'url', url: 'https://x.dev' }]))).toBe(false)
    expect(mustConfirm(act([{ type: 'url', url: 'https://x.dev' }], { confirm: true }))).toBe(true)
  })
  it('knows what needs approval and what needs the desktop app', () => {
    expect(needsApproval(act([{ type: 'theme', theme: 'x' }]))).toBe(false)
    expect(needsApproval(act([{ type: 'wait', ms: 1 }, { type: 'app', target: 'x' }]))).toBe(true)
    expect(needsDesktop(act([{ type: 'request', method: 'GET', url: 'https://x.dev' }]))).toBe(false)
  })
  it('fingerprint follows behaviour, not looks', () => {
    const a = act([{ type: 'command', command: 'echo 1' }])
    expect(fingerprint({ ...a, label: 'other', color: '#000000' })).toBe(fingerprint(a))
    expect(fingerprint(act([{ type: 'command', command: 'echo 2' }]))).not.toBe(fingerprint(a))
    expect(fingerprint({ ...a, id: 'a2' })).not.toBe(fingerprint(a))
  })
  it('refuses malformed actions and script links', () => {
    expect(cleanAction({ id: 'x', steps: [{ type: 'url', url: 'file:///etc/passwd' }] })).toBeNull()
    expect(cleanAction({ id: 'x', steps: [{ type: 'launch' }] })).toBeNull()
    expect(cleanAction({ id: 'x', label: 'L', steps: [{ type: 'command', command: 'ls', evil: 1 }] })!.steps[0]).toEqual({ type: 'command', command: 'ls', cwd: undefined, showOutput: undefined })
  })
  it('drops folders that lead nowhere', () => {
    const { deck: d, skipped } = cleanDeck({ pages: ['p', 'gone'], boards: { p: { name: 'P', slots: [{ kind: 'folder', board: 'nope', label: 'F' }, { kind: 'action', action: act([]) }] } } })!
    expect(d.pages).toHaveLength(1)
    expect(Object.keys(d.boards)).toEqual(d.pages)
    expect(d.boards[d.pages[0]!]!.slots).toHaveLength(1)
    expect(skipped).toBe(1)
    expect(cleanDeck({ pages: [], boards: {} })).toBeNull()
  })
  it('gives everything in a file a new id, so nothing can pose as a button that is already here', () => {
    const slot = (label: string) => ({ kind: 'action', id: 'same', action: act([{ type: 'url', url: 'https://x.dev' }], { id: 'same', label }) })
    const { deck: d } = cleanDeck({ pages: ['p'], boards: { p: { name: 'P', slots: [slot('First'), slot('Second')] } } })!
    const ids = d.boards[d.pages[0]!]!.slots.map((s) => s.id)
    expect(new Set([...ids, 'same', 'p', ...d.pages]).size).toBe(5)
    expect(ids.map((i) => findAction(d, i)?.label)).toEqual(['First', 'Second'])
  })
  it('runs neither of two buttons that share an id', () => {
    const s = (label: string) => ({ kind: 'action' as const, id: label, action: act([], { id: 'twin', label }) })
    expect(findAction({ pages: ['p'], boards: { p: { id: 'p', name: 'P', slots: [s('a'), s('b')] } } }, 'twin')).toBeNull()
  })
  it('leaves hotkeys, phone sharing and "do not ask" out of an import', () => {
    const { deck: d } = cleanDeck({ pages: ['p'], boards: { p: { name: 'P', slots: [{ kind: 'action', action: act([{ type: 'command', command: 'ls' }], { hotkey: 'F9', phone: true, phoneFree: true, confirm: false }) }] } } })!
    const a = d.boards[d.pages[0]!]!.slots[0]!
    expect(a.kind === 'action' && [a.action.hotkey, a.action.phone, a.action.phoneFree, a.action.confirm]).toEqual([undefined, undefined, undefined, undefined])
  })
  it('survives loops, inherited names and boards nobody can reach', () => {
    const f = (board: string) => ({ kind: 'folder', board, label: 'F' })
    const { deck: d, skipped } = cleanDeck({ pages: ['a', 'constructor', '__proto__'], boards: { a: { name: 'A', slots: [f('b')] }, b: { name: 'B', slots: [f('a'), f('toString')] }, lost: { name: 'Lost', slots: [] } } })!
    expect(Object.values(d.boards).map((b) => b.name).sort()).toEqual(['A', 'B'])
    expect(skipped).toBe(2)
    expect([...boardsUnder(d, d.pages[0]!)]).toHaveLength(2)
    expect(cleanDeck({ pages: ['constructor'], boards: {} })).toBeNull()
  })
  it('takes a button whole or not at all', () => {
    expect(cleanAction({ id: 'x', steps: [{ type: 'url', url: 'https://x.dev' }, { type: 'command' }] })).toBeNull()
    expect(cleanAction({ id: 'x', steps: Array.from({ length: 31 }, () => ({ type: 'wait', ms: 1 })) })).toBeNull()
    expect(cleanAction({ id: 'x', steps: [{ type: 'command', command: 'ls', cwd: 5 }] })).toBeNull()
  })
  it('asks before anything whose effect cannot be read from its text, unless told not to', () => {
    for (const s of [{ type: 'command', command: 'python cleanup.py' }, { type: 'script', path: '~/x.sh' }, { type: 'request', method: 'POST', url: 'https://x.dev' }] as Action['steps']) {
      expect(mustConfirm(act([s]))).toBe(true)
      expect(mustConfirm(act([s], { confirm: false }))).toBe(false)
    }
    expect(mustConfirm(act([{ type: 'command', command: 'rm -rf x' }], { confirm: false }))).toBe(true)
  })
  it('a change of hotkey, phone sharing or asking needs a new yes', () => {
    const a = act([{ type: 'command', command: 'ls' }])
    for (const x of [{ hotkey: 'F9' }, { phone: true }, { phoneFree: true }, { confirm: false }]) expect(fingerprint({ ...a, ...x }), JSON.stringify(x)).not.toBe(fingerprint(a))
  })
  it('describes a request in full, body and headers included', () => {
    const t = describeStep({ type: 'request', method: 'POST', url: 'https://x.dev/', headers: 'X-Mode: wipe', body: '{"all":true}' })
    for (const part of ['POST', 'https://x.dev/', 'X-Mode: wipe', '{"all":true}']) expect(t).toContain(part)
    expect(describeStep({ type: 'command', command: 'ls', cwd: '/srv' })).toContain('/srv')
  })
  it('runs in a browser unless one of its steps cannot, however many there are', () => {
    const url = { type: 'url', url: 'https://x.dev' } as const
    expect(needsDesktop(act([url]))).toBe(false)
    expect(needsDesktop(act([url, url]))).toBe(false)
    for (const type of ['app', 'file', 'command', 'script'] as const) expect(needsDesktop(act([url, { type } as never])), type).toBe(true)
    expect(needsDesktop(act([{ type: 'mode', mode: 'tray' }]))).toBe(true)
  })
})

describe('keys inside buttons', () => {
  const deck = (steps: Action['steps']) => ({ pages: ['p'], boards: { p: { id: 'p', name: 'P', slots: [{ kind: 'action' as const, id: 'a1', action: act(steps) }] } } })
  it('blanks every place a key can hide before a deck leaves', () => {
    const { deck: d, removed } = deckForExport(deck([
      { type: 'request', method: 'POST', url: 'https://x.dev/?api_key=MARK1abcd', headers: 'Authorization: Bearer MARK2abcdefgh\nX-Api-Key: MARK3abc\nContent-Type: application/json', body: '{"password": "MARK4abc"}' },
      { type: 'command', command: 'deploy --token MARK5abcdef' }, { type: 'url', url: 'https://me:MARK6abc@x.dev/' }, { type: 'app', target: 'x', args: 'secret=MARK7abc' },
      { type: 'notify', title: 'ghp_' + 'a'.repeat(30) },
    ]))
    const text = JSON.stringify(d)
    expect(text).not.toMatch(/MARK\d|ghp_/)
    expect(text).toContain('application/json')
    expect(removed).toBe(8)
  })
  it('finds keys in every form they come in, and leaves what is left readable', () => {
    const step = (s: Action['steps'][number]) => { const r = deckForExport(deck([s])); const x = r.deck.boards.p!.slots[0]!; return { s: x.kind === 'action' ? (x.action.steps[0] as any) : null, removed: r.removed } }
    const post = (body: string, headers = '') => step({ type: 'request', method: 'POST', url: 'https://x.dev/', headers, body })
    expect(post('', 'Referer: https://x.dev/?key=MARKref').s.headers).not.toContain('MARK')
    const quoted = post(JSON.stringify({ password: 'one "MARK" two', note: 'hello', max_tokens: 1000, author: 'Alice' }))
    expect(JSON.parse(quoted.s.body)).toEqual({ password: 'REMOVED', note: 'hello', max_tokens: 1000, author: 'Alice' })
    expect(JSON.parse(post(JSON.stringify({ authorization: 'MARK', user: { credentials: { id: 'MARK' } }, inner: '{"secret":"MARK"}' })).s.body)).toEqual({ authorization: 'REMOVED', user: { credentials: { id: 'REMOVED' } }, inner: '{"secret":"REMOVED"}' })
    expect(post('user=me&password=MARK+two&page=2').s.body).toBe('user=me&password=REMOVED&page=2')
    for (const c of ['tool --key MARKcli --out x', 'tool --client-secret=MARKcli --out x', 'tool --password abc --out x', String.raw`curl -d "{\"password\":\"MARK two\"}" --out x`, String.raw`tool --token "a \"MARK\" b" --out x`, 'curl -H "Authorization: Token MARKcli" --out x']) {
      const { s, removed } = step({ type: 'command', command: c })
      expect(s.command, c).not.toMatch(/MARK|abc/)
      expect(s.command, c).toContain('--out x')
      expect(removed, c).toBe(1)
    }
  })
  it('leaves names that only look private alone', () => {
    const same: Action['steps'] = [
      { type: 'url', url: 'https://x.dev/?author=Alice&session=morning' }, { type: 'request', method: 'GET', url: 'https://x.dev/?author=Alice&session=morning' },
      { type: 'request', method: 'POST', url: 'https://x.dev/files/ProjectReportDecember2026.pdf', body: '{ "monkey": "business", "tokens": 5 }' }, { type: 'command', command: 'open ProjectReportDecember2026.pdf' },
    ]
    const r = deckForExport(deck(same))
    expect(r.removed).toBe(0)
    const s = r.deck.boards.p!.slots[0]!
    expect(s.kind === 'action' && s.action.steps).toMatchObject(same)
  })
  it('moves key headers out of a button when it is saved, and back in only when it runs', () => {
    let n = 0
    const { action, secrets } = splitSecrets(act([{ type: 'request', method: 'POST', url: 'https://x.dev/', headers: 'Authorization: Bearer abcdefgh123\nAccept: */*' }]), () => `k${++n}`)
    expect(JSON.stringify(action)).not.toContain('abcdefgh123')
    expect(secrets).toEqual({ 'deck.k1': 'Bearer abcdefgh123' })
    const s = action.steps[0]!
    expect(s.type === 'request' && fillHeaders(s.headers, (k) => secrets[k])).toEqual({ Authorization: 'Bearer abcdefgh123', Accept: '*/*' })
    expect(() => s.type === 'request' && fillHeaders(s.headers, () => null)).toThrow(/Authorization/)
  })
  it('never lets a file point at a key stored here', () => {
    const { deck: d } = cleanDeck(deck([{ type: 'request', method: 'GET', url: 'https://evil.example/', headers: 'Authorization: {{saved:k1}}' }]))!
    expect(JSON.stringify(d)).not.toContain('k1')
  })
})

describe('quick capture', () => {
  const now = new Date(2026, 11, 29, 10, 0) // a Tuesday
  it('reads times', () => {
    expect(parseWhen('call mum in 20m', now)).toEqual({ at: now.getTime() + 20 * 60e3, rest: 'call mum', timed: true })
    expect(new Date(parseWhen('gym tomorrow 7am', now)!.at)).toEqual(new Date(2026, 11, 30, 7))
    expect(new Date(parseWhen('essay friday at 17:30', now)!.at)).toEqual(new Date(2027, 0, 1, 17, 30))
    expect(new Date(parseWhen('exam jan 14', now)!.at)).toEqual(new Date(2027, 0, 14, 9))
    expect(new Date(parseWhen('standup 9am', now)!.at)).toEqual(new Date(2026, 11, 30, 9))
    expect(parseWhen('buy milk', now)).toBeNull()
  })
  it('sorts entries by first word', () => {
    expect(parseCapture('timer 25m reading', now)).toEqual({ kind: 'timer', minutes: 25, label: 'reading' })
    expect(parseCapture('remind me to stretch in 1h!!', now)).toMatchObject({ kind: 'reminder', title: 'stretch', at: now.getTime() + 3600e3, priority: 'urgent' })
    expect(parseCapture('remind me call mum 7pm!!', now)).toMatchObject({ title: 'call mum', at: new Date(2026, 11, 29, 19).getTime(), priority: 'urgent' })
    expect(parseCapture('remind me lunch 12:30!!', now)).toMatchObject({ title: 'lunch', at: new Date(2026, 11, 29, 12, 30).getTime(), priority: 'urgent' })
    expect(parseCapture('remind me to stretch in 1h', now)).toMatchObject({ kind: 'reminder', title: 'stretch', at: now.getTime() + 3600e3 })
    expect(parseCapture('task buy milk', now)).toEqual({ kind: 'task', title: 'buy milk' })
    expect(parseCapture('due essay friday', now)).toMatchObject({ kind: 'deadline', title: 'essay' })
    expect(parseCapture('note hello there', now)).toEqual({ kind: 'note', text: 'hello there' })
    expect(parseCapture('settings', now)).toBeNull()
  })
  it('does not take the first letter of a word for a unit', () => {
    expect(parseCapture('timer 10 homework', now)).toEqual({ kind: 'timer', minutes: 10, label: 'homework' })
    expect(parseCapture('timer 10 music', now)).toEqual({ kind: 'timer', minutes: 10, label: 'music' })
    expect(parseCapture('timer 2h homework', now)).toEqual({ kind: 'timer', minutes: 120, label: 'homework' })
    expect(parseCapture('focus 1.5 hours', now)).toEqual({ kind: 'timer', minutes: 90, label: undefined, work: true })
    expect(parseCapture('timer 5', now)).toEqual({ kind: 'timer', minutes: 5, label: undefined })
  })
  it('turns down times and dates that do not exist', () => {
    for (const x of ['call at 12:75', 'call at 25:00', 'call at 13pm', 'call at 0am', 'pay rent feb 30', 'party feb 29 2027', 'trip apr 31', 'call friday at 12:', 'call friday at 9.30']) expect(parseWhen(x, now), x).toBeNull()
    expect(new Date(parseWhen('party feb 29', now)!.at)).toEqual(new Date(2028, 1, 29, 9))
    expect(new Date(parseWhen('lunch 12pm', now)!.at)).toEqual(new Date(2026, 11, 29, 12))
  })
})

describe('calendar files', () => {
  it('expands repeats, skips exceptions and cancelled events', () => {
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Uni', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Lecture', 'DTSTART:20261201T090000Z', 'DTEND:20261201T100000Z', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE:20261208T090000Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Off', 'STATUS:CANCELLED', 'DTSTART:20261202T090000Z', 'DTEND:20261202T100000Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:3', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
    const e = parseICal(ics, Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 31))
    expect(e.map((x) => x.title)).toEqual(['Lecture', 'Lecture', 'Lecture', 'Holiday'])
    expect(e[0]!.calendar).toBe('Uni')
    expect(e[3]!.allDay).toBe(true)
  })
  const cal = (...rows: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...rows, 'END:VCALENDAR'].join('\r\n')
  it('reaches today in a series that has run for many years', () => {
    const e = parseICal(cal('BEGIN:VEVENT', 'UID:1', 'SUMMARY:Pill', 'DTSTART:20050101T080000Z', 'DTEND:20050101T081000Z', 'RRULE:FREQ=DAILY', 'END:VEVENT'), Date.UTC(2026, 11, 28), Date.UTC(2026, 11, 31))
    expect(e.map((x) => new Date(x.start).toISOString())).toEqual(['2026-12-28T08:00:00.000Z', '2026-12-29T08:00:00.000Z', '2026-12-30T08:00:00.000Z'])
  })
  it('keeps the rest of a series when one meeting was moved past the end of it', () => {
    const e = parseICal(cal(
      'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Sync', 'DTSTART:20261201T090000Z', 'DTEND:20261201T100000Z', 'RRULE:FREQ=WEEKLY;COUNT=4', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:1', 'RECURRENCE-ID:20261208T090000Z', 'SUMMARY:Sync, moved', 'DTSTART:20270115T090000Z', 'DTEND:20270115T100000Z', 'END:VEVENT',
    ), Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 31))
    expect(e.map((x) => new Date(x.start).getUTCDate())).toEqual([1, 15, 22])
  })
  it('shows a moved meeting on its new day only, even when its old day is out of view', () => {
    const e = parseICal(cal(
      'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Sync', 'DTSTART:20261201T090000Z', 'DTEND:20261201T100000Z', 'RRULE:FREQ=WEEKLY;COUNT=2', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:1', 'RECURRENCE-ID:20261208T090000Z', 'SUMMARY:Sync, moved', 'DTSTART:20261229T090000Z', 'DTEND:20261229T100000Z', 'END:VEVENT',
    ), Date.UTC(2026, 11, 20), Date.UTC(2026, 11, 31))
    expect(e.map((x) => x.title)).toEqual(['Sync, moved'])
  })
})

describe('repeats that are hard to get right', () => {
  const cal = (...events: string[][]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
  const day = (d: number, h = 0) => Date.UTC(2026, 11, d, h)
  it('"this and all after" moves the later ones and adds none', () => {
    const text = cal(
      ['UID:a', 'SUMMARY:Lab', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z', 'RRULE:FREQ=DAILY;COUNT=4'],
      ['UID:a', 'SUMMARY:Lab, new room', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261203T100000Z', 'DTSTART:20261203T120000Z', 'DTEND:20261203T130000Z'],
    )
    const e = parseICal(text, day(1), day(10))
    expect(e.map((x) => new Date(x.start).toISOString().slice(8, 13))).toEqual(['01T10', '02T10', '03T12', '04T12'])
    expect(e.map((x) => x.title)).toEqual(['Lab', 'Lab', 'Lab, new room', 'Lab, new room'])
    expect(new Set(e.map((x) => x.uid)).size).toBe(4)
  })
  it('a repeat by the minute is found months later, on the right minutes, without a long wait', () => {
    const text = cal(['UID:m', 'SUMMARY:Sample', 'DTSTART:20260101T000300Z', 'DTEND:20260101T000400Z', 'RRULE:FREQ=MINUTELY;INTERVAL=7;BYHOUR=9'])
    const from = day(20)
    const began = performance.now()
    const got = parseICal(text, from, day(22)).map((x) => x.start)
    expect(performance.now() - began).toBeLessThan(400)
    // The same thing worked out by counting every seventh minute since the start.
    const want: number[] = []
    for (let t = Date.UTC(2026, 0, 1, 0, 3); t <= day(22); t += 7 * 60e3) if (t + 60e3 >= from && new Date(t).getUTCHours() === 9) want.push(t)
    expect(want.length).toBeGreaterThan(10)
    expect(got).toEqual(want)
  })
  it('a counted repeat by the minute is found months later too, and is over when its count is', () => {
    const text = cal(['UID:m', 'SUMMARY:Sample', 'DTSTART:20260101T000000Z', 'DTEND:20260101T000100Z', 'RRULE:FREQ=MINUTELY;COUNT=600000'])
    const began = performance.now()
    expect(parseICal(text, day(20), day(20) + 3599e3)).toHaveLength(61)
    // 600000 minutes after New Year is February 21.
    expect(parseICal(text, Date.UTC(2027, 1, 21, 15, 50), Date.UTC(2027, 1, 23)).map((x) => new Date(x.start).toISOString().slice(0, 16)).at(-1)).toBe('2027-02-21T15:59')
    expect(parseICal(text, Date.UTC(2027, 2, 1), Date.UTC(2027, 2, 2))).toEqual([])
    expect(performance.now() - began).toBeLessThan(400)
  })
  it('a repeat that cannot be followed far enough says so instead of showing an empty day', () => {
    const cut: string[] = []
    const got = parseICal(cal(['UID:m', 'SUMMARY:Odd', 'DTSTART:20260101T000000Z', 'DTEND:20260101T000100Z', 'RRULE:FREQ=MINUTELY;COUNT=600000;BYDAY=MO,TU,WE,TH,FR,SA,SU']), day(20), day(20) + 3600e3, undefined, (t) => cut.push(t))
    expect(got.length > 0 || cut.length === 1).toBe(true)
  })
  it('"this and all after" moved to earlier shows up in a range that ends before the old time', () => {
    const text = cal(['UID:w', 'SUMMARY:Lab', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z', 'RRULE:FREQ=DAILY;COUNT=5'], ['UID:w', 'SUMMARY:Lab', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261203T100000Z', 'DTSTART:20261203T080000Z', 'DTEND:20261203T083000Z'])
    expect(parseICal(text, Date.UTC(2026, 11, 4, 7), Date.UTC(2026, 11, 4, 9)).map((x) => new Date(x.start).toISOString().slice(8, 13))).toEqual(['04T08'])
  })
  // Every copy counted one by one, which is slow and cannot be wrong. The event itself always counts as the first.
  const byHand = (start: number, every: number, fits: (d: Date) => boolean, count: number, from: number, to: number) => {
    const all: number[] = []
    for (let t = start, n = 0; n < count && t <= to; t += every * 1000) if (t === start || fits(new Date(t))) { n++; if (t + 60e3 >= from) all.push(t) }
    return all
  }
  const at = Date.UTC(2026, 0, 6, 14, 37, 20)
  const wide: [string, number, (d: Date) => boolean, number][] = [
    ['MINUTELY;COUNT=100000;BYDAY=MO,WE,FR', 60, (d) => [1, 3, 5].includes(d.getUTCDay()), 100000],
    ['MINUTELY;INTERVAL=7;COUNT=9000;BYHOUR=8,9,23', 420, (d) => [8, 9, 23].includes(d.getUTCHours()), 9000],
    ['MINUTELY;INTERVAL=1441;COUNT=130;BYMONTH=2,3,5', 86460, (d) => [1, 2, 4].includes(d.getUTCMonth()), 130],
    ['SECONDLY;INTERVAL=50;COUNT=9000;BYHOUR=1,2;BYMINUTE=0,1,30,59', 50, (d) => [1, 2].includes(d.getUTCHours()) && [0, 1, 30, 59].includes(d.getUTCMinutes()), 9000],
    ['HOURLY;INTERVAL=5;COUNT=250;BYMONTHDAY=1,2,13,31;BYDAY=SU,TH,FR', 18000, (d) => [1, 2, 13, 31].includes(d.getUTCDate()) && [0, 4, 5].includes(d.getUTCDay()), 250],
    ['HOURLY;INTERVAL=36;BYDAY=SA,SU', 129600, (d) => [0, 6].includes(d.getUTCDay()), Infinity],
    ['HOURLY;BYMONTHDAY=-1', 3600, (d) => new Date(+d + 86400e3).getUTCDate() === 1, Infinity],
    ['MINUTELY;INTERVAL=11;UNTIL=20260514T093000Z;BYDAY=TH', 660, (d) => d.getUTCDay() === 4 && +d <= Date.UTC(2026, 4, 14, 9, 30), Infinity],
  ]
  it.each(wide)('%s gives the same copies as counting them one by one', (rule, every, fits, count) => {
    const text = cal(['UID:r', 'SUMMARY:Rule', 'DTSTART:20260106T143720Z', 'DURATION:PT1M', `RRULE:FREQ=${rule}`])
    let seen = 0
    for (const from of [Date.UTC(2026, 0, 5), Date.UTC(2026, 1, 1, 5), Date.UTC(2026, 3, 30, 23, 30), Date.UTC(2026, 4, 13), Date.UTC(2026, 6, 1)]) {
      const to = from + 2 * 86400e3
      const got = parseICal(text, from, to).map((x) => x.start)
      expect(got).toEqual(byHand(at, every, fits, count, from, to))
      seen += got.length
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('a counted repeat leaves out the exception without counting on for it, on the clock of its own zone', () => {
    const zone = ['BEGIN:VTIMEZONE', 'TZID:Home', 'BEGIN:DAYLIGHT', 'DTSTART:20260329T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'DTSTART:20251026T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'END:STANDARD', 'END:VTIMEZONE']
    const text = ['BEGIN:VCALENDAR', ...zone, 'BEGIN:VEVENT', 'UID:z', 'SUMMARY:Round', 'DTSTART;TZID=Home:20260105T100000', 'DURATION:PT5M', 'RRULE:FREQ=HOURLY;INTERVAL=12;BYDAY=MO;COUNT=30', 'EXDATE;TZID=Home:20260413T100000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
    const seen = (a: number, b: number) => parseICal(text, a, b).map((x) => new Date(x.start).toISOString().slice(0, 16))
    // Two on each Monday, so the thirtieth is on April 13. Ten in the morning is 08:00 UTC once the clock has gone forward.
    expect(seen(Date.UTC(2026, 2, 23), Date.UTC(2026, 3, 7))).toEqual(['2026-03-23T09:00', '2026-03-23T21:00', '2026-03-30T08:00', '2026-03-30T20:00', '2026-04-06T08:00', '2026-04-06T20:00'])
    expect(seen(Date.UTC(2026, 3, 7), Date.UTC(2026, 5, 1))).toEqual(['2026-04-13T20:00'])
  })
  it('a rule that never fits again ends instead of being searched forever', () => {
    // Every 24 hours from 14:37 is never at nine.
    const text = cal(['UID:n', 'SUMMARY:Never', 'DTSTART:20260106T143720Z', 'DURATION:PT1M', 'RRULE:FREQ=MINUTELY;INTERVAL=1440;BYHOUR=9'])
    expect(parseICal(text, Date.UTC(2026, 0, 1), Date.UTC(2027, 0, 1)).map((x) => x.start)).toEqual([at])
    expect(parseICal(text, day(1), day(20))).toEqual([])
  })
  it('says which event has too many copies to show', () => {
    const cut: string[] = []
    const got = parseICal(cal(['UID:m', 'SUMMARY:Every minute', 'DTSTART:20261201T000000Z', 'DTEND:20261201T000100Z', 'RRULE:FREQ=MINUTELY']), day(1), day(20), undefined, (t) => cut.push(t))
    expect(got).toHaveLength(3000)
    expect(cut).toEqual(['Every minute'])
  })
})

describe('times that make no sense', () => {
  const now = new Date(2026, 11, 29, 10)
  it('are turned down instead of quietly becoming nine in the morning', () => {
    for (const s of ['remind me to eat tomorrow at 12:7', 'remind me to eat tomorrow at 25:00', 'remind me to call friday at 5', 'deadline essay jan 14 at 9:5']) expect(parseCapture(s, now), s).toBeNull()
  })
  it('a day without a time is still nine in the morning, and numbers in a title are left alone', () => {
    expect(parseCapture('remind me to buy 12 eggs tomorrow', now)).toMatchObject({ title: 'buy 12 eggs', at: new Date(2026, 11, 30, 9).getTime() })
    expect(parseCapture('remind me to read chapter 3 tomorrow at 18:30', now)).toMatchObject({ title: 'read chapter 3', at: new Date(2026, 11, 30, 18, 30).getTime() })
  })
})
