// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { daysText, lanes, nowAndNext, onDay, toClock, toMinutes, type Course } from '../src/core/classes'
import { countAt, gap, inOrder, partDone } from '../src/core/counts'
import { cannotFrame, refuses, sandbox, toEmbed, toUrl } from '../src/core/embed'
import { addTo, standing, type Goal } from '../src/core/goals'
import { habitRate, habitStreak } from '../src/core/habits'
import { nudgeDue, still } from '../src/core/nudges'
import { dayKey, plusDays } from '../src/core/numbers'
import { convert } from '../src/core/sums'
import { asClip, cleanThings, EMPTY, followUps, moveTo, type Job } from '../src/core/things'
import { readTimer, span, timeLeft, watchTime } from '../src/core/timers'
import { UNIT_KINDS } from '../src/core/units'
import { aheadText, findZones, isZone, there } from '../src/core/zones'
import { checkEveryday, checkTimers, classEvents } from '../src/engine/everyday'
import { useData } from '../src/store/data'
import { useLayout, activePage } from '../src/store/layout'
import { useNotifs } from '../src/store/notifs'
import { settled } from '../src/store/persist'
import { useSettings } from '../src/store/settings'
import { drop, keep, longer, moved, pour, startTimer, takeOut, tickHabit, useThings, write } from '../src/store/things'
import { useUi } from '../src/store/ui'
import { buildExport, commitImport, planImport } from '../src/ui/io'
import { MORE } from '../src/widgets/more'

const at = (d: string) => new Date(d).getTime()
const course = (o: Partial<Course>): Course => ({ id: 'c', title: 'Compilers', days: [1, 3], from: 600, to: 660, tint: 0, ...o })
beforeEach(() => { useThings.setState(EMPTY); useNotifs.setState({ list: [], sent: {}, seen: {} }) })

describe('classes', () => {
  it('knows what is on and what comes next, over a weekend and before the term', () => {
    const all = [course({}), course({ id: 'd', title: 'Lab', days: [1], from: 630, to: 700 })]
    const mon = at('2026-12-28T10:40')
    expect(nowAndNext(all, mon).on.map((s) => s.course.id)).toEqual(['c', 'd'])
    expect(nowAndNext(all, mon).next).toMatchObject({ course: { id: 'c' }, start: at('2026-12-30T10:00') })
    expect(nowAndNext(all, at('2027-01-01T12:00')).next!.start).toBe(at('2027-01-04T10:00'))
    expect(nowAndNext([course({ start: '2027-01-19' })], mon).next!.start).toBe(at('2027-01-20T10:00'))
    expect(nowAndNext([course({ end: '2026-12-28' })], mon).next).toBeNull(); expect(onDay([course({ end: '2026-12-28' })], mon)).toHaveLength(1)
    // The end is not part of it any more.
    expect(nowAndNext(all, at('2026-12-30T11:00')).on).toEqual([])
  })
  it('puts what overlaps side by side, and nothing else', () => {
    const l = lanes([{ id: 'a', from: 0, to: 60 }, { id: 'b', from: 30, to: 90 }, { id: 'c', from: 60, to: 120 }, { id: 'd', from: 120, to: 130 }])
    expect(l.map((x) => [x.id, x.lane, x.of])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 2], ['d', 0, 1]])
  })
  it('writes days and times the way people do', () => {
    expect(daysText([1, 2, 3, 4, 5])).toBe('Weekdays'); expect(daysText([])).toBe('Every day'); expect(daysText([3, 1, 5])).toBe('Mon, Wed and Fri'); expect(toMinutes(toClock(905))).toBe(905); expect(toMinutes('')).toBeNull()
  })
  it('become events once, and not when the calendar has them', () => {
    const now = at('2026-12-28T08:00'); keep('classes', course({ room: 'Hall 4' }))
    const [e, ...more] = classEvents(now); expect(more).toEqual([]); expect(e).toMatchObject({ title: 'Compilers', location: 'Hall 4', start: at('2026-12-28T10:00') })
    expect(classEvents(now, [{ ...e!, uid: 'x', title: 'CS 164 Compilers' }])).toEqual([]); expect(classEvents(now, [], 8)).toHaveLength(3)
  })
})

