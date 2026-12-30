import { BRIDGE, CLIENTS } from '../src/connect/clients'
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createAsk } from '../electron/ask'
import { playback } from '../src/connect/sources/spotify'
import { lockedSignIn, redirectFor } from '../src/platform/popup'
import { loopback } from '../electron/signin'
import { answered, page } from './signin-page'
import { bearer, createSignIns, type Browser } from '../src/connect/signin'
import type { Source } from '../src/connect/types'

const api = 'https://radio.example:8443'
const service = {
  id: 'radio', name: 'Radio', signIn: {
    authorize: 'https://login.example/authorize', token: 'https://login.example/token', scopes: ['listen'], web: 'code', hosts: ['radio.example:8443'], client: 'app',
    controls: { next: () => ({ url: api + '/next', method: 'POST' }), volume: (v) => ({ url: api + '/volume?n=' + v, method: 'PUT' }) },
  },
} satisfies Pick<Source, 'id' | 'name' | 'signIn'>
const answer = (access_token: string, refresh_token?: string, expires_in = 3600) => Response.json({ access_token, refresh_token, expires_in })
function setup(visit?: Browser, patience?: number, web = false) {
  const stored = new Map<string, string>()
  const calls: { url: string; method: string; auth: string | null }[] = []
  const forms: URLSearchParams[] = []
  let login: URL
  const replies = {
    exchange: async () => answer('first-token', 'first-refresh'),
    api: async (auth: string | null) => new Response(auth, { headers: { link: encodeURIComponent(auth ?? '') } }),
  }
  const fetcher: typeof fetch = async (input, init) => {
    expect(init?.redirect).toBe('error')
    if (input === service.signIn!.token) { forms.push(init!.body as URLSearchParams); return replies.exchange() }
    const auth = new Headers(init?.headers).get('authorization')
    calls.push({ url: String(input), method: init!.method!, auth })
    return replies.api(auth)
  }
  const auth = createSignIns({
    desktop: !web, patience, sources: { radio: service }, read: (id) => stored.get(id) ?? null,
    save: (id, v) => { stored.set(id, v) }, clear: (id) => { stored.delete(id) }, fetch: fetcher,
    visit: visit ?? (async ({ address }) => {
      login = new URL(await address('https://example.org/signin.html'))
      return new URLSearchParams({ state: login.searchParams.get('state')!, code: 'allowed' })
    }),
  })
  const start = (id = 'id') => auth.signIn(id, 'radio', 'client')
  const read = (url = api, id = 'id') => auth.ask(id, { url, headers: bearer }, () => null)
  return { ...auth, start, read, stored, forms, calls, replies, login: () => login.searchParams }
}

