import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { people } from '../src/connect/sources/gmailweb'
import type { MailItem, Result } from '../src/platform/types'

interface Dependencies {
  fetch: typeof fetch
  open(url: string): void
  load(): string | null
  save(value: string): Result<true> | Promise<Result<true>>
  patience?: number
}
interface Saved { clientId: string; clientSecret: string; refresh: string }

const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
const bad = <T>(error: string): Result<T> => ({ ok: false, error })

/** Reads a mailbox with the person's own Google client. It can only read, and the sign-in happens in their normal browser. */
export function createGmail({ fetch, open, load, save, patience = 180_000 }: Dependencies) {
  let access: { token: string; until: number } | null = null
  let stop: (() => void) | null = null

  async function token(form: Record<string, string>) {
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(20_000) })
    const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
    if (!r.ok || !j.access_token) throw new Error(j.error === 'invalid_grant' ? 'Google signed this out. Connect Gmail again.' : `Google answered ${r.status}${j.error ? ` (${j.error})` : ''}.`)
    access = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 }
    return j
  }

  async function connect(clientId: string, clientSecret: string): Promise<Result<true>> {
    stop?.()
    const verifier = randomBytes(48).toString('base64url')
    const state = randomBytes(24).toString('base64url')
    const server = createServer()
    try {
      await new Promise<void>((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes) })
      const redirect = `http://127.0.0.1:${(server.address() as { port: number }).port}`
      const code = await new Promise<string>((yes, no) => {
        const timer = setTimeout(() => no(new Error('Nobody finished the sign-in, so it was closed.')), patience)
        stop = () => { clearTimeout(timer); no(new Error('A newer sign-in replaced this one.')) }
        server.on('request', (req, res) => {
          const q = new URLSearchParams(req.url?.split('?')[1])
          const mine = q.get('state') === state
          res.writeHead(mine ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'", connection: 'close' })
          res.end(mine ? '<title>Pharos</title><p>You can close this tab and go back to Pharos.' : '<title>Pharos</title><p>This is not the sign-in Pharos started.')
          if (!mine) return
          clearTimeout(timer)
          const c = q.get('code')
          if (c) yes(c)
          else no(new Error(q.get('error') === 'access_denied' ? 'The sign-in was cancelled.' : 'Google did not finish the sign-in.'))
        })
        open(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
          client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        })}`)
      })
      const j = await token({ client_id: clientId, client_secret: clientSecret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect })
      if (!j.refresh_token) return bad('Google did not allow staying signed in. Try again.')
      return await save(JSON.stringify({ clientId, clientSecret, refresh: j.refresh_token } satisfies Saved))
    } catch (e) {
      return bad((e as Error).message)
    } finally {
      stop = null
      server.close()
    }
  }

  async function get(path: string) {
    if (!access || access.until < Date.now()) {
      const s = JSON.parse(load() ?? 'null') as Saved | null
      if (!s) throw new Error('Gmail is not connected.')
      await token({ client_id: s.clientId, client_secret: s.clientSecret, refresh_token: s.refresh, grant_type: 'refresh_token' })
    }
    const r = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${access!.token}` }, signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`Gmail answered ${r.status}.`)
    return r.json() as Promise<any>
  }

  async function read(query: string): Promise<Result<MailItem[]>> {
    try {
      const list = await get(`/messages?${new URLSearchParams({ q: query, maxResults: '20' })}`)
      const items = await Promise.all((list.messages ?? []).map(async ({ id }: { id: string }): Promise<MailItem> => {
        const m = await get(`/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject`)
        const head = (n: string) => m.payload?.headers?.find((h: { name: string }) => h.name.toLowerCase() === n)?.value ?? ''
        const plain = (t = '') => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        return { id, ...(head('to') && { who: people(head('to')) }), from: head('from').replace(/\s*<[^>]*>$/, '').replace(/^"|"$/g, ''), subject: head('subject') || '(no subject)', snippet: plain(m.snippet), at: +m.internalDate, unread: !!m.labelIds?.includes('UNREAD'), url: `https://mail.google.com/mail/#all/${id}` }
      }))
      return { ok: true, data: items }
    } catch (e) { return bad((e as Error).message) }
  }

  return { connect, fetch: read, forget: () => { access = null; stop?.() } }
}
