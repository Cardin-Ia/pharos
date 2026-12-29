import { afterEach, describe, expect, it, vi } from 'vitest'
import { packKey } from '../src/connect/gate'
import { desktopModel } from '../src/ask-model/desktop'
import { endpoint, failure, request, slotName, type Connection, type Provider } from '../src/ask-model/provider'

const slot = 'a'.repeat(32)
const key = 'fixture-secret'
const cloud = (provider: Provider): Connection => ({ provider, base: '', slot })
const local: Connection = { provider: 'custom', base: 'http://localhost:11434/v1', slot: '' }
const prompt = { model: 'example', question: 'What are tides?' }
const reply = { kind: 'text', text: 'A change in water level.' }
const text = JSON.stringify(reply)
const answer = { choices: [{ message: { content: text }, finish_reason: 'stop' }] }
const signal = new AbortController().signal
const fixture = (c: Connection, data: unknown, status = 200) => ({
  get: (name: string) => name === slotName(slot) ? packKey(key, [endpoint(c).host]) : null,
  fetch: vi.fn<typeof fetch>().mockImplementation(async () => Response.json(data, { status })),
})

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('asking a provider', () => {
  it.each([
    [cloud('anthropic'), 'https://api.anthropic.com/v1/models?limit=1000', 'https://api.anthropic.com/v1/messages', { data: [{ id: 'example' }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text }] }],
    [cloud('gemini'), 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', 'https://generativelanguage.googleapis.com/v1beta/models/example:generateContent', { models: [{ name: 'models/example', supportedGenerationMethods: ['generateContent'] }, { name: 'models/other', supportedGenerationMethods: ['embedContent'] }] }, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }],
    [local, 'http://localhost:11434/v1/models', 'http://localhost:11434/v1/chat/completions', { data: [{ id: 'example' }, { id: '../bad' }, { id: 'example' }] }, answer],
  ] as const)('lists and asks through $0.provider', async (connection, list, chat, ids, response) => {
    vi.stubGlobal('navigator', { onLine: true })
    const access = { ...fixture(connection, ids), web: true }
    expect(await request({ connection }, access, signal)).toEqual({ models: ['example'] })
    expect(access.fetch).toHaveBeenCalledWith(list, expect.objectContaining({ method: 'GET', body: undefined }))
    access.fetch.mockResolvedValueOnce(Response.json(response))
    expect(await request({ connection, prompt }, access, signal)).toEqual({ reply })
    expect(access.fetch).toHaveBeenCalledWith(chat, expect.objectContaining({ method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store' }))
    const init = access.fetch.mock.calls[1]![1]!
    expect(init.body).not.toContain(key)
    expect(init.body).toContain(prompt.question)
    expect(init.body).not.toContain('"schedule":')
    if (connection.provider === 'anthropic') expect(init.headers).toMatchObject({ Authorization: 'Bearer ' + key, 'anthropic-dangerous-direct-browser-access': 'true' })
    if (connection.provider === 'gemini') expect(init.headers).toMatchObject({ 'x-goog-api-key': key })
    if (connection.provider === 'custom') expect(init.headers).not.toHaveProperty('Authorization')
  })
  it('reads the answer of models that think first, and of models that fence it', async () => {
    const say = async (connection: Connection, body: unknown) => { const f = fixture(connection, body); return { r: await request({ connection, prompt }, f, signal), sent: JSON.parse(String(f.fetch.mock.calls[0]![1]!.body)) } }
    const claude = await say(cloud('anthropic'), { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text }] })
    expect(claude.r).toEqual({ reply })
    // Thinking counts against the limit too.
    expect(claude.sent.max_tokens).toBeGreaterThanOrEqual(4000)
    expect((await say(cloud('gemini'), { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'hm', thought: true }, { text }] } }] })).r).toEqual({ reply })
    expect((await say(local, { choices: [{ finish_reason: 'stop', message: { content: '```json\n' + text + '\n```' } }] })).r).toEqual({ reply })
    await expect(say(cloud('anthropic'), { stop_reason: 'end_turn', content: [{ type: 'text', text }, { type: 'tool_use' }] })).rejects.toThrow(/format/)
  })
  it('refuses private URLs, unsafe destinations and key reuse on other hosts', async () => {
    for (const base of ['https://me:pass@example.test', 'http://example.test', 'https://example.test?k=x', 'javascript:alert()', 'file:///tmp']) expect(() => endpoint({ provider: 'custom', base })).toThrow()
    const access = fixture(cloud('gemini'), {})
    await expect(request({ connection: cloud('anthropic') }, access, signal)).rejects.toThrow(/missing/)
    expect(access.fetch).not.toHaveBeenCalled()
  })
  it('refuses tool calls, leaked keys, oversized replies and empty model lists', async () => {
    for (const body of [{ choices: [{ finish_reason: 'stop', message: { content: text, tool_calls: [{}] } }] }, {}, { ...answer, more: 'x'.repeat(128001) }]) {
      await expect(request({ connection: local, prompt }, fixture(local, body), signal)).rejects.toThrow(/format|too long/)
    }
    const connection = cloud('anthropic')
    await expect(request({ connection }, fixture(connection, { data: [{ id: key }] }), signal)).rejects.toThrow(/format/)
    await expect(request({ connection }, fixture(connection, { data: [] }), signal)).rejects.toThrow(/no usable models/)
  })
  it('returns only useful errors without copying private error text', async () => {
    for (const [status, body, message] of [[401, '', /key/], [400, 'API_KEY_INVALID', /key/], [403, 'HTTP_REFERRER_BLOCKED', /website restrictions/], [403, 'origin not allowed', /blocks/], [402, '', /credit/], [400, 'credit balance', /credit/], [429, 'insufficient_quota', /credit/], [429, '', /rate limit/], [503, '', /503/]] as const) {
      const messageText = failure(status, body + key)
      expect(messageText).toMatch(message)
      expect(messageText).not.toContain(key)
      await expect(request({ connection: local }, fixture(local, { error: body + key }, status), signal)).rejects.toThrow(messageText)
    }
  })
  it('distinguishes offline and a browser hiding the reason', async () => {
    const connection = cloud('gemini')
    const access = { ...fixture(connection, {}), web: true }
    vi.stubGlobal('navigator', { onLine: false })
    await expect(request({ connection }, access, signal)).rejects.toThrow(/offline/)
    expect(access.fetch).not.toHaveBeenCalled()
    vi.stubGlobal('navigator', { onLine: true })
    access.fetch.mockRejectedValueOnce(new TypeError(key))
    await expect(request({ connection }, access, signal)).rejects.toThrow(/console.*CORS/)
  })
  it('aborts the request on timeout or cancellation', async () => {
    vi.useFakeTimers()
    const access = fixture(local, {})
    access.fetch.mockImplementation((_, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error()))))
    const job = new AbortController()
    const waiting = request({ connection: local }, access, job.signal)
    job.abort()
    await expect(waiting).rejects.toThrow(/Cancelled/)
    const timed = expect(request({ connection: local }, access, signal)).rejects.toThrow(/longer than a minute/)
    await vi.advanceTimersByTimeAsync(60_000)
    await timed
  })
  it('builds only a model request in the desktop handler and never returns the key', async () => {
    const connection = { ...local, slot }
    const access = fixture(connection, answer)
    const body = JSON.stringify({ id: crypto.randomUUID(), connection, prompt, url: 'https://other.test/' })
    expect((await desktopModel({ method: 'POST', url: 'https://other.test', body }, access)).ok).toBe(false)
    expect(access.fetch).not.toHaveBeenCalled()
    const result = await desktopModel({ method: 'POST', url: 'model:ask', body }, access)
    expect(result.ok && JSON.parse(result.data.text)).toEqual({ reply })
    expect(access.fetch).toHaveBeenCalledWith('http://localhost:11434/v1/chat/completions', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ' + key }) }))
    expect(JSON.stringify(result)).not.toContain(key)
  })
})
