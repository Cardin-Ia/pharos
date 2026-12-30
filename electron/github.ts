import { GITHUB } from '../src/connect/clients'
import type { Result } from '../src/platform/types'

interface Dependencies { fetch: typeof fetch; open(url: string): void; save(token: string, link?: string): Promise<Result<true>>; client?: string; wait?: (ms: number) => Promise<void>; now?: () => number }
const lost = { ok: false, error: 'GitHub could not be reached. Try again.' } as const
/** Signs in with a short code that is typed in at GitHub. The token goes straight to the vault, and the page never sees it. */
export function createGitHubSignIn({ fetch, open, save, client = GITHUB, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), now = Date.now }: Dependencies) {
  let turn = 0
  let pending: { code: string; every: number; until: number } | null = null
  const post = async (path: string, form: Record<string, string>) => {
    const r = await fetch(`https://github.com/login/${path}`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: client, ...form }).toString(), redirect: 'error', signal: AbortSignal.timeout(20_000) })
    return (await r.json()) as Record<string, unknown>
  }
  return {
    async start(): Promise<Result<{ code: string }>> {
      const mine = ++turn
      pending = null
      if (!client) return { ok: false, error: 'This version of Pharos has no GitHub sign-in yet.' }
      try {
        const j = await post('device/code', { scope: 'notifications read:user' })
        if (mine !== turn) return { ok: false, error: 'Sign-in was cancelled.' }
        if (typeof j.device_code !== 'string' || typeof j.user_code !== 'string' || !/^[\w-]{4,20}$/.test(j.user_code)) return { ok: false, error: j.error === 'device_flow_disabled' ? 'Sign-in with a code is not switched on for Pharos at GitHub.' : 'GitHub did not start the sign-in. Try again later.' }
        pending = { code: j.device_code, every: Math.max(5, Number(j.interval) || 5), until: now() + Math.min(1800, Number(j.expires_in) || 900) * 1000 }
        // The address is written here and not taken from the answer.
        open('https://github.com/login/device')
        return { ok: true, data: { code: j.user_code } }
      } catch { return lost }
    },
    async finish(link?: string): Promise<Result<true>> {
      const mine = turn
      const p = pending
      if (!p) return { ok: false, error: 'This sign-in has ended. Start again.' }
      while (now() < p.until) {
        await wait(p.every * 1000)
        if (mine !== turn || pending !== p) return { ok: false, error: 'Sign-in was cancelled.' }
        let j: Record<string, unknown>
        // One answer that got lost is no reason to start over.
        try { j = await post('oauth/access_token', { device_code: p.code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }) } catch { continue }
        if (mine !== turn || pending !== p) return { ok: false, error: 'Sign-in was cancelled.' }
        if (typeof j.access_token === 'string' && j.access_token && !/\s/.test(j.access_token)) { pending = null; return save(j.access_token, link) }
        if (j.error === 'slow_down') p.every = Math.max(p.every + 5, Number(j.interval) || 0)
        else if (j.error === 'access_denied') return { ok: false, error: 'Access was refused. Sign in again to allow it.' }
        else if (j.error !== 'authorization_pending') break
      }
      pending = null
      return { ok: false, error: 'The code ran out. Start again.' }
    },
    cancel() { turn++; pending = null },
  }
}
