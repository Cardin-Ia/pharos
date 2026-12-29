import { describe, expect, it } from 'vitest'
import { answerAgenda, answerDue, answerFocus, answerWeather, maybes, parseAsk } from '../src/core/ask'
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
