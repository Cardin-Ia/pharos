import type { NowPlaying, PlayerCommand, Result } from '../platform/types'
import { keyName, mayAsk, packKey, ready, refuse, send, trial, waitOf } from './gate'
import { BRIDGE, CLIENTS } from './clients'
import { Trouble, type Answer, type Ask, type SignIn, type Source } from './types'

export interface Visit {
  link?: string
  state: string
  signal: AbortSignal
  address(redirect: string): Promise<string>
  /** The address for a sign-in that comes back by way of the website, to this port. */
  bridge?(port: number): Promise<string>
}
export type Browser = (visit: Visit, source: string) => Promise<URLSearchParams>
interface Dependencies {
  sources: Record<string, Pick<Source, 'name' | 'signIn'>>
  desktop: boolean
  visit: Browser
  fetch: typeof fetch
  read(link: string): string | null
  save(link: string, value: string, remember?: boolean): void
  clear(link: string): void
  current?(source: string, ask: (a: Ask) => Promise<Answer>): Promise<NowPlaying | null>
  patience?: number
}
interface Session { grant: string; source: string; client: string; secret?: string; access: string; refresh?: string; until: number }
const ended = () => new Trouble('This sign-in has ended. Open the connection and sign in again.')
const wrong = 'Check the Client ID and the redirect address in the app settings.'
const busy = 'A sign-in is already open for this connection.'
const ok = { ok: true, data: true } as const
const failed = (e: unknown): Result<true> => ({ ok: false, error: e instanceof Trouble ? e.message : 'The service could not be reached. Check your connection and try again.' })
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const
/** The key for one sign-in by way of the website. Its public half travels in the state, and only this app can open what comes back. */
export async function sealKey() {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveKey'])
  return {
    name: base64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    async open(sealed: string | null, state: string): Promise<URLSearchParams> {
      try {
        const all = Uint8Array.from(atob((sealed ?? '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
        const theirs = await crypto.subtle.importKey('raw', all.slice(0, 65), CURVE, false, [])
        const key = await crypto.subtle.deriveKey({ name: 'ECDH', public: theirs }, pair.privateKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(65, 77), additionalData: new TextEncoder().encode(state) }, key, all.slice(77))
        return new URLSearchParams(new TextDecoder().decode(plain))
      } catch { throw new Trouble('This answer belongs to another sign-in. Try again.') }
    },
  }
}
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)))
const valid = (id: string) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id)
const original = (id: string) => id.replace(/-try$/, '')

function tokens(j: any, source: string, client: string, previous?: Session): Session {
  const seconds = Number(j?.expires_in)
  if (typeof j?.access_token !== 'string' || !j.access_token || /\s/.test(j.access_token) || !Number.isFinite(seconds) || seconds <= 0) throw new Trouble('The service did not finish signing in.')
  const refresh = typeof j.refresh_token === 'string' && j.refresh_token || previous?.refresh
  return { grant: previous?.grant ?? random(), source, client, access: j.access_token, refresh, until: Date.now() + seconds * 1000 }
}

class Expired extends Trouble {}

