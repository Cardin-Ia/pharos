import { desktopModel } from '../src/ask-model/desktop'
import { accounts } from '../src/connect/accounts'
import { createSignIns } from '../src/connect/signin'
import { loopback } from './signin'
import { KEY_NAME, packKey } from '../src/connect/gate'
import { Trouble, type Answer, type Ask } from '../src/connect/types'
import type { Result } from '../src/platform/types'

interface Dependencies {
  open?: (url: string) => Promise<void>
  vault?: { get(name: string): string | null; set(name: string, value: string): Result<true>; clear(name: string): Result<true> }
  fetch: typeof fetch; get(name: string): string | null; set(name: string, value: string): Promise<Result<true>>
}

/** Requests of connected services. The page says what to ask for, and the keys are put in here, where the page cannot see them. */
export function createAsk({ fetch, get, set, open, vault }: Dependencies) {
  const auth = createSignIns({
    ...accounts, desktop: true, fetch,
    visit: loopback(open ?? (async () => { throw new Trouble('No browser is available.') })),
    read: (id) => vault?.get('signin.' + id) ?? null,
    save: (id, v) => {
      const r = vault?.set('signin.' + id, v)
      if (!r?.ok) throw new Trouble(r?.error ?? 'Sign-in could not be saved.')
    },
    clear: (id) => { const r = vault?.clear('signin.' + id); if (r && !r.ok) throw new Trouble(r.error) },
  })
  return {
    ...auth,
    async ask(link: unknown, ask: Ask): Promise<Result<Answer>> {
      if (link === 'ask-model' && ask?.method === 'POST') return desktopModel(ask, { get, fetch })
      try {
        if (typeof link !== 'string') return { ok: false, error: 'That connection does not exist.' }
        return { ok: true, data: await auth.ask(link, ask, get) }
      } catch (e) {
        if (e instanceof Trouble) return { ok: false, error: e.message }
        return { ok: false, error: (e as Error).name === 'TimeoutError' ? 'It took too long to answer.' : 'It could not be reached. Check the address and your connection.' }
      }
    },
    keep: async (name: unknown, value: unknown, hosts: unknown): Promise<Result<true>> =>
      typeof name === 'string' && KEY_NAME.test(name) && typeof value === 'string' && value && value.length < 8000 && Array.isArray(hosts) && hosts.length > 0 && hosts.length < 10 && hosts.every((h) => typeof h === 'string' && h.length < 254)
        ? set(name, packKey(value, hosts as string[]))
        : { ok: false, error: 'That key cannot be saved.' },
  }
}