describe('habits', () => {
  const now = at('2026-12-29T09:00') // A Tuesday
  const back = (...n: number[]) => n.map((i) => dayKey(plusDays(now, -i)))
  it('count days in a row, with today still open', () => {
    expect(habitStreak({ days: [], done: back(1, 2, 3) }, now)).toEqual({ now: 3, best: 3 }); expect(habitStreak({ days: [], done: back(0, 1, 3, 4, 5) }, now)).toEqual({ now: 2, best: 3 }); expect(habitStreak({ days: [], done: back(2) }, now).now).toBe(0)
    expect(habitStreak({ days: [], done: [] }, now)).toEqual({ now: 0, best: 0 })
  })
  it('pass over the days that were not chosen', () => {
    // Mondays, Wednesdays and Fridays: the 28th, 25th and 23rd.
    expect(habitStreak({ days: [1, 3, 5], done: back(1, 4, 6) }, now).now).toBe(3); expect(habitStreak({ days: [1, 3, 5], done: back(1, 6) }, now).now).toBe(1)
  })
  it('do not hold the time before they were added against anybody', () => {
    expect(habitRate({ id: 'h', title: 'x', days: [], done: back(1, 6), createdAt: plusDays(now, -2) }, now, 7)).toEqual({ done: 2, of: 3 })
  })
  it('tick the same day once', () => { keep('habits', { id: 'h', title: 'x', days: [], done: [], createdAt: 0 }); tickHabit('h', '2026-12-29', true); tickHabit('h', '2026-12-29', true); expect(useThings.getState().habits[0]!.done).toEqual(['2026-12-29']); tickHabit('h', '2026-12-29', false); expect(useThings.getState().habits[0]!.done).toEqual([]) })
})

describe('goals', () => {
  const now = at('2026-12-29T12:00')
  const none = { tasks: [], deadlines: [], focusLog: [] }
  const goal = (o: Partial<Goal>): Goal => ({ id: 'g', title: 'x', target: 100, from: 'hand', span: 'ever', since: at('2026-12-20T15:00'), step: 1, days: {}, ...o })
  it('add up what was put in, also when some is taken back later', () => {
    const g = addTo(addTo(goal({}), 30, at('2026-12-21T10:00')), -10, now)
    expect(standing(g, none, now)).toEqual({ n: 20, part: 0.2, done: false }); expect(addTo(addTo(goal({}), 0.1, now), 0.2, now).days).toEqual({ '2026-12-29': 0.3 }); expect(addTo(addTo(goal({}), 5, now), -5, now).days).toEqual({})
  })
  it('start over with the week, and say what it takes per day', () => {
    const g = goal({ span: 'week', target: 70, days: { '2026-12-27': 50, '2026-12-28': 10 } })
    expect(standing(g, none, now)).toMatchObject({ n: 10, daysLeft: 6, perDay: 10 }); expect(standing(goal({ by: '2026-12-29', target: 10 }), none, now)).toMatchObject({ daysLeft: 1, perDay: 10 }); expect(standing(goal({ by: '2026-12-01' }), none, now)).toMatchObject({ daysLeft: 0 })
  })
  it('take real numbers from the focus log and from finished tasks, from the day on that they were made', () => {
    const k = { ...none, focusLog: [{ at: at('2026-12-19T10:00'), minutes: 25 }, { at: at('2026-12-20T10:00'), minutes: 25 }, { at: now, minutes: 50 }], tasks: [{ id: 't', title: 't', done: true, createdAt: 0, doneAt: now }] }
    expect(standing(goal({ from: 'focus' }), k, now).n).toBe(75); expect(standing(goal({ from: 'tasks', span: 'day', target: 1 }), k, now)).toMatchObject({ n: 1, done: true })
  })
})