/** The addresses and permissions come only from the built-in sources. Trials live in memory until the first read works. */
export function createSignIns(d: Dependencies) {
  const pending = new Map<string, AbortController>()
  const trials = new Map<string, Session>()
  const refreshing = new Map<string, Promise<Session>>()
  const paused = new Map<string, number>()
  const expiry = new Map<string, ReturnType<typeof setTimeout>>()
  function dropTrial(id: string) {
    clearTimeout(expiry.get(id))
    expiry.delete(id)
    trials.delete(id)
    paused.delete(id)
  }
  function config(source: string): SignIn {
    const s = typeof source === 'string' && Object.hasOwn(d.sources, source) && d.sources[source]?.signIn
    if (!s || (!d.desktop && !s.web)) throw new Trouble('This service cannot sign in here.')
    return s
  }
  function load(id: string): Session {
    if (!valid(id)) throw ended()
    if (id.endsWith('-try')) {
      const session = trials.get(id)
      if (!session) throw ended()
      return session
    }
    try {
      const s = JSON.parse(d.read(id) ?? 'null')
      if (s?.access && s.client && s.source) return s
    } catch { /* No readable sign-in. */ }
    throw ended()
  }
  function save(id: string, session: Session, remember?: boolean) {
    if (id.endsWith('-try')) {
      dropTrial(id)
      trials.set(id, session)
      expiry.set(id, setTimeout(() => dropTrial(id), 180_000))
    } else d.save(id, JSON.stringify(session), remember)
  }

  async function exchange(source: string, client: string, form: Record<string, string>, signal?: AbortSignal, previous?: Session, secret = previous?.secret) {
    const google = d.desktop && config(source).token === 'https://oauth2.googleapis.com/token'
    if (google && secret) form.client_secret = secret
    const timeout = AbortSignal.timeout(20_000)
    const r = await d.fetch(config(source).token, {
      method: 'POST', body: new URLSearchParams({ client_id: client, ...form }), redirect: 'error', credentials: 'omit',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    const j = await r.json().catch(() => null)
    if (google && j?.error && /client[_ ]secret/i.test(j.error_description) && !secret) {
      throw new Trouble('Google needs the Client secret. Copy it from the Desktop app client in Google Cloud and sign in again.')
    }
    if (google && j?.error === 'invalid_client') throw new Trouble('Check the Desktop app Client ID and Client secret in Google Cloud and sign in again.')
    if (j?.error === 'invalid_grant' && form.refresh_token) throw new Expired(ended().message)
    if (j?.error === 'invalid_client' || j?.error === 'unauthorized_client' || r.status === 401) throw new Trouble(wrong)
    if (!r.ok || j?.error) throw new Trouble(`The service could not complete sign-in (${r.status}). Try signing in again.`)
    return { ...tokens(j, source, client, previous), secret: form.client_secret }
  }

  async function signIn(id: string, source: string, client: string, secret?: string): Promise<Result<true>> {
    if (!valid(id) || !original(id) || typeof client !== 'string' || !/^[\w.-]{1,300}$/.test(client)) return failed(new Trouble(wrong))
    const link = original(id)
    if (pending.has(link) || trials.has(trial(link))) return failed(new Trouble(busy))
    const controller = new AbortController()
    pending.set(link, controller)
    const { signal } = controller
    const timer = setTimeout(() => controller.abort(new Trouble('Sign-in took too long. ' + wrong)), d.patience ?? 180_000)
    try {
      const s = config(source)
      if (secret && (typeof secret !== 'string' || secret.length > 1000)) throw new Trouble(wrong)
      if (!secret && d.desktop && s.token === 'https://oauth2.googleapis.com/token') {
        try {
          const old = load(link)
          if (old.source === source && old.client === client) secret = old.secret
        } catch { /* First sign-in. */ }
      }
      const bridged = d.desktop && s.web === 'token' && client === CLIENTS.google
      const mode = d.desktop && !bridged ? 'code' : s.web!
      let state = random()
      const verifier = random()
      let back = ''
      const address = async (redirect: string) => {
        back = redirect
        const q = new URLSearchParams({ ...s.more, client_id: client, redirect_uri: redirect, response_type: mode, scope: s.scopes.join(' '), state })
        if (mode === 'code') {
          q.set('code_challenge_method', 'S256')
          q.set('code_challenge', base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))))
        }
        return s.authorize + '?' + q
      }
      const seal = bridged ? await sealKey() : null
      let answer = await d.visit({ link, get state() { return state }, signal, address, ...(seal && { bridge: (port: number) => { state += `.${port}.${seal.name}`; return address(BRIDGE) } }) }, source)
      if (answer.getAll('state').length !== 1 || answer.get('state') !== state) throw new Trouble('This answer belongs to another sign-in. Try again.')
      if (seal) answer = await seal.open(answer.get('sealed'), state)
      if (answer.has('error')) throw new Trouble(answer.get('error') === 'access_denied' ? 'Access was refused. Sign in again to allow it.' : wrong)
      const code = answer.get('code')
      if (mode === 'code' && (!code || !back)) throw new Trouble('The service did not return a code. ' + wrong)
      const session = mode === 'code'
        ? await exchange(source, client, { grant_type: 'authorization_code', code: code!, redirect_uri: back, code_verifier: verifier }, signal, undefined, secret)
        : tokens({ access_token: answer.get('access_token'), expires_in: answer.get('expires_in') }, source, client)
      signal.throwIfAborted()
      save(id, session)
      return ok
    } catch (e) { return failed(signal.aborted ? signal.reason : e) }
    finally { clearTimeout(timer); pending.delete(link) }
  }
  async function finishSignIn(link: string, remember: boolean): Promise<Result<true>> {
    try {
      if (!valid(link) || link.endsWith('-try')) throw ended()
      save(link, load(trial(link)), remember === true)
      dropTrial(trial(link))
      paused.delete(link)
      return ok
    } catch (e) { return failed(e) }
  }
  function cancel(link: string) {
    pending.get(link)?.abort(new Trouble('Sign-in was cancelled.'))
    dropTrial(trial(link))
  }
  function forget(id: string) {
    if (id.endsWith('-try')) dropTrial(id)
    else d.clear(id)
    paused.delete(id)
  }
  function forgetIfCurrent(id: string, session: Session) {
    const current = load(id)
    if (current.grant === session.grant && current.access === session.access) forget(id)
  }
  async function signOut(id: string) {
    if (!valid(id)) return
    cancel(original(id))
    forget(id)
  }
  function stop() {
    for (const link of pending.keys()) cancel(link)
    for (const id of trials.keys()) dropTrial(id)
    paused.clear()
  }

  /** A second 401 can arrive after the first refresh already finished. Use the new token in that case. */
  function renew(id: string, before: Session): Promise<Session> {
    const going = refreshing.get(id)
    if (going) return going
    const run = async () => {
      const old = load(id)
      if (old.grant !== before.grant) throw ended()
      if (old.access !== before.access || old.until !== before.until) return old
      if (!old.refresh) throw ended()
      let next: Session
      try { next = await exchange(old.source, old.client, { grant_type: 'refresh_token', refresh_token: old.refresh }, undefined, old) }
      catch (e) {
        if (e instanceof Expired) forgetIfCurrent(id, old)
        throw e
      }
      // A disconnect or a new sign-in wins over a late answer.
      const now = load(id)
      if (now.grant !== old.grant || now.access !== old.access || now.refresh !== old.refresh) throw ended()
      save(id, next)
      return next
    }
    const task = !d.desktop && globalThis.navigator?.locks ? navigator.locks.request('pharos:renew:' + id, run) : run()
    const done = task.finally(() => refreshing.delete(id))
    refreshing.set(id, done)
    return done
  }

  async function authorized(id: string, ask: Ask, get: (name: string) => string | null, method?: 'PUT' | 'POST') {
    let s = load(id)
    const grant = s.grant
    const src = d.sources[s.source]!
    const hosts = config(s.source).hosts
    const request = () => {
      if (s.grant !== grant) throw ended()
      return ready(ask, id, (name) => name === keyName(id, 'signin') ? packKey(s.access, hosts) : get(name))
    }
    let r = request()
    const wait = (paused.get(id) ?? 0) - Date.now()
    if (wait > 0) throw new Trouble(`${src.name} asked for a pause. Try again later.`, wait)
    if (!s.refresh && s.until <= Date.now()) { forget(id); throw ended() }
    if (s.refresh && s.until <= Date.now() + 60_000) { s = await renew(id, s); r = request() }
    const sendOnce = () => send({ ...r, strict: true, method: method ?? r.method }, d.fetch)
    let a = await sendOnce()
    if (a.status === 401 && s.refresh) { s = await renew(id, s); r = request(); a = await sendOnce() }
    if (a.status === 401) {
      forgetIfCurrent(id, s)
      throw ended()
    }
    if (a.status === 429) paused.set(id, Date.now() + (waitOf(a, Date.now()) || 600_000))
    return a
  }

  async function ask(id: string, a: Ask, get: (name: string) => string | null) {
    mayAsk(a)
    if ((typeof a.url === 'string' && a.url.includes('{{signin}}')) || Object.values(a.headers ?? {}).some((v) => typeof v === 'string' && v.includes('{{signin}}'))) return authorized(id, a, get)
    return send(ready(a, id, get), d.fetch)
  }

  async function control(id: string, source: string, command: PlayerCommand, value?: number): Promise<Result<true>> {
    try {
      const controls = config(source).controls
      if (!controls || typeof command !== 'string' || !Object.hasOwn(controls, command) || !controls[command] || load(id).source !== source) throw new Trouble('This control is not available.')
      if (command === 'volume' || command === 'seek') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > (command === 'volume' ? 1 : 2147483647)) throw new Trouble('That value is out of range.')
      } else if (value !== undefined) throw new Trouble('This control takes no value.')
      const now = command === 'toggle' && d.current ? await d.current(source, (a) => ask(id, a, () => null)) : null
      const { url, method } = controls[command](value ?? 0, now)
      const a = await authorized(id, { url, headers: bearer }, () => null, method)
      if (a.status === 404) throw new Trouble('No device is active. Start playback on a device first.')
      if (a.status === 403) throw new Trouble(source === 'spotify' ? 'Control needs Spotify Premium and a device that allows it.' : 'The service refused this control.')
      if (a.status < 200 || a.status >= 300) throw refuse(d.sources[source]!.name, a, Date.now())
      return ok
    } catch (e) { return failed(e) }
  }

  return { signIn, finishSignIn, signOut, stop, ask, control }
}

export const bearer = { Authorization: 'Bearer {{signin}}' }
