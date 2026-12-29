import { describe, expect, it } from 'vitest'
import { answerAgenda, answerDue, answerFocus, answerWeather, isQuestion, maybes, parseAsk } from '../src/core/ask'
import { parseCapture } from '../src/core/capture'
import { dueText, dueWordsAt } from '../src/core/when'

const now = new Date(2026, 11, 29, 10, 0) // a Tuesday
const on = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime()
const flat = (s: string) => s.replace(/\u202f|\u00a0/g, ' ')

describe('questions in the command bar', () => {
  it('are answered and not written down', () => {
    for (const q of ['weather', 'Weather?', 'what is the weather', "what's the weather like tomorrow", 'forecast', 'will it rain today', 'is it cold outside?', 'weather friday']) expect(parseAsk(q, now)?.kind, q).toBe('weather')
    for (const q of ['what is due', "what's due", 'due', 'whats due this week', 'what is due tomorrow', 'due tomorrow', 'deadlines', 'my tasks', 'is anything due friday?', 'what homework do i have', 'overdue']) expect(parseAsk(q, now)?.kind, q).toBe('due')
    for (const q of ['calendar', "what's on today", 'what do i have tomorrow', 'schedule', 'my classes this week', 'what is next']) expect(parseAsk(q, now)?.kind, q).toBe('agenda')
    for (const q of ['how long did i focus today', 'how much did I focus this week?', 'focus today']) expect(parseAsk(q, now)?.kind, q).toBe('focus')
  })
  it('are not seen where something is meant to be written down or done', () => {
    for (const q of ['deadline essay friday', 'due: lab report tomorrow 5pm', 'task buy rain jacket', 'buy an umbrella', 'focus 25', 'timer 10', 'add task read chapter 3', 'remind me to check the weather in 2h', 'note weather balloon idea', 'read chapter 3', 'theme aurora', 'settings', 'email professor about the schedule change', 'milk']) expect(parseAsk(q, now), q).toBeNull()
  })
  it('know the stretch of time that was asked about', () => {
    expect(parseAsk('due tomorrow', now)).toMatchObject({ from: on(30), to: on(31) })
    expect(parseAsk('what is due this week', now)).toMatchObject({ from: on(29), to: on(36) })
    expect(parseAsk('what is due next week', now)).toMatchObject({ from: on(35), to: on(42) })
    expect(parseAsk('weather friday', now)).toEqual({ kind: 'weather', day: 3 })
    expect(parseAsk('calendar this weekend', now)).toMatchObject({ from: on(33), to: on(35) })
  })
})

describe('writing things down', () => {
  it('takes the words for the command off the front', () => {
    for (const q of ['add task read chapter 3', 'add a task: read chapter 3', 'new task read chapter 3', 'create a todo read chapter 3', 'task read chapter 3', 'todo to read chapter 3', 'please add a to-do read chapter 3', 'add read chapter 3']) expect(parseCapture(q, now), q).toEqual({ kind: 'task', title: 'read chapter 3' })
    expect(parseCapture('add a note buy a lamp', now)).toEqual({ kind: 'note', text: 'buy a lamp' })
    expect(parseCapture('set a reminder call mum in 20m', now)).toMatchObject({ kind: 'reminder', title: 'call mum' })
    expect(parseCapture('start a timer 10', now)).toEqual({ kind: 'timer', minutes: 10, label: undefined })
    expect(parseCapture('set a timer 10', now)).toMatchObject({ minutes: 10 })
  })
  it('offers choices for anything else and makes nothing by itself', () => {
    expect(parseCapture('read chapter 3', now)).toBeNull()
    expect(maybes('read chapter 3', now)).toEqual([{ kind: 'task', title: 'read chapter 3' }, { kind: 'note', text: 'read chapter 3' }])
    expect(maybes('call mum tomorrow 6pm', now).map((c) => c.kind)).toEqual(['reminder', 'task', 'deadline', 'note'])
    expect(maybes('who won the regatta?', now).map((c) => c.kind)).toEqual(['note'])
    expect(maybes('ok', now)).toEqual([])
  })
  it('remembers whether a time was given', () => {
    expect(parseCapture('task essay friday', now)).toMatchObject({ dueDay: true })
    expect(parseCapture('task essay friday 5pm', now)).not.toHaveProperty('dueDay')
  })
})

