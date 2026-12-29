import { describe, expect, it } from 'vitest'
import { cleanAction, cleanDeck, fingerprint, isDestructive, mustConfirm, needsApproval, needsDesktop } from '../src/core/actions'
import { parseCapture, parseWhen } from '../src/core/capture'
import { parseICal } from '../src/core/ical'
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
    const d = cleanDeck({ pages: ['p', 'gone'], boards: { p: { name: 'P', slots: [{ kind: 'folder', board: 'nope', label: 'F' }, { kind: 'action', action: act([]) }] } } })!
    expect(d.pages).toEqual(['p'])
    expect(d.boards.p!.slots).toHaveLength(1)
    expect(cleanDeck({ pages: [], boards: {} })).toBeNull()
  })
})

describe('quick capture', () => {
  const now = new Date(2026, 11, 29, 10, 0) // a Tuesday
  it('reads times', () => {
    expect(parseWhen('call mum in 20m', now)).toEqual({ at: now.getTime() + 20 * 60e3, rest: 'call mum' })
    expect(new Date(parseWhen('gym tomorrow 7am', now)!.at)).toEqual(new Date(2026, 11, 30, 7))
    expect(new Date(parseWhen('essay friday at 17:30', now)!.at)).toEqual(new Date(2027, 0, 1, 17, 30))
    expect(new Date(parseWhen('exam jan 14', now)!.at)).toEqual(new Date(2027, 0, 14, 9))
    expect(new Date(parseWhen('standup 9am', now)!.at)).toEqual(new Date(2026, 11, 30, 9))
    expect(parseWhen('buy milk', now)).toBeNull()
  })
  it('sorts entries by first word', () => {
    expect(parseCapture('timer 25m reading', now)).toEqual({ kind: 'timer', minutes: 25, label: 'reading' })
    expect(parseCapture('remind me to stretch in 1h!!', now)).toBeNull()
    expect(parseCapture('remind me to stretch in 1h', now)).toMatchObject({ kind: 'reminder', title: 'stretch', at: now.getTime() + 3600e3 })
    expect(parseCapture('task buy milk', now)).toEqual({ kind: 'task', title: 'buy milk' })
    expect(parseCapture('due essay friday', now)).toMatchObject({ kind: 'deadline', title: 'essay' })
    expect(parseCapture('note hello there', now)).toEqual({ kind: 'note', text: 'hello there' })
    expect(parseCapture('settings', now)).toBeNull()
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
})
