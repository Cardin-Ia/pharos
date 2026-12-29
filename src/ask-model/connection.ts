import { create } from 'zustand'
import { Trouble } from '../connect/types'
import { caps, platform } from '../platform'
import { isDemo, PREFIX } from '../platform/storage'
import { cancelled, endpoint, request, slotName, type Connection, type Prompt, type Request, type Result } from './provider'

export interface Choice extends Connection {
  remember: boolean
  model: string
  on: boolean
  share: boolean
}

// Like its key, the choice belongs to this device or just this tab. Restoring a backup cannot enable it.
const name = PREFIX + 'ask-model'
function current(): Choice | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(name) ?? localStorage.getItem(name) ?? 'null')
    if (isDemo || !c || typeof c.model !== 'string' || typeof c.slot !== 'string' || typeof c.on !== 'boolean' || typeof c.share !== 'boolean') return null
    endpoint(c)
    return c
  } catch { return null }
}

export const useModel = create<{ choice: Choice | null }>(() => ({ choice: current() }))
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (!e.key || e.key === name) useModel.setState({ choice: current() })
})

function store(c: Choice | null) {
  const before = current()
  const place = (keep: boolean) => keep ? localStorage : sessionStorage
  if (c) place(c.remember).setItem(name, JSON.stringify(c))
  if (before && before.remember !== c?.remember) place(before.remember).removeItem(name)
  useModel.setState({ choice: current() })
}
export function update(change: Partial<Pick<Choice, 'on' | 'share' | 'model'>>) {
  const c = current()
  if (c) store({ ...c, ...change })
}

const drop = async (slot?: string) => { if (slot) await platform.secrets.clear(slotName(slot)) }
export async function remove() {
  const c = current()
  if (!c) return
  update({ on: false, share: false })
  await drop(c.slot)
  if (current()?.slot === c.slot) store(null)
}

async function run(input: Request, signal: AbortSignal): Promise<Result> {
  if (signal.aborted || isDemo) throw new Trouble(cancelled)
  if (!caps.desktop) {
    const get = (key: string) => sessionStorage.getItem(PREFIX + 'secret:' + key) ?? localStorage.getItem(PREFIX + 'secret:' + key)
    return request(input, { web: true, get, fetch: (url, init) => fetch(url, init) }, signal)
  }
  const id = crypto.randomUUID()
  const abort = () => { void platform.ask('ask-model', { method: 'POST', url: 'model:cancel', body: JSON.stringify({ id }) }).catch(() => {}) }
  signal.addEventListener('abort', abort)
  try {
    const r = await platform.ask('ask-model', { method: 'POST', url: 'model:ask', body: JSON.stringify({ ...input, id }) })
    if (signal.aborted) throw new Trouble(cancelled)
    if (!r.ok) throw new Trouble(r.error.startsWith('Connections only read') ? 'This desktop build does not support model requests.' : r.error)
    return JSON.parse(r.data.text)
  } finally { signal.removeEventListener('abort', abort) }
}

/** A failed trial never replaces a working key. Changing providers resets both permissions. */
export async function testConnection(provider: Connection['provider'], base: string, pasted: string, remember: boolean, signal: AbortSignal) {
  const before = current()
  if (signal.aborted || isDemo) throw new Trouble(cancelled)
  const url = endpoint({ provider, base })
  const same = before && before.provider === provider && before.base === url.href
  const key = pasted.trim()
  if (key && !/^[!-~]{1,4000}$/.test(key)) throw new Trouble('Check the key for spaces or missing characters.')
  if (key && url.href.includes(key)) throw new Trouble('Remove the key from the API address.')
  const slot = key ? crypto.randomUUID().replaceAll('-', '') : same ? before.slot : ''
  const connection = { provider, base: url.href, slot }
  if (key) {
    const kept = await platform.keep(slotName(slot), key, [url.host], remember)
    if (!kept.ok) throw new Trouble(kept.error)
  }
  try {
    const result = await run({ connection }, signal)
    if (!('models' in result) || signal.aborted || JSON.stringify(current()) !== JSON.stringify(before)) throw new Trouble(cancelled)
    const keep = same && !key
    const model = keep && result.models.includes(before.model) ? before.model : ''
    store({ ...connection, remember: keep ? before.remember : caps.desktop || remember, model, on: !!model && !!before?.on, share: !!model && !!before?.share })
    if (before?.slot !== slot) await drop(before?.slot)
    return result.models
  } catch (e) {
    if (key && current()?.slot !== slot) await drop(slot)
    throw e
  }
}

export async function ask(choice: Choice, q: string, schedule: () => Prompt['schedule'], signal: AbortSignal) {
  if (!choice.on || !choice.model || JSON.stringify(current()) !== JSON.stringify(choice)) throw new Trouble(cancelled)
  const { provider, base, slot, model, share } = choice
  const result = await run({ connection: { provider, base, slot }, prompt: { model, question: q, ...(share && { schedule: schedule() }) } }, signal)
  if (signal.aborted || !('reply' in result) || JSON.stringify(current()) !== JSON.stringify(choice)) throw new Trouble(cancelled)
  return result.reply
}
