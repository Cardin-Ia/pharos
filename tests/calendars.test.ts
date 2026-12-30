import { pageLink } from '../src/core/callink'
// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../electron/ask'
import { distinct, midnight, pages, span } from '../src/connect/calendar'
import { plusDays } from '../src/core/numbers'
import sports from '../src/connect/sources/sports'
import { bearer } from '../src/connect/signin'
import google, { calendars } from '../src/connect/sources/gcal'
import github from '../src/connect/sources/ghnotices'
import ics from '../src/connect/sources/ics'
import outlook from '../src/connect/sources/outlook'
import type { Ask, Io, Link, Source } from '../src/connect/types'
import { alsoOn } from '../src/engine/everyday'
import { setCalendar } from '../src/engine/calendars'
import { useLive } from '../src/store/live'
import { connect, counted, disconnect, eventsElsewhere, ioFor, keepKeys, loadLink, tryLink } from '../src/engine/links'
import { redirectFor } from '../src/platform/popup'
import { broughtBy, useBrought, useLinks } from '../src/store/links'
import { buildExport } from '../src/ui/io'

const zone = process.env.TZ
afterEach(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
  vi.unstubAllGlobals()
  useLinks.setState({ links: [] })
  useBrought.setState({}, true)
})
const link = (s: Source, id = s.id): Link => ({ id, source: s.id, set: {}, on: true, keys: Object.keys(s.keys ?? {}), added: 1 })
const io = (s: Source, patch: Partial<Io> = {}): Io => ({ ...ioFor(link(s), s), now: new Date(2026, 2, 7, 12).getTime(), ...patch })
const json = (...answers: unknown[]) => vi.fn(async (_: Ask) => answers.shift() as any)
const timed = (when: string) => ({ id: when, iCalUID: 'series', summary: 'Lunch', start: { dateTime: when }, end: { dateTime: when } })
const file = (start = '20260308', end = '20260309') => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:shared', 'SUMMARY:Walk',
  'DTSTART;VALUE=DATE:' + start, 'DTEND;VALUE=DATE:' + end, 'END:VEVENT', 'END:VCALENDAR',
].join('\r\n')