describe('browser sign-in', () => {
  it('uses S256 and keeps the verifier out of the browser and the token out of answers', async () => {
    const t = setup()
    expect(await t.start()).toEqual({ ok: true, data: true })
    const q = t.login()
    const form = t.forms[0]!
    expect(q.get('code_challenge_method')).toBe('S256')
    expect(q.has('code_verifier')).toBe(false)
    expect(q.get('code_challenge')).toBe(createHash('sha256').update(form.get('code_verifier')!).digest('base64url'))
    expect(form.get('redirect_uri')).toBe(q.get('redirect_uri'))
    expect(form.get('code')).toBe('allowed')
    expect(JSON.stringify(await t.read())).not.toContain('first-token')
    expect(t.calls[0]!.auth).toBe('Bearer first-token')
  })
  it('refuses a different state before exchanging anything', async () => {
    const t = setup(async () => new URLSearchParams({ state: 'other', code: 'wrong' }))
    expect(await t.start()).toMatchObject({ ok: false, error: expect.stringContaining('another sign-in') })
    expect(t.forms).toHaveLength(0)
  })
  it('only hears the expected loopback path, host and state, and closes after it', async () => {
    const statuses: number[] = []
    let back = ''
    const t = setup(loopback(async (url) => {
      const q = new URL(url).searchParams
      back = q.get('redirect_uri')!
      const good = '?state=' + q.get('state') + '&code=allowed'
      for (const path of ['/other' + good, '?state=no&code=bad', good + '&state=other', good]) statuses.push((await fetch(back + path)).status)
    }))
    expect(await t.start()).toMatchObject({ ok: true })
    expect(back).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/signin$/)
    await expect(fetch(back)).rejects.toThrow()
    expect(statuses).toEqual([400, 400, 400, 200])
  })
  it('signs in to Google on the desktop by way of the website, which hands the answer to this computer alone', async () => {
    let asked: URLSearchParams | undefined, stored = ''
    const statuses: number[] = []
    const auth = createSignIns({
      sources: { gmailweb: { name: 'Gmail', signIn: { authorize: 'https://accounts.example/auth', token: 'https://oauth2.googleapis.com/token', scopes: ['mail'], web: 'token', hosts: ['gmail.example'], client: 'client' } } },
      desktop: true, fetch: (async () => { throw new Error('no exchange is needed') }) as unknown as typeof fetch, read: () => null, save: (_id, v) => { stored = v }, clear() {},
      visit: loopback(async (url) => {
        asked = new URL(url).searchParams
        const state = asked.get('state')!, at = `http://127.0.0.1:${state.split('.')[1]}/`, p = page(answered(url, 'hour'))
        await p.press()
        const form = (s: string) => new URLSearchParams({ state: s, sealed: p.sent[0]!.body.get('sealed')! })
        statuses.push((await fetch(at + '?' + form(state))).status)
        for (const s of ['x' + state, state]) statuses.push((await fetch(at, { method: 'POST', body: form(s) })).status)
      }),
    })
    expect(await auth.signIn('id', 'gmailweb', CLIENTS.google)).toEqual({ ok: true, data: true })
    expect(asked!.get('redirect_uri')).toBe(BRIDGE); expect(asked!.get('response_type')).toBe('token'); expect(asked!.has('code_challenge')).toBe(false)
    await vi.waitFor(() => expect(statuses).toEqual([400, 400, 200])); expect(JSON.parse(stored)).toMatchObject({ access: 'hour' })
  })
  it('allows only one at a time and ends on cancellation or timeout', async () => {
    const wait: Browser = ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    const t = setup(wait, 50)
    const a = t.start('id-try')
    expect(await t.start()).toMatchObject({ ok: false, error: expect.stringMatching(/already/) })
    await t.signOut('id-try')
    expect(await a).toMatchObject({ ok: false, error: expect.stringMatching(/cancelled/) })
    expect(await t.start()).toMatchObject({ ok: false, error: expect.stringMatching(/too long/) })
  })
  it('keeps a working sign-in after failed authorization and a failed trial read', async () => {
    const t = setup()
    await t.start()
    t.replies.exchange = async () => Response.json({ error: 'invalid_client', error_description: 'private' }, { status: 400 })
    expect(await t.start()).toMatchObject({ ok: false, error: expect.stringMatching(/Client ID/) })
    t.replies.exchange = async () => answer('trial-token')
    await t.start('id-try')
    t.replies.api = async () => new Response('', { status: 403 })
    expect((await t.read(api, 'id-try')).status).toBe(403)
    await t.signOut('id-try')
    await t.read()
    expect(t.calls.map((c) => c.auth)).toEqual(['Bearer trial-token', 'Bearer first-token'])
  })
  it('binds to the exact host including port before it even tries to refresh', async () => {
    const t = setup()
    t.replies.exchange = async () => answer('first-token', 'refresh', 10)
    await t.start()
    for (const url of ['https://radio.example/', 'https://radio.example.evil:8443', 'http://radio.example:8443']) await expect(t.read(url)).rejects.toThrow()
    expect(t.forms).toHaveLength(1)
    expect(t.calls).toHaveLength(0)
  })
  it('refreshes early, once for concurrent readers, and keeps the replacement refresh token', async () => {
    const t = setup()
    t.replies.exchange = async () => answer('first-token', 'first-refresh', 30)
    await t.start()
    t.replies.exchange = async () => answer('new-token', 'replacement')
    await Promise.all([t.read(), t.read()])
    expect(t.forms).toHaveLength(2)
    expect(t.calls.map((c) => c.auth)).toEqual(['Bearer new-token', 'Bearer new-token'])
    t.replies.api = async (auth) => new Response('', { status: auth === 'Bearer final-token' ? 200 : 401 })
    t.replies.exchange = async () => answer('final-token')
    await Promise.all([t.read(), t.read()])
    expect(t.forms.map((f) => f.get('refresh_token'))).toEqual([null, 'first-refresh', 'replacement'])
    expect(t.stored.get('id')).toContain('replacement')
    expect(t.calls).toHaveLength(6)
  })
  it('retries a 401 only once, then asks to sign in again', async () => {
    const t = setup()
    await t.start()
    t.replies.api = async () => new Response('', { status: 401 })
    await expect(t.read()).rejects.toThrow(/sign in again/)
    await expect(t.read()).rejects.toThrow(/sign in again/)
    expect(t.calls).toHaveLength(2)
    expect(t.stored.size).toBe(0)
  })
  it('does not bring back a disconnected session during refresh', async () => {
    const t = setup()
    t.replies.exchange = async () => answer('first-token', 'refresh', 10)
    await t.start()
    t.replies.exchange = async () => { await t.signOut('id'); return answer('late-token') }
    await expect(t.read()).rejects.toThrow(/sign in again/)
    expect(t.stored.size).toBe(0)
  })
  it('forgets a revoked grant without exposing what the service sent', async () => {
    const t = setup()
    t.replies.exchange = async () => answer('first-token', 'first-refresh', 25)
    await t.start()
    t.replies.exchange = async () => Response.json({ error: 'invalid_grant', error_description: 'first-refresh' }, { status: 400 })
    await expect(t.read()).rejects.toThrow(/sign in again/)
    expect(t.stored.size).toBe(0)
  })
  it('honors Retry-After across controls and reads', async () => {
    const t = setup()
    await t.start()
    t.replies.api = async () => new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
    expect((await t.control('id', 'radio', 'next')).ok).toBe(false)
    await expect(t.read()).rejects.toThrow(/pause/)
    expect(t.calls).toHaveLength(1)
  })
  it('only sends built-in controls with valid numbers', async () => {
    const t = setup()
    await t.start()
    for (const v of [-1, 1.1, NaN, Infinity, undefined, '1' as any]) expect((await t.control('id', 'radio', 'volume', v)).ok).toBe(false)
    for (const c of ['constructor', 'next/other', 'seek']) expect((await t.control('id', 'radio', c as any)).ok).toBe(false)
    await expect(t.ask('id', { method: 'POST', url: api, headers: bearer }, () => null)).rejects.toThrow(/only read/)
    expect((await t.control('id', 'radio', 'volume', .3)).ok).toBe(true)
    expect((await t.control('id', 'radio', 'next')).ok).toBe(true)
    expect(t.calls).toEqual([{ auth: 'Bearer first-token', url: api + '/volume?n=0.3', method: 'PUT' }, { auth: 'Bearer first-token', url: api + '/next', method: 'POST' }])
  })
})

