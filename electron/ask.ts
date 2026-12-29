import { KEY_NAME, mayAsk, packKey, ready, send } from '../src/connect/gate'
import { Trouble, type Answer, type Ask } from '../src/connect/types'
import type { Result } from '../src/platform/types'

interface Dependencies { fetch: typeof fetch; get(name: string): string | null; set(name: string, value: string): Promise<Result<true>> }

/** Requests of connected services. The page says what to ask for, and the keys are put in here, where the page cannot see them. */
export function createAsk({ fetch, get, set }: Dependencies) {
  return {
    async ask(link: unknown, ask: Ask): Promise<Result<Answer>> {
      try {
        if (typeof link !== 'string') return { ok: false, error: 'That connection does not exist.' }
        mayAsk(ask)
        return { ok: true, data: await send(ready(ask, link, get), fetch) }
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