describe('calendar days', () => {
  it.each([['2026-03-08', '2026-03-09', 23], ['2026-11-01', '2026-11-02', 25]] as const)('keeps %s local in all three services', async (date, next, hours) => {
    process.env.TZ = 'America/New_York'
    const now = midnight(date)
    const all = { id: 'day', iCalUID: 'shared', summary: 'Walk', start: { date }, end: { date: next } }
    const a = await google.load(io(google, { now, json: json({ items: [all] }) }))
    const b = await outlook.load(io(outlook, { now, json: json({ value: [{ id: 'ms', subject: 'Walk', isAllDay: true, start: { dateTime: date + 'T00:00:00.0000000' }, end: { dateTime: next + 'T00:00:00.0000000' } }] }) }))
    const c = await ics.load(io(ics, { now, text: async () => file(date.replaceAll('-', ''), next.replaceAll('-', '')) }))
    for (const d of [a, b, c]) {
      expect(d.events).toMatchObject([{ allDay: true, start: now, end: now + hours * 3600e3 }])
      expect(new Date(d.from).getHours()).toBe(0)
      expect(new Date(d.to).getHours()).toBe(0)
    }
    expect(a.events[0].uid).toBe(c.events[0].uid)
    connect(link(google), a)
    connect(link(outlook), b)
    connect(link(ics), c)
    expect(eventsElsewhere()).toHaveLength(1)
    expect(alsoOn(a.events)).toEqual([])
    expect(distinct([{ ...a.events[0], title: 'Other title' }], a.events)).toEqual([])
    expect(google.counts!(a, {})[0].days.get(date)).toBe(1)
  })

  it('pages the readable list separately and expands selected calendars, preserving both copies in the repeated hour', async () => {
    const list = json({ items: [{ id: 'a', primary: true, summary: 'Home' }], nextPageToken: 'more' }, { items: [{ id: 'b@example.org', summaryOverride: 'Work' }] })
    expect((await calendars(io(google, { json: list }))).choices.map((c) => c.name)).toEqual(['Home', 'Work'])
    expect(list.mock.calls[1][0].url).toContain('pageToken=more')
    const get = json({ items: [timed('2026-11-01T01:30:00-04:00'), { status: 'cancelled' }], nextPageToken: 'next+' }, { items: [timed('2026-11-01T01:30:00-05:00')] })
    const d = await google.load(io(google, { set: { calendars: 'b@example.org' }, json: get }))
    const u = new URL(get.mock.calls[1][0].url)
    expect(u.pathname).toContain('/b%40example.org/events')
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ pageToken: 'next+', singleEvents: 'true', showDeleted: 'false', timeZone: 'UTC' })
    expect(d.events).toHaveLength(2)
    expect(d.events[1].start - d.events[0].start).toBe(3600e3)
    expect(google.facts!(d, {}, d.events[0].start - 60e3)[0].text).toContain('Lunch')
    expect(google.signIn!.scopes.map((s) => s.split('/').pop())).toEqual(['calendar.events.readonly', 'calendar.calendarlist.readonly'])
  })

  it('follows Graph pages verbatim with UTC on each and omits cancelled items', async () => {
    process.env.TZ = 'Asia/Tokyo'
    const next = 'https://graph.microsoft.com/v1.0/me/calendarView?$skiptoken=a%2Fb'
    const get = json({ value: [{ isCancelled: true }], '@odata.nextLink': next }, { value: [{ id: 'a', subject: 'Office', start: { dateTime: '2026-03-11T01:00:00.0000000' }, end: { dateTime: '2026-03-11T02:00:00Z' } }] })
    const d = await outlook.load(io(outlook, { json: get, day: Date.parse('2026-09-01') }))
    expect(d.to).toBeGreaterThan(Date.parse('2026-09-01'))
    expect(d.events).toMatchObject([{ start: Date.parse('2026-03-11T01:00:00Z'), end: Date.parse('2026-03-11T02:00:00Z') }])
    expect(get.mock.calls[1][0].url).toBe(next)
    for (const [req] of get.mock.calls) expect(req.headers).toEqual({ ...bearer, Prefer: 'outlook.timezone="UTC"' })
    await expect(outlook.load(io(outlook, { json: json({ value: [], '@odata.nextLink': 'https://other.test/' }) }))).rejects.toThrow(/Microsoft/)
  })

  it.each([google, outlook])('says when $id still has another page', async (s) => {
    const get = json(...Array(pages).fill({ items: [], value: [], nextPageToken: 'n', '@odata.nextLink': 'https://graph.microsoft.com/v1.0/page' }))
    expect(s.found(await s.load(io(s, { json: get })))).toContain('10 pages')
    expect(get).toHaveBeenCalledTimes(pages)
  })

  it('keeps both calendar links in the key store, upgrades webcal and omits the addresses from exports', async () => {
    const fetcher = vi.fn(async (_url: string) => new Response(file()))
    vi.stubGlobal('fetch', fetcher)
    for (const id of ['one', 'two']) {
      const l = link(ics, id)
      await keepKeys(l, { url: 'webcal://calendar.example/' + id }, true)
      connect(l)
      expect((await tryLink(l)).ok).toBe(true)
      expect(fetcher).toHaveBeenLastCalledWith('https://calendar.example/' + id, expect.objectContaining({ credentials: 'omit' }))
    }
    expect(JSON.stringify(buildExport(true))).not.toContain('calendar.example')
    await disconnect('one')
    expect((await tryLink(link(ics, 'two'))).ok).toBe(true)
    await disconnect('two')
    await expect(ics.load(io(ics, { text: async () => '<html>Sign in</html>' }))).rejects.toThrow(/calendar/)
  })
})

describe('GitHub inbox', () => {
  it('maps only unread threads to pages, signals, statistics and facts, and respects polling headers', async () => {
    const thread = (id: number, path: string, unread = true) => ({ id: String(id), unread, reason: 'review_requested', updated_at: '2026-03-09T15:00:00Z', repository: { full_name: 'a/b' }, subject: { title: 'Fix', url: 'https://api.github.com/repos/a/b/' + path } })
    const items = [thread(1, 'pulls/42'), thread(2, 'issues/12'), thread(3, 'commits/abc123'), thread(4, 'issues/1', false)]
    const modified = 'Mon, 09 Mar 2026 15:00:00 GMT'
    const requests: Headers[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      requests.push(new Headers(init.headers))
      return requests.length === 1 ? Response.json(items, { headers: { 'Last-Modified': modified, 'X-Poll-Interval': '400' } }) : new Response(null, { status: 304 })
    })
    const l = link(github)
    await keepKeys(l, { token: 'sample-token' }, false)
    connect(l)
    await loadLink(l.id)
    await loadLink(l.id, true)
    expect(requests).toHaveLength(1)
    const f = broughtBy(l.id)
    expect(github.news!(f.data, {}).map((n) => n.url)).toEqual(['https://github.com/a/b/pull/42', 'https://github.com/a/b/issues/12', 'https://github.com/a/b/commit/abc123'])
    expect(github.news!(f.data, {})[0]).toMatchObject({ body: 'a/b · review requested', priority: 'high' })
    expect(github.facts!(f.data, {}, 0)).toHaveLength(3)
    expect([...github.counts!(f.data, {})[0].days.values()]).toEqual([3])
    useBrought.setState({ [l.id]: { ...f, okAt: Date.now() - 401000 } })
    await loadLink(l.id)
    expect(requests[1].get('if-modified-since')).toBe(modified)
    expect(broughtBy(l.id).data.notices).toEqual(f.data.notices)
    await disconnect(l.id)
  })
})

