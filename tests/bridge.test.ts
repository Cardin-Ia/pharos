import { afterEach, expect, it } from 'vitest'
import { loopback } from '../electron/signin'
import { CLIENTS } from '../src/connect/clients'
import { createSignIns } from '../src/connect/signin'
import gmailweb from '../src/connect/sources/gmailweb'
import { answered, page } from './signin-page'

const was = CLIENTS.google
afterEach(() => { CLIENTS.google = was })
const start = (visit: (url: string) => Promise<void>) => {
  CLIENTS.google = 'app.example'
  const kept = new Map<string, string>()
  const auth = createSignIns({ desktop: true, patience: 3000, sources: { gmailweb }, read: (id) => kept.get(id) ?? null, save: (id, v) => { kept.set(id, v) }, clear: (id) => { kept.delete(id) }, fetch: async () => { throw new Error('nothing to ask') }, visit: loopback(visit) })
  return { kept, done: auth.signIn('id', 'gmailweb', 'app.example') }
}

it('hands the sign-in to the app only after a press, and locked with the key of that app', async () => {
  let seen = ''
  const { kept, done } = start(async (url) => {
    const p = page(answered(url))
    await new Promise((ok) => setTimeout(ok, 30)); expect(p.sent).toHaveLength(0)
    await p.press(); expect(p.sent).toHaveLength(1)
    const { action, body } = p.sent[0]!
    seen = decodeURIComponent(String(body)); expect(action).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
    expect((await fetch(action, { method: 'POST', body })).status).toBe(200)
  })
  expect(await done).toEqual({ ok: true, data: true })
  expect(seen).not.toContain('the-token'); expect([...kept.values()].join()).toContain('the-token')
})
it('takes nothing that was not locked with that key', async () => {
  for (const sealed of [undefined, 'AAAA']) {
    const { kept, done } = start(async (url) => {
      const state = new URL(url).searchParams.get('state')!
      await fetch(`http://127.0.0.1:${state.split('.')[1]}/`, { method: 'POST', body: new URLSearchParams({ state, access_token: 'forged', expires_in: '3599', ...(sealed && { sealed }) }) })
    })
    expect(await done).toMatchObject({ ok: false }); expect(kept.size).toBe(0)
  }
})
it('sends nothing for a state the app did not make', () => {
  for (const state of ['x', 'a'.repeat(43) + '.4000', 'a'.repeat(43) + '.99999.' + 'b'.repeat(87)]) expect(page('https://example.org/signin.html#' + new URLSearchParams({ state, access_token: 'the-token' })).press()).toBeUndefined()
})
