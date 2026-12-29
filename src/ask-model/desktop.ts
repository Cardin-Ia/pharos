import { Trouble, type Answer, type Ask } from '../connect/types'
import type { Result } from '../platform/types'
import { cancelled, request, type Access, type Request } from './provider'

const pending = new Map<string, AbortController>()
/** Called only from the main window's ask bridge. Connections still cannot submit arbitrary requests. */
export async function desktopModel(a: Ask, access: Access): Promise<Result<Answer>> {
  const fail = (error: string) => ({ ok: false as const, error })
  const bad = fail('Invalid model request.')
  if (typeof a?.body !== 'string' || a.body.length > 80_000 || a.method !== 'POST') return bad
  let input: Request & { id: string }
  try { input = JSON.parse(a.body) } catch { return bad }
  if (typeof input?.id !== 'string' || !/^[\da-f-]{36}$/.test(input.id)) return bad
  if (a.url === 'model:cancel') {
    pending.get(input.id)?.abort()
    return fail(cancelled)
  }
  if (a.url !== 'model:ask' || pending.has(input.id)) return bad
  const controller = new AbortController()
  pending.set(input.id, controller)
  try {
    const result = await request(input, access, controller.signal)
    return { ok: true, data: { status: 200, text: JSON.stringify(result), headers: {} } }
  } catch (e) {
    return e instanceof Trouble ? fail(e.message) : bad
  } finally {
    pending.delete(input.id)
  }
}