it.each([google, outlook])('uses a loopback redirect and proof key for $id on desktop', async (s) => {
  const { get } = await import('node:http')
  const ok = { ok: true, data: true } as const
  let uri = '', challenge = ''
  const forms: URLSearchParams[] = []
  const auth = createAsk({
    get: () => null, set: async () => ok,
    open: async (url) => {
      const q = new URL(url).searchParams
      uri = q.get('redirect_uri')!
      challenge = q.get('code_challenge_method')!
      const back = new URL(uri)
      back.search = new URLSearchParams({ state: q.get('state')!, code: 'sample-code' }).toString()
      get(back, { family: 4 }, (r) => r.resume())
    },
    fetch: async (_, init) => {
      forms.push(init!.body as URLSearchParams)
      return Response.json({ access_token: 'sample', expires_in: 3600 })
    },
  })
  expect(await auth.signIn('c-try', s.id, 'client', 'optional-value')).toEqual(ok)
  expect(redirectFor(s.id, true)).toBe(s === google ? '' : 'http://localhost')
  expect(uri).toMatch(s === google ? /^http:\/\/127\.0\.0\.1:\d+$/ : /^http:\/\/localhost:\d+$/)
  expect(challenge).toBe('S256')
  expect(forms[0].get('redirect_uri')).toBe(uri)
  expect(forms[0].get('code_verifier')).toBeTruthy()
  expect(forms[0].get('client_secret')).toBe(s === google ? 'optional-value' : null)
  auth.stop()
})

it('publishes one live calendar to the day view, buddies and command bar and removes only disconnected events', async () => {
  const now = Date.now()
  const a = google.demo(now), b = outlook.demo(now)
  const read = () => useLive.getState().calendar.data?.events
  try {
    connect(link(google), a)
    connect(link(outlook), b)
    connect(link(ics), a)
    expect(read()).toHaveLength(2)
    expect(counted()).toHaveLength(1)
    expect([...counted()[0].days.values()].reduce((a, b) => a + b, 0)).toBe(2)
    setCalendar({ data: a, okAt: now })
    expect(read()).toHaveLength(2)
    expect(eventsElsewhere(read())).toEqual([])
    await disconnect('outlook')
    expect(read()).toEqual(a.events)
    await disconnect('gcal')
    await disconnect('ics')
    expect(read()).toEqual(a.events)
    setCalendar()
    expect(read()).toBeUndefined()
  } finally { setCalendar() }
})

describe('matches next to calendars', () => {
  const now = Date.now()
  const feed = (data: unknown) => ({ data, error: null, note: null, busy: false, at: now, okAt: now })
  const team = { ...link(sports as Source), set: { teams: 'Celtics, Heat' } }
  it('come along without making every day look unread', () => {
    const mine = ics.demo(now)
    useLinks.setState({ links: [link(ics as Source), team] })
    useBrought.setState({ ics: feed(mine), sports: feed(sports.demo(now)) } as any)
    const cal = useLive.getState().calendar.data!
    expect([cal.from, cal.to]).toEqual([mine.from, mine.to])
    expect(cal.events.map((e) => e.title)).toEqual(expect.arrayContaining(['Rowing practice', 'BOS and MIA']))
  })
  it('do not pass for a connected calendar on their own', () => {
    useLinks.setState({ links: [team] })
    useBrought.setState({ sports: feed(sports.demo(now)) } as any)
    expect(useLive.getState().calendar.data).toBeNull()
    expect(eventsElsewhere().map((e) => e.title)).toEqual(['BOS and MIA'])
  })
})
it('reads further for a day that is looked at, and not for good', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', async () => { throw new Error('no') })
  const load = vi.spyOn(ics, 'load').mockImplementation(async (io) => { const s = span(io.now, io.day); asked.push(String(Math.ceil((s.to - io.now) / 864e5))); return { events: [], ...s } })
  try {
    useLinks.setState({ links: [link(ics as Source)] })
    const now = Date.now()
    await loadLink('ics', true, plusDays(now, 700))
    await loadLink('ics', true)
    await loadLink('ics', true, now)
    await loadLink('ics', true)
    expect(asked).toEqual(['791', '791', '91', '91'])
  } finally { load.mockRestore() }
})

describe('a calendar link', () => {
  it('that opens a page for people is told apart from one with the events', () => {
    for (const l of ['https://calendar.google.com/calendar/u/1?cid=abc', 'https://calendar.google.com/calendar/embed?src=a%40example.org', 'https://www.google.com/calendar/render', ' https://calendar.google.com/calendar/u/0/r '])
      expect(pageLink(l)).toMatch(/basic\.ics/)
    for (const l of ['https://calendar.google.com/calendar/ical/a%40example.org/private-1/basic.ics', 'webcal://p01.example.org/x', 'https://example.org/calendar/u/1?cid=abc', 'nonsense', ''])
      expect(pageLink(l)).toBeUndefined()
  })
})