describe('answers', () => {
  const task = (title: string, due?: number, x = {}) => ({ id: title, title, done: false, createdAt: 0, due, ...x })
  const facts = { tasks: [task('Lab', on(30, 18)), task('Read', on(31, 9), { dueDay: true }), task('Old', on(28, 9)), task('Loose'), task('Done', on(30, 9), { done: true })], deadlines: [{ id: 'd', title: 'Project', at: on(40, 23, 59), createdAt: 0 }], events: [{ uid: 'e', title: 'Lecture', start: on(29, 14), end: on(29, 15), allDay: false, location: 'Hall 4' }], focusLog: [{ at: on(29, 9), minutes: 50 }, { at: on(29, 9), minutes: 25 }, { at: on(25, 9), minutes: 25 }], h24: false }
  const ask = (q: string) => parseAsk(q, now) as any
  it('come from what is saved, with late things first', () => {
    const r = answerDue(ask('what is due'), facts, now.getTime())
    expect(r.title).toBe('3 things due, 1 late')
    expect(r.lines.map(flat)).toEqual(['Late. Old: Yesterday 9 AM', 'Lab: Tomorrow 6 PM', 'Read: Thu, Dec 31', 'Project: Sat, Jan 9, 11:59 PM', '1 open task has no date.'])
    expect(answerDue(ask('due tomorrow'), facts, now.getTime()).title).toBe('1 thing due tomorrow')
    expect(answerDue(ask('what is due'), { ...facts, tasks: [], deadlines: [] }, now.getTime())).toMatchObject({ title: 'Nothing due', lines: [] })
  })
  it('say so when there is nothing to go by', () => {
    expect(answerAgenda(ask("what's on today"), { ...facts, events: null, tasks: [], deadlines: [] }, now.getTime()).title).toBe('No calendar is connected')
    expect(flat(answerAgenda(ask("what's on today"), facts, now.getTime()).lines[0]!)).toBe('Lecture: 2 PM, Hall 4')
    expect(answerFocus(ask('how long did i focus today'), facts).title).toBe('1 h 15 min of focus today')
    expect(answerFocus(ask('how long did i focus today'), { ...facts, focusLog: [] }).title).toBe('No focus today yet')
  })
  it('tell the weather in the chosen unit', () => {
    const w = { now: { temp: 10, feels: 9, code: 0, wind: 0, humidity: 0, day: true }, today: { hi: 15, lo: 5, rain: 0, sunrise: 0, sunset: 0 }, hours: [{ at: on(29, 17), temp: 9, code: 61, rain: 60 }], days: [{ day: '2026-12-29', hi: 15, lo: 5, code: 0, rain: 0 }, { day: '2026-12-30', hi: 12, lo: 4, code: 61, rain: 80 }] }
    expect(answerWeather(ask('weather'), w, { place: 'Berkeley', celsius: false }).title).toBe('50° and clear in Berkeley')
    expect(flat(answerWeather(ask('weather'), w, { place: 'Berkeley', celsius: true }).lines[1]!)).toBe('60% chance of rain around 5 PM.')
    expect(answerWeather(ask('weather tomorrow'), w, { place: 'Here', celsius: true }).title).toBe('Tomorrow: rain, 4° to 12°')
    expect(answerWeather(ask('weather friday'), w, { place: '', celsius: true }).title).toMatch(/further ahead/)
  })
})

describe('dates next to a task', () => {
  const t = now.getTime()
  it('read like a person would say them and keep the time', () => {
    expect([dueText(on(29, 18), t), dueText(on(30, 18), t), dueText(on(30, 18, 30), t), dueText(on(28, 9), t), dueText(on(32, 9), t, { allDay: true }), dueText(on(31, 18), t), dueText(on(45, 18), t), dueText(on(30), t, { allDay: true }), dueText(on(30, 18), t, { h24: true })].map(flat))
      .toEqual(['6 PM', 'Tomorrow 6 PM', 'Tomorrow 6:30 PM', 'Yesterday 9 AM', 'Fri, Jan 1', 'Thu 6 PM', 'Thu, Jan 14, 6 PM', 'Tomorrow', 'Tomorrow 18:00'])
    expect(flat(dueWordsAt(on(30, 3), t))).toBe('tomorrow at 3 AM')
  })
})