describe('countdowns', () => {
  const c = { id: 'c', title: 'x', allDay: true, createdAt: 0 }
  it('come back every year, on the 29th of February too', () => {
    const now = at('2026-12-29T12:00')
    expect(countAt({ ...c, at: at('2001-12-29T00:00'), yearly: true }, now)).toBe(at('2026-12-29T00:00')); expect(countAt({ ...c, at: at('2001-12-28T00:00'), yearly: true }, now)).toBe(at('2027-12-28T00:00')); expect(countAt({ ...c, at: at('2004-02-29T00:00'), yearly: true }, now)).toBe(at('2027-02-28T00:00'))
  })
  it('go up after the date, and the next one comes first', () => {
    const now = at('2026-12-29T12:00'); expect(gap(at('2026-12-27T12:00'), now)).toMatchObject({ past: true, days: 2, d: 2 }); expect(gap(at('2026-12-31T00:00'), now)).toMatchObject({ past: false, days: 2, d: 1, h: 12 })
    expect(inOrder([{ ...c, id: 'past', at: now - 1 }, { ...c, id: 'far', at: now + 9e9 }, { ...c, id: 'near', at: now + 1e6 }], now).map((x) => x.id)).toEqual(['near', 'far', 'past']); expect(partDone({ ...c, createdAt: now - 100, at: now + 100 }, now)).toBe(0.5)
  })
})

describe('timers', () => {
  it('read a length and a name in any order', () => {
    const r = (s: string) => { const x = readTimer(s); return x && [x.total / 1000, x.label] }
    expect(r('tea 4 min')).toEqual([240, 'tea']); expect(r('1h 30m laundry')).toEqual([5400, 'laundry']); expect(r('4:30 eggs')).toEqual([270, 'eggs']); expect(r('12')).toEqual([720, '']); expect(r('pasta 9')).toEqual([540, 'pasta']); expect(r('1:02:03')).toEqual([3723, '']); expect(r('90s')).toEqual([90, ''])
    expect(r('tea')).toBeNull(); expect(r('0 min')).toBeNull(); expect(r('999 hours')).toBeNull(); expect(span(3723e3)).toBe('1:02:03'); expect(span(65_430, true)).toBe('1:05.4')
  })
  it('pause, go on and get longer', () => {
    keep('timers', { id: 't', label: '', total: 60e3 }); startTimer('t'); const t = () => useThings.getState().timers[0]!
    expect(timeLeft(t(), Date.now())).toBeGreaterThan(59e3); longer('t', 60e3); expect(timeLeft(t(), Date.now())).toBeGreaterThan(119e3); expect(t().total).toBeGreaterThan(119e3)
    expect(watchTime({ had: 5, since: 10, laps: [] }, 30)).toBe(25)
  })
  it('ring once, and quietly give up on one from long ago', async () => {
    const now = Date.now(); useThings.setState({ timers: [{ id: 'a', label: 'Tea', total: 1000, endsAt: now - 10 }, { id: 'b', label: 'Old', total: 1000, endsAt: now - 86400e3 }, { id: 'c', label: 'Later', total: 1000, endsAt: now + 9999 }] })
    await checkTimers(now); await checkTimers(now); await settled()
    expect(useNotifs.getState().list.map((n) => n.title)).toEqual(['Tea: time is up']); expect(useThings.getState().timers.map((t) => [!!t.rang, !!t.endsAt])).toEqual([[true, false], [true, false], [false, true]])
  })
})

describe('time zones', () => {
  it('know the day and the distance', () => {
    const t = Date.UTC(2026, 11, 29, 20, 0)
    expect(there('Asia/Tokyo', t, 'UTC')).toEqual({ ahead: 540, day: 1, hour: 5 }); expect(there('America/Los_Angeles', Date.UTC(2026, 11, 29, 3), 'UTC')).toEqual({ ahead: -480, day: -1, hour: 19 }); expect(aheadText(330)).toBe('+5 h 30'); expect(aheadText(-480)).toBe('-8 h'); expect(aheadText(0)).toBe('Same time')
  })
  it('are found by city, also ones that are not in the list', () => { expect(findZones('san fr')[0]).toEqual({ name: 'San Francisco', zone: 'America/Los_Angeles' }); expect(findZones('tok')[0]!.zone).toBe('Asia/Tokyo'); expect(findZones('new y')[0]!.name).toBe('New York'); expect(isZone('Mars/Base')).toBe(false); for (const x of ['a', 'm', 'k']) for (const z of findZones(x, 99)) expect(isZone(z.zone), z.zone).toBe(true) })
})
it('every unit in the converter is one that sums knows', () => {
  for (const [kind, k] of Object.entries(UNIT_KINDS)) for (const a of k.units) for (const b of k.units) expect(convert(`5 ${a} in ${b}`), `${kind}: ${a} in ${b}`).not.toBeNull()
})

