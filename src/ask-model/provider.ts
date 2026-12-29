import { keyName, openKey } from '../connect/gate'
import { Trouble } from '../connect/types'
import { blankText } from '../core/secrets'
import { badReply, clean, instruction, payload, type Reply, type upcoming } from './content'

export type Provider = 'anthropic' | 'gemini' | 'custom'
export interface Connection { provider: Provider; base: string; slot: string }
export interface Prompt { model: string; question: string; schedule?: ReturnType<typeof upcoming> }
export type Result = { models: string[] } | { reply: Reply }
export const slotName = (slot: string) => keyName('model-' + slot, 'token')
const local = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
export function endpoint({ provider, base }: Pick<Connection, 'provider' | 'base'>) {
  if (provider === 'anthropic') return new URL('https://api.anthropic.com/v1/')
  if (provider === 'gemini') return new URL('https://generativelanguage.googleapis.com/v1beta/')
  const invalid = new Trouble('Use an HTTPS API base without credentials or parameters. HTTP works on localhost.')
  if (provider !== 'custom' || typeof base !== 'string' || base.length > 512 || !/^https?:\/\//i.test(base) || /[?#@\\\s{}]/.test(base) || blankText(base).found) throw invalid
  let url
  try { url = new URL(base) } catch { throw invalid }
  if (url.protocol !== 'https:' && !local(url)) throw invalid
  if (url.pathname === '/') url.pathname = '/v1/'
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url
}

export const cancelled = 'Cancelled. Nothing was saved.'
export const offline = 'You seem to be offline.'
const timeout = 'The provider took longer than a minute. Try again.'
export function failure(status: number, body: string) {
  const code = ' (' + status + ').'
  if (/HTTP_REFERRER_BLOCKED|requests from referer/i.test(body)) return 'The key does not allow requests from this site' + code + ' Check the key’s website restrictions.'
  if (/origin (?:is )?not allowed|\bcors\b|browser access/i.test(body)) return 'The provider blocks requests from this page' + code + ' Allow this site at the provider.'
  if (status === 401 || /invalid[_ ](?:api[_ ])?key|api[_ ]key[_ ](?:not valid|invalid|expired)/i.test(body)) return 'The provider rejected the key' + code + ' Check it and test again.'
  if (status === 402 || /insufficient_quota|credit balance|insufficient (?:funds|credits)|out of credits|billing[_ ](?:hard|disabled)|payment required/i.test(body)) return 'There is no credit left or billing is disabled' + code
  if (status === 429) return 'The provider’s rate limit was reached' + code + ' Wait a moment and try again.'
  if (status === 403) return 'The provider refused access' + code + ' Check key permissions and allowed sites.'
  if (status === 404) return 'The provider could not find that address or model' + code + ' Test again.'
  if (status === 400 || status === 422) return 'The provider rejected this request' + code + ' Check the address or try a different chat model.'
  return 'The provider could not answer' + code
}
export const reason = (e: unknown) => e instanceof Trouble ? e.message : 'The model connection could not be saved. Check storage on this device.'

function modelId(id: unknown, provider: Provider): id is string {
  return typeof id === 'string' && /^[\w][\w.:-]{0,159}(?:\/[\w][\w.:-]*)*$/.test(id) && id.length <= 200 && !blankText(id).found && (provider === 'custom' || !id.includes('/'))
}
function models(data: any, provider: Provider) {
  const items = provider === 'gemini' ? data?.models : data?.data
  if (!Array.isArray(items)) throw new Trouble('The provider did not return a model list. Check the API base.')
  const ids = new Set<string>()
  for (const item of items) {
    if (provider === 'gemini' && (!Array.isArray(item?.supportedGenerationMethods) || !item.supportedGenerationMethods.includes('generateContent'))) continue
    const id = provider === 'gemini' ? (typeof item.name === 'string' && item.name.startsWith('models/') && item.name.slice(7)) : item?.id
    if (modelId(id, provider)) ids.add(id)
    if (ids.size >= 1000) break
  }
  if (!ids.size) throw new Trouble('The provider returned no usable models. Check access or install a chat model.')
  return { models: [...ids] }
}

function chat({ provider, base }: Connection, p: Prompt) {
  if (!modelId(p.model, provider)) throw new Trouble('Choose a model from the list first.')
  const content = payload(p.question, p.schedule)
  // Models that think first count that against the same limit.
  const max = 8000
  if (provider === 'gemini') return {
    path: 'models/' + p.model + ':generateContent',
    body: { systemInstruction: { parts: [{ text: instruction }] }, contents: [{ role: 'user', parts: [{ text: content }] }], generationConfig: { maxOutputTokens: max, responseMimeType: 'application/json' } },
  }
  const user = { role: 'user', content }
  if (provider === 'anthropic') return { path: 'messages', body: { model: p.model, max_tokens: max, system: instruction, messages: [user] } }
  // OpenAI has a new name for the limit, and its newer models refuse the old one. Everybody else still goes by the old one.
  const limit = new URL(base).hostname === 'api.openai.com' ? { max_completion_tokens: max } : { max_tokens: max }
  return { path: 'chat/completions', body: { model: p.model, ...limit, messages: [{ role: 'system', content: instruction }, user] } }
}

function answer(data: any, provider: Provider) {
  if (provider === 'anthropic') {
    if (data?.stop_reason !== 'end_turn' || !Array.isArray(data.content)) throw badReply()
    // Newer models send their thinking along, before the answer.
    const said = data.content.filter((b: any) => b?.type !== 'thinking' && b?.type !== 'redacted_thinking')
    if (said.length !== 1 || said[0]?.type !== 'text') throw badReply()
    return clean(said[0].text)
  }
  if (provider === 'gemini') {
    const c = data?.candidates?.[0], all = c?.content?.parts, parts = Array.isArray(all) ? all.filter((x: any) => x?.thought !== true) : null
    if (!Array.isArray(data?.candidates) || data.candidates.length !== 1 || c?.finishReason !== 'STOP' || !Array.isArray(parts) || parts.length !== 1 || parts[0]?.functionCall || parts[0]?.executableCode) throw badReply()
    return clean(parts[0]?.text)
  }
  const c = data?.choices?.[0]
  if (!Array.isArray(data?.choices) || data.choices.length !== 1 || c?.finish_reason !== 'stop' || c.message?.tool_calls?.length || c.message?.function_call) throw badReply()
  return clean(c.message?.content)
}

async function read(r: Response, limit: number) {
  const reader = r.body?.getReader()
  if (!reader) return ''
  const decode = new TextDecoder()
  let body = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return body + decode.decode()
    limit -= value.length
    if (limit < 0) { void reader.cancel().catch(() => {}); throw new Trouble('The provider’s answer was too long to use.') }
    body += decode.decode(value, { stream: true })
  }
}

