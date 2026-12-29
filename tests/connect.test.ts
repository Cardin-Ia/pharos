// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../electron/ask'
import { SOURCES } from '../src/connect'
import { keyName, packKey, ready, refuse, send, waitOf } from '../src/connect/gate'
import { Trouble, type Answer } from '../src/connect/types'
import { readFeed } from '../src/connect/xml'
import { valuesOf } from '../src/core/options'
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
    let answer = (_: Response) => {}; vi.stubGlobal('fetch', () => new Promise<Response>((r) => { answer = r })); connect(link()); const p = loadLink('l1'); await new Promise((r) => setTimeout(r)); await disconnect('l1'); answer(new Response(FEED)); await p
    expect(useLinks.getState().links).toEqual([]); expect(broughtBy('l1').data).toBeNull()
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