describe('addresses in a frame', () => {
  it('turns YouTube and Spotify links into their players', () => {
    const src = (u: string) => toEmbed(u)?.src
    const yt = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtu.be/dQw4w9WgXcQ?si=abc', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/live/dQw4w9WgXcQ']) expect(src(u), u).toBe(yt)
    expect(src('https://youtu.be/dQw4w9WgXcQ?t=1m30s')).toBe(`${yt}?start=90`); expect(src('https://www.youtube.com/playlist?list=PLabcdefghijk')).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLabcdefghijk')
    expect(src('https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy?si=x')).toBe('https://open.spotify.com/embed/album/4aawyAB9vmqN3uQ7FjRGTy'); expect(src('spotify:track:4aawyAB9vmqN3uQ7FjRGTy')).toBe('https://open.spotify.com/embed/track/4aawyAB9vmqN3uQ7FjRGTy')
    expect(src('https://www.youtube.com/watch?v="><script>')).not.toContain('embed'); expect(toEmbed('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')!.kind).toBe('page')
  })
  it('lets nothing but web addresses in, and never Pharos itself', () => {
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)//.com', 'data:text/html,x', 'file:///etc/passwd', 'app://pharos/', 'mailto:a@b.co', 'blob:https://x.com/1', 'hello', 'two words.com', '']) expect(toUrl(u), u).toBeUndefined()
    expect(toUrl('example.com')).toBe('https://example.com/'); expect(toUrl('localhost:3000/a')).toBe('https://localhost:3000/a')
    const no = (u: string) => cannotFrame(toEmbed(u)!, 'https://cardin-ia.github.io'); expect(no('http://example.com')).toMatch(/https/); expect(no('https://cardin-ia.github.io/pharos/')).toMatch(/itself/); expect(no('https://example.com')).toBeNull()
    for (const u of ['https://example.com', 'https://youtu.be/dQw4w9WgXcQ']) expect(sandbox(toEmbed(u)!)).not.toMatch(/top-navigation|popups|downloads|modals|storage-access/)
    expect(refuses(toEmbed('https://www.google.com')!)).toBe(true); expect(refuses(toEmbed('https://youtu.be/dQw4w9WgXcQ')!)).toBe(false)
  })
})