export interface Request { connection: Connection; prompt?: Prompt }
export interface Access { get: (name: string) => string | null; fetch: typeof fetch; web?: boolean }
/** The key never goes into a URL, a prompt, a redirect or an error message. */
export async function request({ connection, prompt }: Request, access: Access, cancel: AbortSignal): Promise<Result> {
  const { provider, slot } = connection
  const base = endpoint(connection)
  const headers: Record<string, string> = {}
  let key = ''
  if (slot) {
    if (typeof slot !== 'string' || !/^[a-f0-9]{32}$/.test(slot)) throw new Trouble('Test your key again.')
    const kept = openKey(access.get(slotName(slot)))
    if (!kept?.v || !kept.hosts.includes(base.host)) throw new Trouble('The key for this provider is missing here. Test it again in Settings.')
    key = kept.v
    if (provider === 'gemini') headers['x-goog-api-key'] = key
    else headers.Authorization = 'Bearer ' + key
  } else if (provider !== 'custom') throw new Trouble('Paste your model key first.')
  if (provider === 'anthropic') {
    headers['anthropic-version'] = '2026-10-21'
    if (access.web) headers['anthropic-dangerous-direct-browser-access'] = 'true'
  }
  const post = prompt && chat(connection, prompt)
  const path = post?.path ?? (provider === 'gemini' ? 'models?pageSize=1000' : provider === 'anthropic' ? 'models?limit=1000' : 'models')
  const body = post && JSON.stringify(post.body)
  if (body) headers['Content-Type'] = 'application/json'
  const repeats = (s: string) => !!key && (s.includes(key) || s.includes(encodeURIComponent(key)))
  if (body && repeats(body)) throw new Trouble('Remove keys before asking.')
  if (access.web && !local(base) && !navigator.onLine) throw new Trouble(offline)
  const controller = new AbortController()
  const abort = () => controller.abort()
  cancel.addEventListener('abort', abort)
  const timer = setTimeout(abort, 60_000)
  try {
    if (cancel.aborted) throw new Trouble(cancelled)
    const r = await access.fetch(new URL(path, base).href, {
      method: post ? 'POST' : 'GET', headers, body, signal: controller.signal, redirect: 'error',
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    })
    const raw = await read(r, post || !r.ok ? 128_000 : 2_000_000)
    if (controller.signal.aborted) throw new Trouble(cancelled)
    if (!r.ok) throw new Trouble(failure(r.status, raw))
    let data
    try { data = JSON.parse(raw) } catch { throw badReply() }
    if (repeats(raw)) throw badReply()
    const result = post ? { reply: answer(data, provider) } : models(data, provider)
    if (repeats(JSON.stringify(result))) throw badReply()
    return result
  } catch (e) {
    if (cancel.aborted) throw new Trouble(cancelled)
    if (controller.signal.aborted) throw new Trouble(timeout)
    if (e instanceof Trouble) throw e
    if (access.web && !navigator.onLine) throw new Trouble(offline)
    if (access.web) throw new Trouble('The provider could not be reached or the browser blocked access. Check the browser console for the exact network or CORS error.')
    throw new Trouble('The provider could not be reached. Check the address and connection.')
  } finally {
    clearTimeout(timer)
    cancel.removeEventListener('abort', abort)
  }
}
