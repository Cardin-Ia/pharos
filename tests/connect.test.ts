// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../electron/ask'
import { SOURCES } from '../src/connect'
import { keyName, packKey, ready, refuse, send, trial, waitOf } from '../src/connect/gate'
import { Trouble, type Answer, type Io, type Source } from '../src/connect/types'
import { readFeed } from '../src/connect/xml'
import { valuesOf } from '../src/core/options'
import { deliver } from '../src/engine/deliver'
import { useNotifs } from '../src/store/notifs'
import { looksPrivate } from '../src/core/secrets'
import { connect, dated, disconnect, dueElsewhere, facts, gather, keepKeys, loadLink, tryLink } from '../src/engine/links'
import { broughtBy, cleanLinks, useBrought, useLinks } from '../src/store/links'
import { buildExport, commitImport, planImport } from '../src/ui/io'

const kept = (keys: Record<string, [string, string[]]>) => (name: string) => { const k = Object.entries(keys).find(([n]) => keyName('l', n) === name)?.[1]; return k ? packKey(...k) : null }
const why = (fn: () => unknown) => { try { fn() } catch (e) { return e instanceof Trouble ? e.message : `bug: ${e}` } return 'went through' }

describe('a key', () => {
  const get = kept({ token: ['s3cret', ['api.school.edu']] })
  const auth = { Authorization: 'Bearer {{token}}' }
  it('goes to the host it was saved for, and nowhere else', () => {
    expect(ready({ url: 'https://api.school.edu/x', headers: auth }, 'l', get)).toMatchObject({ headers: { Authorization: 'Bearer s3cret' }, strict: true })
    for (const url of ['https://evil.com/', 'https://api.school.edu.evil.com/', 'https://evil.com/?api.school.edu', 'https://sub.api.school.edu/']) expect(why(() => ready({ url, headers: auth }, 'l', get)), url).toMatch(/address changed/)
    expect(why(() => ready({ url: 'http://api.school.edu/', headers: auth }, 'l', get))).toMatch(/https/)
    expect(why(() => ready({ url: 'https://api.school.edu@evil.com/', headers: auth }, 'l', get))).toMatch(/plain http/)
    expect(why(() => ready({ url: 'https://api.school.edu/', headers: auth }, 'other', get))).toMatch(/not on this device/)
  })
  it('cannot be used from an address, a header name or a body to say something else', () => {
    const bad = kept({ token: ['a&b=c/../x\r\nX: 1"', ['h.co']] })
    expect(ready({ url: 'https://h.co/a?k={{token}}&z=1' }, 'l', bad).url).toBe('https://h.co/a?k=a%26b%3Dc%2F..%2Fx%0D%0AX%3A%201%22&z=1')
    expect(ready({ url: 'https://h.co/', headers: { A: '{{token}}' } }, 'l', bad).headers.A).not.toMatch(/[\r\n]/)
    expect(JSON.parse(ready({ url: 'https://h.co/', method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"t":"{{token}}"}' }, 'l', bad).body!)).toEqual({ t: 'a&b=c/../x\r\nX: 1"' })
    expect(why(() => ready({ url: 'https://h.co/', headers: { 'A\nB': 'x' } }, 'l', bad))).toMatch(/name of a header/)
  })
  it('does not follow a redirect, and only http and https go out', async () => {
    const f = vi.fn(async () => new Response('ok')); await send(ready({ url: 'https://api.school.edu/', headers: auth }, 'l', get), f); expect((f.mock.calls as any)[0][1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
    for (const url of ['file:///etc/passwd', 'javascript:1', 'ftp://x/', 'nope']) expect(why(() => ready({ url }, 'l', get)), url).toMatch(/address/)
  })
  it('is kept by the desktop app under its own names only', async () => {
    const set = vi.fn(async () => ({ ok: true, data: true }) as const); const a = createAsk({ fetch, get: () => null, set })
    for (const n of ['github', 'link.x', 'link.a.b.c', 'deck.1', '__proto__']) expect((await a.keep(n, 'v', ['h.co'])).ok, n).toBe(false)
    expect((await a.keep('link.a.token', 'v', [])).ok).toBe(false); expect(set).not.toHaveBeenCalled(); expect((await a.keep('link.a.token', 'v', ['h.co'])).ok).toBe(true)
  })
})

describe('answers', () => {
  const a = (status: number, headers = {}): Answer => ({ status, text: '', headers })
  it('that are refusals become words, with the pause that was asked for', () => {
    expect(refuse('X', a(401), 0).message).toMatch(/did not accept the key/); expect(refuse('X', a(429, { 'retry-after': '30' }), 0).wait).toBe(30_000); expect(refuse('X', a(429), 0).wait).toBe(600_000)
    expect(waitOf(a(429, { 'retry-after': 'soon' }), 0)).toBe(0); expect(waitOf(a(429, { 'retry-after': '9999999' }), 0)).toBe(6 * 3600e3)
  })
  it('in an old encoding are read as they were meant', async () => {
    const f = async () => new Response(new Uint8Array([...'<?xml version="1.0" encoding="iso-8859-1"?><a>caf'].map((c) => c.charCodeAt(0)).concat(0xe9)))
    expect((await send({ url: 'https://x.co', method: 'GET', headers: {}, strict: false }, f)).text).toMatch(/café$/)
  })
  it('that are feeds lose anything that could run', () => {
    const f = readFeed('<rss><channel><title>T</title><item><title>A &lt;img src=x onerror=alert(1)&gt; b</title><link>javascript:alert(1)</link></item><item><title>Ok</title><link>https://x.co/1</link><pubDate>Tue, 29 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>')!
    expect(f.entries[0]).toMatchObject({ title: 'Ok', url: 'https://x.co/1' }); expect(f.entries[1]!.title).toBe('A b'); expect(f.entries[1]!.url).toBeUndefined()
    expect(readFeed('<feed xmlns="http://www.w3.org/2005/Atom"><title>B</title><entry><id>1</id><title>E</title><link rel="self" href="https://x.co/s"/><link href="https://x.co/e"/><updated>2026-12-29T00:00:00Z</updated></entry></feed>')!.entries[0]).toMatchObject({ id: '1', url: 'https://x.co/e' })
    expect(readFeed('<html><body>hi</body></html>')).toBeNull(); expect(readFeed('nope')).toBeNull()
  })
})

const FEED = '<rss><channel><title>T</title><item><title>One</title><guid>1</guid></item></channel></rss>'
const link = (set = {}, id = 'l1') => ({ id, source: 'feed', set: { url: 'https://x.co/rss', ...set }, keys: [], on: true, added: 1 })
describe('a connection', () => {
  beforeEach(() => { useLinks.setState({ links: [] }); vi.unstubAllGlobals() })
  it('is tried for real, and says in words what is wrong', async () => {
    vi.stubGlobal('fetch', async () => new Response(FEED)); expect(await tryLink(link())).toMatchObject({ ok: true, found: 'Found 1 entry from T' })
    vi.stubGlobal('fetch', async () => new Response('<p>', { status: 200 })); expect(await tryLink(link())).toMatchObject({ ok: false, error: expect.stringMatching(/not with a feed/) })
    vi.stubGlobal('fetch', async () => { throw new TypeError('x') }); expect(await tryLink(link())).toMatchObject({ ok: false, error: expect.stringMatching(/cannot be reached/) })
    expect(await tryLink(link({ url: 'javascript:1' }))).toMatchObject({ ok: false, error: expect.stringMatching(/not a web address/) })
  })
  it('keeps the older copy next to what went wrong, and waits before it asks again', async () => {
    const f = vi.fn(async () => new Response(FEED)); vi.stubGlobal('fetch', f); connect(link()); await loadLink('l1'); await loadLink('l1'); expect(f).toHaveBeenCalledTimes(1)
    f.mockImplementation(async () => new Response('', { status: 500 })); await loadLink('l1', true)
    expect(broughtBy('l1').data.entries).toHaveLength(1); expect(broughtBy('l1').error).toMatch(/problem of its own/); await loadLink('l1'); expect(f).toHaveBeenCalledTimes(2)
  })
  it('leaves nothing behind when it is cut, also not from an answer that was still on its way', async () => {
    let answer: ((_: Response) => void) | undefined; vi.stubGlobal('fetch', () => new Promise<Response>((r) => { answer = r })); connect(link()); const p = loadLink('l1'); await vi.waitFor(() => expect(answer).toBeDefined()); await disconnect('l1'); answer!(new Response(FEED)); await p
    expect(useLinks.getState().links).toEqual([]); expect(broughtBy('l1').data).toBeNull()
  })
  it('is not asked any more when it is cut before the question went out', async () => {
    const f = vi.fn(async () => new Response(FEED)); vi.stubGlobal('fetch', f); connect(link()); const p = loadLink('l1'); await disconnect('l1'); await p; expect(f).not.toHaveBeenCalled()
  })
  it('takes what another window already has, once that is fresh', async () => {
    const f = vi.fn(async () => new Response(FEED)); vi.stubGlobal('fetch', f); connect(link())
    const other = new BroadcastChannel('pharos:windows'); const rev = useLinks.getState().links[0]!.rev!
    let at = Date.now() - 1000
    other.onmessage = (e) => { if (e.data.missing === 'l1') other.postMessage({ brought: 'l1', rev, data: { items: [] }, note: null, at }) }
    await loadLink('l1'); expect(f).not.toHaveBeenCalled(); expect(broughtBy('l1').okAt).toBe(at)
    connect(link()); at = 5; await loadLink('l1'); expect(f).toHaveBeenCalled(); other.close(); await disconnect('l1')
  })
  it('has its key deleted with it', async () => {
    const l = { ...link({ host: 'c.edu' }, 'c1'), source: 'canvas', keys: ['token'] }; expect(await keepKeys(l, { token: 'abc' }, true)).toBeNull(); expect(localStorage.getItem('pharos:secret:link.c1.token')).toContain('"c.edu"')
    useLinks.setState({ links: [l] }); await disconnect('c1'); expect(localStorage.getItem('pharos:secret:link.c1.token')).toBeNull()
  })
  it('goes into a file without keys, and comes out of one switched off', async () => {
    useLinks.setState({ links: [{ ...link({ url: 'https://x.co/rss?token=abcdef123456' }), keys: ['k'] }] })
    const { file, removed } = buildExport(false); expect(removed).toBe(1); expect(JSON.stringify(file.links)).not.toMatch(/abcdef|keys|l1/)
    useLinks.setState({ links: [] }); const p = planImport({ ...file, links: [...file.links, { source: 'toString' }, { source: 'nope' }, null] }); expect(p.left.join()).toMatch(/3 connections/)
    await commitImport(p); expect(useLinks.getState().links).toMatchObject([{ source: 'feed', on: false, keys: [] }]); expect(planImport(file).links).toEqual([])
    expect(cleanLinks([{ source: 'feed', on: true, keys: ['x'], id: 'mine' }], () => 'new')).toMatchObject([{ id: 'new', on: false, keys: [] }])
  })
})

describe('every source', () => {
  it.each(Object.values(SOURCES).map((s) => [s.id, s] as const))('%s is complete, and its demo works everywhere it is used', (id, s) => {
    const now = Date.now(); const d = s.demo(now); const set = valuesOf(s.fields)
    expect(s.id).toBe(id); expect(s.name && s.about && s.group && s.icon).toBeTruthy(); expect(s.every).toBeGreaterThanOrEqual(1000); expect(s.found(d)).toBeTruthy()
    for (const k of s.needs ?? []) expect(s.fields).toHaveProperty(k)
    if (s.keys) expect(s.hosts, 'a key needs hosts').toBeTypeOf('function')
    for (const list of [s.news?.(d, set), s.dates?.(d, set), s.events?.(d, set), s.facts?.(d, set, now)]) { const ids = (list ?? []).map((x: any) => x.id ?? x.uid); expect(new Set(ids).size, 'ids differ').toBe(ids.length) }
    for (const x of s.dates?.(d, set) ?? []) expect(Number.isFinite(x.at)).toBe(true)
  })
  it('tells the rest of the app what is due, once for each step', async () => {
    const { checkDue } = await import('../src/engine'); const { useNotifs } = await import('../src/store/notifs')
    const now = Date.now(); useLinks.setState({ links: [{ ...link({ host: 'c.edu' }, 'c1'), source: 'canvas' }] })
    useBrought.setState({ c1: { ...broughtBy('c1'), okAt: now, data: { courses: [], notices: [], assignments: [{ id: '1', title: 'Lab', course: 'CS', at: now + 1800e3, done: false, url: 'https://c.edu/1' }, { id: '2', title: 'Old', course: 'CS', at: now + 1800e3, done: true }] } } })
    expect(dueElsewhere()).toMatchObject([{ title: 'Lab', from: 'Canvas' }]); checkDue(now); checkDue(now); await new Promise((r) => setTimeout(r, 50))
    expect(useNotifs.getState().list.filter((n) => n.source === 'Canvas')).toMatchObject([{ title: expect.stringMatching(/^Lab /), url: 'https://c.edu/1', priority: 'high' }])
  })
  it('that breaks does not take the others with it', () => {
    useLinks.setState({ links: [link()] }); expect(gather('news')).toEqual([]); expect(facts()).toEqual([]); expect(dated()).toEqual([])
  })
})

describe('what the review found', () => {
  beforeEach(() => { useLinks.setState({ links: [] }); useBrought.setState({}, true); vi.unstubAllGlobals() })
  const NOW = new Date('2026-12-29T18:00:00Z').getTime()
  /** Loads a source with made-up answers, by the start of the address. */
  const run = async (id: string, set: Record<string, unknown>, say: (url: string) => [number, unknown, Record<string, string>?], more: Partial<Io> = {}) => {
    const s = SOURCES[id] as Source; const notes: string[] = []
    const ask = async (a: any): Promise<Answer> => { const [status, body, headers = {}] = say(typeof a === 'string' ? a : a.url); return { status, headers, text: typeof body === 'string' ? body : JSON.stringify(body) } }
    const text = async (a: any) => { const r = await ask(a); if (r.status > 299) throw refuse(s.name, r, NOW); return r.text }
    const io: Io = { now: NOW, desktop: true, set: { ...valuesOf(s.fields), ...set } as any, has: () => false, ask, text, json: async (a) => JSON.parse(await text(a)), had: null, part: async (w, job, instead) => { try { return await job() } catch (e) { notes.push(`${w}: ${(e as Error).message}`); return instead } }, ...more }
    return { data: await s.load(io), notes, s, set: io.set }
  }
  it('an address that is a key by itself stays out of a file, and away from other services', async () => {
    for (const u of ['https://a.co/rss?passkey=samplePrivateFeedKey', 'https://a.co/feeds/samplePrivateFeedKey/rss', 'https://a.co/3f2a9c1e-77aa-4b1c-9d2e-0a1b2c3d4e5f.xml', 'https://u:p@a.co/x']) expect(looksPrivate(u), u).toBe(true)
    for (const u of ['https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', 'https://a.co/blog/the-old-light-on-gull-point-2026/feed', 'https://www.youtube.com/feeds/videos.xml?channel_id=UC_x5XG1OV2P6uZZ5FSM9Ttw', 'https://github.com/a/b/releases.atom']) expect(looksPrivate(u), u).toBe(false)
    useLinks.setState({ links: [link({ url: 'https://a.co/rss?passkey=samplePrivateFeedKey' })] }); const { file, removed } = buildExport(false); expect(removed).toBe(1); expect(JSON.stringify(file)).not.toContain('samplePrivate')
    await expect(run('feed', { url: 'https://a.co/rss?passkey=samplePrivateFeedKey', reader: true }, () => [200, {}])).rejects.toThrow(/not given to rss2json/)
  })
  it('a new key is tried without touching the one that works', async () => {
    const l = { ...link({ url: 'https://x.co/a' }, 's1'), source: 'service', keys: ['key'] }; const sent: any[] = []
    vi.stubGlobal('fetch', async (_: string, o: any) => { sent.push(o.headers.Authorization); return new Response(JSON.stringify({ said: o.headers.Authorization }), { status: o.headers.Authorization === 'good-key-1' ? 200 : 401 }) })
    await keepKeys(l, { key: 'good-key-1' }, true); await keepKeys(l, { key: 'wrong-key' }, false, trial('s1'))
    expect(await tryLink(l)).toMatchObject({ ok: false }); connect(l); await loadLink('s1'); expect(sent).toEqual(['wrong-key', 'good-key-1'])
    // The answer repeated the key. It is not in what is kept and told to other windows.
    expect(broughtBy('s1')).toMatchObject({ error: null, data: { json: { said: '(key)' } } })
  })
  it('connections only read, and a port is part of where a key may go', async () => {
    const f = vi.fn(async () => new Response('{}')); const a = createAsk({ fetch: f as any, get: (n) => (n === 'link.a.t' ? packKey('v', ['h.co']) : null), set: async () => ({ ok: true, data: true }) })
    for (const method of ['POST', 'DELETE']) expect(await a.ask('a', { url: 'https://h.co/', method: method as 'POST', body: 'x' })).toMatchObject({ ok: false }); expect(f).not.toHaveBeenCalled()
    expect(await a.ask('a', { url: 'https://h.co:8443/', headers: { A: '{{t}}' } })).toMatchObject({ ok: false, error: expect.stringMatching(/address changed/) })
    expect(await a.ask('a', { url: 'https://h.co/?k={{t}}' })).toMatchObject({ ok: true }); expect((f.mock.calls as any)[0][1].redirect).toBe('error')
  })
  it('an answer to an older setup is dropped, and a broken one never shows its text in the log', async () => {
    let answer: ((_: Response) => void) | undefined; vi.stubGlobal('fetch', () => new Promise<Response>((r) => { answer = r })); connect(link()); const p = loadLink('l1'); await vi.waitFor(() => expect(answer).toBeDefined())
    useLinks.setState({ links: useLinks.getState().links.map((l) => ({ ...l, rev: 5 })) }); answer!(new Response(FEED)); await p; expect(broughtBy('l1')).toMatchObject({ data: null, busy: false })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {}); vi.stubGlobal('fetch', async () => new Response('my private words', { status: 200 }))
    connect({ ...link({ server: '81384788765712384' }, 'd1'), source: 'discord' }); await loadLink('d1'); expect(broughtBy('d1').error).toMatch(/does not understand/); expect(JSON.stringify(log.mock.calls)).not.toMatch(/private/); log.mockRestore()
  })
  it('an answer of another shape is an error, not an empty list', async () => {
    const odd = () => [200, { error: 'quota' }] as [number, unknown]
    for (const [id, set] of [['builds', { repos: 'a/b' }], ['discord', { server: '81384788765712384' }], ['sports', { league: 'x/shape' }], ['valorant', {}], ['markets', { symbols: 'BTC' }]] as const) await expect(run(id, set, odd), id).rejects.toThrow(/does not understand/)
  })
  it('builds keep to what GitHub allows, wait as long as it says, and a skipped run proves nothing', async () => {
    const s = SOURCES.builds!; const ten = Array.from({ length: 10 }, (_, i) => `a/b${i}`).join(); expect((10 * 3600e3) / s.pace!({ repos: ten }, [])).toBeLessThanOrEqual(40); expect(s.pace!({ repos: ten }, ['token'])).toBe(180e3)
    await expect(run('builds', { repos: 'a/b' }, () => [403, '', { 'x-ratelimit-reset': String(NOW / 1000 + 3600) }])).rejects.toMatchObject({ wait: 3600e3 })
    const r = (id: number, conclusion: string) => ({ id, workflow_id: 1, head_branch: 'main', status: 'completed', conclusion, name: 'Test', created_at: '2026-12-29T17:00:00Z', updated_at: '2026-12-29T17:01:00Z' })
    const news = async (...c: string[]) => { const x = await run('builds', { repos: 'a/b' }, () => [200, { workflow_runs: c.map((v, i) => r(9 - i, v)) }]); return x.s.news!(x.data, x.set).map((n) => n.title) }
    expect(await news('skipped', 'failure')).toEqual(['Test failed on main']); expect(await news('success', 'skipped', 'failure')).toEqual(['Test works again on main']); expect(await news('skipped')).toEqual([]); expect(await news('success', 'success', 'failure')).toEqual([])
  })
  it('what is not known is never made up: scores, train times, changes in price', async () => {
    const side = (homeAway: string, score?: string) => ({ homeAway, score, team: { displayName: `${homeAway} team`, abbreviation: homeAway.toUpperCase() } })
    const game = (...s: (string | undefined)[]) => [200, { events: [{ id: 1, date: '2026-12-29T10:00Z', status: { type: { state: 'post' } }, competitions: [{ competitors: [side('home', s[0]), side('away', s[1])] }] }] }] as [number, unknown]
    const a = await run('sports', { league: 'x/one', teams: 'home' }, () => game()); expect(a.data.games[0].sides[0].score).toBeNull(); expect(a.s.news!(a.data, a.set)).toEqual([])
    const b = await run('sports', { league: 'x/two', teams: 'home' }, () => game('0', '3')); expect(b.s.news!(b.data, b.set)[0]!.title).toBe('Final: AWAY 3, HOME 0')
    const t = await run('bart', {}, (u) => [200, u.includes('bsa') ? { root: {} } : { root: { station: [{ name: 'X', etd: [{ destination: 'Y', abbreviation: 'Y', estimate: ['Leaving', '7', 'unknown', undefined].map((minutes) => ({ minutes })) }] }] } }]); expect(t.data.trains.map((x: any) => (x.at - NOW) / 60e3)).toEqual([0, 7])
    const m = await run('markets', { symbols: 'NVDA', move: 5 }, () => [200, { c: 100 }], { has: () => true }); expect(m.data.quotes[0]).toMatchObject({ price: 100, before: null, at: null }); expect(m.s.news!(m.data, m.set)).toEqual([])
  })
  it('one part that fails is said, and the older copy of it stays', async () => {
    const had = { station: 'X', trains: [], alerts: [{ id: '1', text: 'Delay' }] }
    const x = await run('bart', {}, (u) => (u.includes('bsa') ? [500, ''] : [200, { root: { station: { name: 'X', etd: [] } } }]), { had }); expect(x.data.alerts).toEqual(had.alerts); expect(x.notes.join()).toMatch(/^Warnings: /)
  })
  it('the days ahead are days of the calendar, also when the clock changes', async () => {
    const old = process.env.TZ; process.env.TZ = 'America/Los_Angeles'
    try { const asked: string[] = []; await run('sports', { league: 'x/dst', teams: 'a' }, (u) => { asked.push(new URL(u).searchParams.get('dates') ?? ''); return [200, { events: [] }] }, { now: new Date(2026, 2, 7, 23, 30).getTime() }); expect(asked.filter(Boolean)).toEqual(['20260308', '20260309', '20260310', '20260311', '20260312', '20260313']) } finally { process.env.TZ = old ?? Intl.DateTimeFormat().resolvedOptions().timeZone }
  })
  it('a grade that comes back to where it was is told again, and an address from Canvas cannot run anything', async () => {
    const n = (v: number) => [{ id: `g1:${v}`, of: 'g1:', title: `${v}` }]; const tell = (v: number) => deliver('grades', n(v), (x) => ({ title: x.title, source: 'Canvas', kind: 'info', priority: 'normal' }), () => ({ title: 'more', source: 'Canvas', kind: 'info', priority: 'normal' }))
    for (const v of [91, 87, 87, 91]) await tell(v); expect(useNotifs.getState().list.filter((x) => /^(87|91)$/.test(x.title)).map((x) => x.title).sort()).toEqual(['87', '91'])
    const c = await run('canvas', { host: 'c.edu' }, (u) => [200, u.includes('planner') ? [{ plannable_type: 'assignment', plannable_id: 1, plannable: { title: 'A', due_at: '2026-12-30T00:00:00Z' }, html_url: 'javascript:alert(1)' }] : []]); expect(c.data.assignments[0]).not.toHaveProperty('url')
  })
  it('a copy that could not be refreshed is not told as true right now', () => {
    const now = Date.now(); useLinks.setState({ links: [{ ...link({ host: 'c.edu' }, 'c1'), source: 'canvas' }] })
    const data = { courses: [], notices: [], assignments: [{ id: '1', title: 'Lab', course: 'CS', at: now + 9e6, done: false, late: true }] }
    useBrought.setState({ c1: { ...broughtBy('c1'), data, okAt: now - 3600e3 } }); expect(facts(now)).toHaveLength(1); expect(dueElsewhere()[0]!.asOf).toBeNull()
    useBrought.setState({ c1: { ...broughtBy('c1'), error: 'no' } }); expect(facts(now)).toEqual([]); expect(dueElsewhere()[0]!.asOf).toBe(now - 3600e3)
  })
})