describe('a page in a frame', () => {
  it('only gives an origin of its own to players at an address made here', () => {
    const own = (u: string) => sandbox(toEmbed(u)!).includes('allow-same-origin')
    for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/playlist?list=PLabcdefghijk', 'spotify:track:4aawyAB9vmqN3uQ7FjRGTy']) expect(own(u), u).toBe(true)
    // Any of these may send itself on to our own address, where the two together would let it read what is saved.
    for (const u of ['https://example.com', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/redirect?q=https://pharos.example', 'https://www.youtube-nocookie.com/', 'https://open.spotify.com/', 'https://soundcloud.com/x']) expect(own(u), u).toBe(false)
    expect(sandbox({ kind: 'youtube', src: 'https://evil.example/', open: 'https://evil.example/', host: 'evil.example' })).not.toContain('same-origin')
  })
})

describe('nudges', () => {
  const m = 60e3
  it('wait, come once, and stay quiet in an empty room', () => {
    const here = still(null, 1000 * m); const due = (now: number, o = {}) => nudgeDue({ here, now, every: 45, ...o })
    expect(due(1044 * m)).toBeNull(); expect(due(1045 * m)).toEqual({ since: 1000 * m, had: false }); expect(due(1090 * m, { said: 1045 * m })).toBeNull(); expect(due(1045 * m, { had: 1010 * m })).toBeNull(); expect(due(9999 * m)).toBeNull(); expect(nudgeDue({ here, now: 1045 * m, every: 0 })).toBeNull()
    expect(still(here, 1009 * m).from).toBe(1000 * m); expect(still(here, 1030 * m).from).toBe(1030 * m)
  })
  it('go by the widget, the glasses so far and quiet hours', () => {
    const page = activePage(useLayout.getState()); const old = useLayout.getState().profiles; const set = { water: 30 }
    useLayout.getState().putPage({ ...page, items: [{ id: 'i', active: 0, widgets: [{ id: 'w', type: 'nudges', set }] }] })
    const now = at('2026-12-29T14:00'); const signs = () => useNotifs.getState().list.filter((n) => !n.dismissedAt).map((n) => [n.title, n.body, n.priority])
    localStorage.setItem('pharos:here', JSON.stringify({ from: now - 30 * m, seen: now - m }))
    useSettings.setState({ dnd: true }); checkEveryday(now); expect(signs()).toEqual([])
    useSettings.setState({ dnd: false }); useData.setState({ timer: { kind: 'work', total: 1, endsAt: now + 9 } }); checkEveryday(now); expect(signs()).toEqual([])
    useData.setState({ timer: null }); checkEveryday(now); checkEveryday(now + 1000); expect(signs()).toEqual([['Time for some water', '0 of 8 glasses today.', 'low']])
    localStorage.setItem('pharos:here', JSON.stringify({ from: now - 30 * m, seen: now + 31 * m })); checkEveryday(now + 31 * m); expect(signs()).toHaveLength(1)
    useLayout.setState({ profiles: old })
  })
  it('counts never go below nothing', () => { pour('water', 1); pour('water', 1); pour('water', -1); expect(useThings.getState().cups[dayKey(Date.now())]).toEqual({ water: 1 }); pour('water', -5); pour('breaks', 0, 3); expect(useThings.getState().cups[dayKey(Date.now())]).toEqual({ water: 0, breaks: 3 }) })
})

describe('applications', () => {
  const job: Job = { id: 'j', company: 'Tidewater', role: 'Intern', stage: 'saved', dates: { saved: '2026-12-01' }, follow: '2026-12-29', createdAt: 0 }
  it('put down the day of each stage once', () => {
    const now = at('2026-12-29T12:00'); const a = moveTo(job, 'applied', now); expect(a.dates).toEqual({ saved: '2026-12-01', applied: '2026-12-29' }); expect(moveTo(moveTo(a, 'interview', now), 'applied', at('2027-01-05')).dates.applied).toBe('2026-12-29')
  })
  it('bring up the follow-up on its day, once, and not after an answer', () => {
    keep('jobs', job); checkEveryday(at('2026-12-29T08:00')); expect(useNotifs.getState().list).toEqual([]); checkEveryday(at('2026-12-29T09:30')); checkEveryday(at('2026-12-29T10:30'))
    expect(useNotifs.getState().list.map((n) => n.title)).toEqual(['Follow up with Tidewater']); expect(followUps([{ ...job, stage: 'no' }])).toEqual([])
  })
})

describe('what is kept', () => {
  it('comes back where it was after Undo', () => {
    for (const id of ['a', 'b', 'c']) keep('counts', { id, title: id, at: 1, allDay: true, createdAt: 0 })
    takeOut('counts', 'b', 'b'); expect(useThings.getState().counts.map((c) => c.id)).toEqual(['a', 'c']); useUi.getState().toasts.at(-1)!.action!.run(); expect(useThings.getState().counts.map((c) => c.id)).toEqual(['a', 'b', 'c']); expect(moved([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'a', 'c').map((x) => x.id)).toEqual(['b', 'c', 'a'])
  })
  it('goes into a file and back, without pictures and without what looks like a key', async () => {
    keep('classes', course({ room: 'Hall 4', start: '2026-08-20' })); keep('jobs', { id: 'j', company: 'Tidewater', role: 'Intern', stage: 'applied', dates: { applied: '2026-12-01' }, follow: '2027-01-05', url: 'https://example.com/job', notes: 'x\ny', createdAt: 5 })
    keep('habits', { id: 'h', title: 'Read', days: [1], done: ['2026-12-28'], createdAt: 5 }); keep('goals', { id: 'g', title: 'Pages', target: 300, unit: 'pages', from: 'hand', span: 'ever', since: 5, by: '2027-02-01', step: 10, days: { '2026-12-28': 20 } }); keep('counts', { id: 'k', title: 'Home', at: 5e11, allDay: true, yearly: true, createdAt: 5 })
    write('w', 'sticky', () => ({ text: 'Hi', tint: 3 })); write('v', 'check', () => ({ items: [{ id: 'i', text: 'Milk', done: true }] })); write('l', 'links', () => ({ links: [{ id: 'q', title: 'Docs', url: 'https://example.com/' }] })); keep('zones', { id: 'z', zone: 'Asia/Tokyo', name: 'Tokyo' })
    keep('clips', { id: 'p', at: 5, kind: 'picture', name: 'x.png' }); keep('clips', { id: 't', at: 5, kind: 'text', text: 'hello' }); keep('clips', { id: 's', at: 5, kind: 'text', text: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' })
    const was = structuredClone(useThings.getState()); const { file, removed } = buildExport(true)
    const j = JSON.parse(JSON.stringify(file)); expect(removed).toBe(1); expect(JSON.stringify(j)).not.toContain('ghp_abc'); expect(buildExport(false).file).not.toHaveProperty('content')
    useThings.setState(EMPTY); const plan = planImport(j); expect(plan.left).toEqual([]); expect(plan.has).toEqual(expect.arrayContaining(['1 class', '1 application', '3 lists and sticky notes'])); await commitImport(plan)
    const now = useThings.getState(); for (const k of ['classes', 'jobs', 'habits', 'goals', 'counts', 'papers', 'zones'] as const) expect(now[k], k).toEqual(was[k]); expect(now.clips.map((c) => c.id)).toEqual(['t', 's'])
  })
  it('takes nothing from a file that it does not know', () => {
    const { things, lost } = cleanThings({
      classes: [course({}), course({ from: 700 }), { ...course({ id: 'x' }), days: ['1', 9] }, { ...course({ id: '../x' }), steps: [{ type: 'command' }], start: '2026-02-31' }], jobs: [{ company: 'A', stage: 'applied', url: 'javascript:alert(1)', dates: { applied: 'x', hired: '2026-01-01' }, __proto__: { polluted: 1 } }, { company: 'B', stage: 'hired' }],
      papers: [{ id: 'w', kind: 'links', links: [{ title: 'x', url: 'javascript:alert(1)' }, { title: 'y', url: 'https://example.com' }] }, { id: 'v', kind: 'html', text: 'x' }], zones: [{ zone: 'Mars/Base', name: 'x' }], clips: [{ kind: 'link', text: 'file:///x' }, { kind: 'picture', name: 'x' }], goals: [{ title: 'x', target: -1, from: 'hand', span: 'ever' }, { title: 'y', target: 5, from: 'toString', span: 'ever' }], timers: [{ id: 't' }], nudged: { water: 1 }, constructor: [1],
    }, () => 'new')
    expect(Object.keys(things).sort()).toEqual(['classes', 'jobs', 'papers']); expect(things.classes).toHaveLength(2); expect(things.classes![1]).toEqual({ ...course({}), id: 'new' }); expect(things.jobs).toEqual([{ id: 'new', company: 'A', role: '', stage: 'applied', dates: {}, createdAt: expect.any(Number) }])
    expect(things.papers).toEqual([{ id: 'w', kind: 'links', updatedAt: expect.any(Number), links: [{ id: 'new', title: 'y', url: 'https://example.com/' }] }]); expect(lost).toBe(10); expect(cleanThings('x', () => 'a')).toEqual({ things: {}, lost: 0 }); expect(cleanThings([1], () => 'a').things).toEqual({})
  })
  it('knows a link from text on the shelf', () => { expect(asClip(' https://example.com/a ')).toEqual({ kind: 'link', text: 'https://example.com/a' }); expect(asClip('see https://example.com')).toMatchObject({ kind: 'text' }); expect(asClip('javascript:alert(1)')).toMatchObject({ kind: 'text' }); expect(asClip('  ')).toBeNull(); drop('clips', []) })
})
it('every widget has a name, a view and a size that fits', () => {
  for (const [id, x] of Object.entries(MORE)) { expect(x.id).toBe(id); expect(x.about.length, id).toBeLessThan(70); expect(x.size.w).toBeLessThanOrEqual(12); expect(x.view).toBeTypeOf('function') }
})
