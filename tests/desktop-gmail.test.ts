import { createHash } from 'node:crypto'
import { request } from 'node:http'
import { describe, expect, it } from 'vitest'
import { createGmail } from '../electron/gmail'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function setup(visit: (back: (q: Record<string, string>) => Promise<Response>, state: string) => void, patience = 2000) {
  const calls: { url: string; body: URLSearchParams | null; auth: string | null }[] = []
  let saved: string | null = null
  let asked: URL | null = null
  const gmail = createGmail({
    patience,
    fetch: (async (input: string, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, body: (init?.body as URLSearchParams) ?? null, auth: new Headers(init?.headers).get('authorization') })
      if (url.startsWith('https://oauth2.googleapis.com/token')) return json({ access_token: 'short', refresh_token: 'long', expires_in: 3600 })
      if (url.includes('/messages?')) return json({ messages: [{ id: 'm1' }] })
      if (url.includes('/messages/m1')) return json({ snippet: 'We&#39;d like &amp;lt;b&amp;gt;', internalDate: '1700000000000', labelIds: ['UNREAD'], payload: { headers: [{ name: 'From', value: '"Ada L" <ada@example.com>' }, { name: 'Subject', value: 'Your application' }] } })
      return json({}, 404)
    }) as typeof fetch,
    open(url) {
      asked = new URL(url)
      const back = (q: Record<string, string>) => fetch(`${asked!.searchParams.get('redirect_uri')}/?${new URLSearchParams(q)}`)
      visit(back, asked.searchParams.get('state')!)
    },
    load: () => saved, save: (v) => { saved = v; return { ok: true, data: true } },
  })
  return { gmail, calls, saved: () => saved, asked: () => asked! }
}

describe('gmail', () => {
  it('survives a visit that is not a proper address', async () => {
    const t = setup(async (back, state) => {
      const { port } = new URL(t.asked().searchParams.get('redirect_uri')!)
      const status = await new Promise((yes, no) => { request({ host: '127.0.0.1', port, path: '//' }, (r) => { r.resume(); yes(r.statusCode) }).on('error', no).end() })
      expect(status).toBe(400)
      await back({ state, code: 'good' })
    })
    expect(await t.gmail.connect('id', 'secret')).toEqual({ ok: true, data: true })
  })

  it('asks to read only, proves the sign-in is its own, and keeps the long token', async () => {
    let forged = 0
    const t = setup(async (back, state) => { forged = (await back({ state: 'someone-else', code: 'evil' })).status; await back({ state, code: 'good' }) })
    expect(await t.gmail.connect('id', 'secret')).toEqual({ ok: true, data: true })
    expect(forged).toBe(400)
    expect(t.asked().searchParams.get('scope')).toBe('https://www.googleapis.com/auth/gmail.readonly')
    expect(t.asked().searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    const sent = t.calls[0].body!
    expect(sent.get('code')).toBe('good')
    expect(createHash('sha256').update(sent.get('code_verifier')!).digest('base64url')).toBe(t.asked().searchParams.get('code_challenge'))
    expect(JSON.parse(t.saved()!)).toEqual({ clientId: 'id', clientSecret: 'secret', refresh: 'long' })
  })
  it('reads messages as plain text', async () => {
    const t = setup((back, state) => void back({ state, code: 'good' }))
    await t.gmail.connect('id', 'secret')
    expect(await t.gmail.fetch('is:unread')).toEqual({ ok: true, data: [{ id: 'm1', from: 'Ada L', subject: 'Your application', snippet: "We'd like &lt;b&gt;", at: 1700000000000, unread: true, url: 'https://mail.google.com/mail/#all/m1' }] })
    expect(t.calls.at(-1)!.auth).toBe('Bearer short')
  })
  it('says so when it is cancelled, forgotten about or not connected', async () => {
    expect(await setup((back, state) => void back({ state, error: 'access_denied' })).gmail.connect('a', 'b')).toEqual({ ok: false, error: 'The sign-in was cancelled.' })
    const slow = setup(() => {}, 50)
    expect((await slow.gmail.connect('a', 'b')).ok).toBe(false)
    expect(slow.saved()).toBe(null)
    expect(await slow.gmail.fetch('x')).toEqual({ ok: false, error: 'Gmail is not connected.' })
  })
})