describe('what the review found', () => {
  const now = new Date(2026, 11, 29, 14, 0)
  it('keeps things to do apart from questions', () => {
    for (const s of ['do laundry tomorrow at 5pm', 'do math homework friday', 'show slides to Anna friday 3pm', 'will call Sam tomorrow', 'do homework']) {
      expect([s, isQuestion(s), parseAsk(s, now)]).toEqual([s, false, null]); expect(maybes(s, now).some((c) => c.kind === 'task')).toBe(true)
    }
    for (const s of ['do i have homework', 'will it rain tomorrow', 'show me my tasks', 'can i go out', 'what is due']) expect([s, isQuestion(s)]).toEqual([s, true])
    expect(parseAsk('do i have homework', now)).toMatchObject({ kind: 'due' }); expect(parseAsk('what do i have to do today', now)).toMatchObject({ kind: 'due', label: 'today' })
  })
  it('shows a list instead of making a task called list', () => {
    for (const s of ['task list', 'todo list', 'to-do list', 'my to do list']) { expect([s, parseCapture(s, now)]).toEqual([s, null]); expect([s, parseAsk(s, now)?.kind]).toEqual([s, 'due']) }
    expect(parseCapture('add a to-do list for the trip', now)).toMatchObject({ kind: 'task', title: 'a to-do list for the trip' })
  })
  it('starts a timer however it is said', () => {
    for (const s of ['set a timer for 10 minutes', 'timer for 10 minutes', '10 minute timer', 'start a 10 minute timer', 'timer 10']) expect([s, parseCapture(s, now)]).toMatchObject([s, { kind: 'timer', minutes: 10 }])
  })
  it('never sets a reminder for a time today that is over', () => {
    const at = (h: number, m = 0) => (parseCapture('remind me to call mom today', new Date(2026, 11, 29, h, m)) as { at: number }).at
    expect(at(7)).toBe(new Date(2026, 11, 29, 9).getTime()); expect(at(14)).toBe(new Date(2026, 11, 29, 18).getTime()); expect(at(20)).toBe(new Date(2026, 11, 29, 21).getTime()); expect(at(23, 30)).toBe(new Date(2026, 11, 29, 23, 59).getTime())
  })
  it('counts a deadline that has passed as late, however long ago', () => {
    const f = { tasks: [], deadlines: [{ id: 'a', title: 'Essay', at: +now - 3600e3, createdAt: 0 }, { id: 'b', title: 'Lab', at: +now - 45 * 86400e3, createdAt: 0 }, { id: 'c', title: 'Done', at: +now - 3600e3, createdAt: 0, doneAt: 1 }], events: null, focusLog: [], h24: false }
    expect(answerDue(parseAsk('overdue', now) as never, f, +now).title).toBe('2 late')
    expect(answerDue(parseAsk('what is due', now) as never, f, +now)).toMatchObject({ title: '1 late' })
  })
  it('says what is wrong with the calendar, and lists only late things for overdue', () => {
    const f = { tasks: [{ id: 'a', title: 'Old', done: false, createdAt: 0, due: +now - 3600e3 }, { id: 'b', title: 'New', done: false, createdAt: 0, due: +now + 3600e3 }], deadlines: [], events: null, focusLog: [], h24: false }
    const day = { kind: 'agenda' as const, from: +new Date(2026, 11, 29), to: +new Date(2026, 11, 30), label: 'today' }
    expect(answerAgenda(day, f, +now, { error: 'Could not be read.' }).title).toBe('Could not be read.'); expect(answerAgenda(day, f, +now, { busy: true }).title).toContain('Looking'); expect(answerAgenda(day, f, +now).title).toBe('No calendar is connected')
    expect(answerDue(parseAsk('overdue', now) as never, f, +now)).toMatchObject({ title: '1 late', lines: ['Late. Old: ' + answerDue(parseAsk('overdue', now) as never, f, +now).lines[0]!.slice(11)] })
  })
})

describe('focus in the past', () => {
  // A Wednesday. The log starts on Friday, December 4.
  const now = new Date(2026, 11, 30, 14, 0)
  const log = [[4, 25], [15, 40], [21, 30], [27, 20], [28, 50], [28, 25], [29, 60], [30, 25]].map(([d, minutes]) => ({ at: on(d!, 10), minutes: minutes! }))
  const say = (q: string, focusLog = log) => { const a = parseAsk(q, now); return a?.kind === 'focus' ? answerFocus(a, { tasks: [], deadlines: [], events: null, focusLog, h24: false }) : null }
  it('answers for the stretch that was asked about', () => {
    for (const [q, title] of [
      ['how long did i focus today', '25 min of focus today'], ['how long did i focus yesterday', '1 h of focus yesterday'], ['how long did I focus on monday?', '1 h 15 min of focus on Monday, Dec 28'], ['how much did i focus last monday', '1 h 15 min of focus on Monday, Dec 28'], ['how long did i focus sun', '20 min of focus on Sunday, Dec 27'],
      // On a Wednesday, "wednesday" is the one that is over.
      ['how long did i focus on wednesday', 'No focus on Wednesday, Dec 23'], ['how long did i focus last week', '50 min of focus last week'], ['how long did i focus this week', '3 h of focus in the last 7 days'], ['how long did i focus this month', '4 h 35 min of focus this month'], ['focus yesterday', '1 h of focus yesterday'],
    ] as const) expect([q, say(q)?.title]).toEqual([q, title])
  })
  it('says from when on it knows, and not that there was none before that', () => {
    expect(say('how long did i focus last month')).toEqual({ widget: 'focus', title: 'Focus last month was not counted', lines: ['The first block here is from Friday, December 4.'] })
    expect(say('how long did i focus this month')!.lines).toEqual(['8 sessions finished.', 'The first block here is from Friday, December 4.'])
    expect(say('how long did i focus yesterday')!.lines).toEqual(['1 session finished.'])
    expect(say('how long did i focus yesterday', [])).toMatchObject({ title: 'No focus was counted yet' }); expect(say('how long did i focus today', [])).toMatchObject({ title: 'No focus today yet' })
  })
  it('does not answer with another day than was asked for', () => {
    for (const q of ['how long will i focus tomorrow', 'focus tomorrow', 'focus friday', 'focus next week', 'how long did i focus this weekend', 'how long did i focus monday and tuesday', 'how long did i focus on monday last week', 'how long did i focus yesterday and today', 'how long did i focus last year', 'how long did i focus in march', 'how long did i focus last', 'did i focus next monday']) expect([q, say(q)]).toEqual([q, null])
  })
})