describe('the built-in services', () => {
  it('uses the directory of the app, with a literal loopback IP for Spotify alone', () => {
    try {
      vi.stubGlobal('location', new URL('https://cardin-ia.github.io/pharos/?open=settings'))
      for (const id of ['spotify', 'gmailweb']) expect(redirectFor(id, false)).toBe('https://cardin-ia.github.io/pharos/signin.html')
      vi.stubGlobal('location', new URL('http://localhost:4196/index.html'))
      expect(redirectFor('spotify', false)).toBe('http://127.0.0.1:4196/signin.html')
      expect(redirectFor('gmailweb', false)).toBe('http://localhost:4196/signin.html')
      expect(redirectFor('spotify', true)).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/signin$/)
    } finally { vi.unstubAllGlobals() }
  })
  it('reads Spotify playback, respecting device and action restrictions', async () => {
    const item = { name: 'Test', artists: [{ name: 'Band' }], album: { name: 'Album', images: [{ url: 'https://img.example/cover' }] }, duration_ms: 9000 }
    const get = (supports_volume: boolean) => playback(async () => ({
      status: 200, headers: {}, text: JSON.stringify({ item, is_playing: false, progress_ms: 500, device: { name: 'Kitchen', volume_percent: 37, supports_volume }, actions: { disallows: { skipping_prev: true } } }),
    }))
    expect(await get(true)).toMatchObject({ playing: false, device: 'Kitchen', title: 'Test', artist: 'Band', album: 'Album', length: 9000, position: 500, cover: 'https://img.example/cover', volume: .37, can: ['toggle', 'next', 'seek', 'volume'] })
    expect(await get(false)).toMatchObject({ volume: null, can: ['toggle', 'next', 'seek'] })
    const status = (status: number) => playback(async () => ({ status, headers: { 'retry-after': '15' }, text: '' }))
    for (const n of [204, 404]) expect(await status(n)).toBeNull()
    await expect(status(401)).rejects.toThrow(/sign in again/)
    await expect(status(403)).rejects.toThrow(/User Management/)
    await expect(status(429)).rejects.toMatchObject({ wait: 15000 })
  })
  it('keeps desktop credentials private and lets only the source decide where requests go', async () => {
    const stored = new Map<string, string>()
    const ok = { ok: true, data: true } as const
    const auth: URL[] = []
    const sent: string[] = []
    let playing = false
    const links = createAsk({
      get: () => null, set: async () => ok,
      vault: {
        get: (key) => stored.get(key) ?? null, set: (key, v) => { stored.set(key, v); return ok },
        clear: (key) => { stored.delete(key); return ok },
      },
      open: async (url) => {
        const page = new URL(url)
        auth.push(page)
        const back = new URL(page.searchParams.get('redirect_uri')!)
        back.searchParams.set('state', page.searchParams.get('state')!)
        back.searchParams.set('code', 'approved')
        await fetch(back)
      },
      fetch: async (url, init) => {
        sent.push(init!.method + ' ' + url)
        if (String(url).endsWith('/token')) return answer('private-token', 'private-refresh')
        if (init!.method === 'GET') return Response.json({ is_playing: playing, item: { name: 'A track' }, device: {}, echo: new Headers(init!.headers).get('Authorization') })
        return new Response(null, { status: 204 })
      },
    })
    expect((await links.signIn('s', 'https://other.example', 'client')).ok).toBe(false)
    expect(await links.signIn('s-try', 'spotify', 'client')).toEqual(ok)
    expect(stored.size).toBe(0)
    const a = await links.ask('s-try', { url: 'https://api.spotify.com/v1/me/player', headers: bearer })
    expect(a.ok).toBe(true)
    expect(JSON.stringify(a)).not.toContain('private-token')
    expect(await links.finishSignIn('s', true)).toEqual(ok)
    expect(stored.get('signin.s')).toContain('private-refresh')
    expect((await links.ask('s', { url: 'https://api.spotify.com:8000/', headers: bearer })).ok).toBe(false)
    expect((await links.ask('s', { url: 'https://api.spotify.com/', headers: { ...bearer, 'X-HTTP-Method-Override': 'POST' } })).ok).toBe(false)
    expect(await links.control('s', 'spotify', 'toggle')).toEqual(ok)
    playing = true
    expect(await links.control('s', 'spotify', 'toggle')).toEqual(ok)
    expect(await links.control('s', 'spotify', 'seek', 2100)).toEqual(ok)
    expect(await links.control('s', 'spotify', 'volume', .32)).toEqual(ok)
    expect((await links.control('s', 'spotify', 'seek', Infinity)).ok).toBe(false)
    expect(await links.signIn('m', 'gmailweb', 'client')).toEqual(ok)
    expect((await links.control('m', 'spotify', 'next')).ok).toBe(false)
    expect(auth.map((u) => u.origin)).toEqual(['https://accounts.spotify.com', 'https://accounts.google.com'])
    expect(auth[1]!.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(auth[1]!.searchParams.get('response_type')).toBe('code')
    expect(auth[1]!.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/gmail.readonly')
    expect(sent.filter((s) => !s.startsWith('GET'))).toEqual([
      'POST https://accounts.spotify.com/api/token', 'PUT https://api.spotify.com/v1/me/player/play', 'PUT https://api.spotify.com/v1/me/player/pause',
      'PUT https://api.spotify.com/v1/me/player/seek?position_ms=2100', 'PUT https://api.spotify.com/v1/me/player/volume?volume_percent=32', 'POST https://oauth2.googleapis.com/token',
    ])
    await links.signOut('m')
    await links.signOut('s')
    expect(stored.size).toBe(0)
  })
})

describe('sign-in review', () => {
  it('opens in the click and closes the blank window when another tab has the lock', async () => {
    const close = vi.fn(), start = vi.fn()
    const open = vi.fn(() => ({ close }))
    const request = vi.fn(async (_: string, _opts: unknown, take: (lock: null) => void) => { await Promise.resolve(); return take(null) })
    try {
      vi.stubGlobal('window', { open, isSecureContext: true })
      vi.stubGlobal('navigator', { locks: { request } })
      const signing = lockedSignIn('calendar', start)
      expect(open).toHaveBeenCalledOnce()
      expect(open.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[0]!)
      await expect(signing).rejects.toThrow(/another tab/)
      expect(start).not.toHaveBeenCalled()
      expect(close).toHaveBeenCalledOnce()
    } finally { vi.unstubAllGlobals() }
  })

  it('uses a Google Desktop app secret only in token posts, including refresh', async () => {
    const forms: URLSearchParams[] = []
    const stored = new Map<string, string>()
    const ok = { ok: true, data: true } as const
    const auth = createAsk({
      get: () => null, set: async () => ok,
      vault: { get: (id) => stored.get(id) ?? null, set: (id, value) => { stored.set(id, value); return ok }, clear: (id) => { stored.delete(id); return ok } },
      open: async (url) => {
        expect(url).not.toContain('sample-secret')
        const q = new URL(url).searchParams
        const back = new URL(q.get('redirect_uri')!)
        back.search = new URLSearchParams({ state: q.get('state')!, code: 'yes' }).toString()
        await fetch(back)
      },
      fetch: async (url, init) => {
        if (url !== 'https://oauth2.googleapis.com/token') return Response.json({})
        const form = init!.body as URLSearchParams
        forms.push(form)
        return form.has('client_secret') ? answer('access', 'refresh', 15) : Response.json({ error: 'invalid_request', error_description: 'client_secret is missing.' }, { status: 400 })
      },
    })
    expect(await auth.signIn('m-try', 'gmailweb', 'client')).toMatchObject({ ok: false, error: expect.stringMatching(/Client secret/) })
    expect(await auth.signIn('m-try', 'gmailweb', 'client', 'sample-secret')).toEqual(ok)
    expect(stored.size).toBe(0)
    await auth.finishSignIn('m', true)
    expect((await auth.ask('m', { url: 'https://gmail.googleapis.com/', headers: bearer })).ok).toBe(true)
    expect(forms.map((f) => f.get('client_secret'))).toEqual([null, 'sample-secret', 'sample-secret'])
    expect(forms[2]!.get('grant_type')).toBe('refresh_token')
    await auth.signOut('m')
    expect(stored.size).toBe(0)
  })
})
