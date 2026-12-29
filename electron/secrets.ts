import { KEY_NAME } from '../src/connect/gate'
import type { Account, Result, SecretName } from '../src/platform/types'
import { jsonFile } from './files'

interface Dependencies {
  path: string
  /** The operating system's own encryption. Nothing is stored when it is missing. */
  vault: { available(): boolean; encrypt(text: string): Buffer; decrypt(data: Buffer): string }
}
const ACCOUNTS: Account[] = ['github', 'ical', 'anthropicAdmin', 'openaiAdmin', 'xaiManagement', 'gmail']
const allowed = (n: unknown): n is SecretName => typeof n === 'string' && (ACCOUNTS.includes(n as Account) || /^deck\.[\w.-]{1,120}$/.test(n) || KEY_NAME.test(n))

/** Keys go in encrypted and only main can read them back. Pages learn which ones exist and nothing else. */
export function createSecrets({ path, vault }: Dependencies) {
  const file = jsonFile<Record<string, string>>(path, {})
  // No prototype, so a name like "constructor" is never found by accident.
  let kept: Record<string, string> = Object.assign(Object.create(null), file.load())

  function put(name: string, value: string | null): Result<true> {
    try {
      const next: Record<string, string> = Object.assign(Object.create(null), kept)
      if (value === null) delete next[name]
      else {
        if (!vault.available()) return { ok: false, error: 'This computer has no safe place for keys, so it was not saved.' }
        next[name] = vault.encrypt(value).toString('base64')
      }
      file.save(next)
      kept = next
      return { ok: true, data: true }
    } catch {
      return { ok: false, error: 'The key could not be saved.' }
    }
  }
  function get(name: string): string | null {
    if (!kept[name]) return null
    try { return vault.decrypt(Buffer.from(kept[name], 'base64')) } catch { return null }
  }

  return {
    get,
    /** For main's own values, like the webhook token. Pages cannot use these names. */
    own: { clear: (name: string) => put(`main.${name}`, null), get: (name: string) => get(`main.${name}`), set: (name: string, value: string) => put(`main.${name}`, value) },
    async set(name: SecretName, value: string): Promise<Result<true>> {
      if (!allowed(name) || typeof value !== 'string' || !value || value.length > 8192) return { ok: false, error: 'That key cannot be saved.' }
      return put(name, value)
    },
    async clear(name: string) {
      if (!allowed(name) || !kept[name]) return
      const r = put(name, null)
      if (!r.ok) throw new Error(r.error)
    },
    present: () => Object.fromEntries(ACCOUNTS.map((a) => [a, !!kept[a]])) as Record<Account, boolean>,
    erase() { file.erase(); kept = Object.create(null) },
  }
}
