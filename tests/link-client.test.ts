import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPhone, UNSURE } from '../electron/phone'
import { connect, NoLink, pair, readAddress, type Line, type Status } from '../src/link/client'
import { cleanParts, cleanVerb, type Hub, MAY, PAGES, PARTS } from '../src/link/words'

const button = { id: 'desk', kind: 'button', label: 'Work', icon: 'zap', color: '#123abc' }
const deck = { deck: { pages: ['home'], boards: [{ id: 'home', name: 'Home', keys: [button] }] } }
const vault = { available: () => true, encrypt: (t: string) => Buffer.from(t), decrypt: (b: Buffer) => b.toString() }
const stop: (() => unknown)[] = []
afterEach(async () => { for (const f of stop.splice(0)) await f() })

async function hub() {
  let saved: unknown = []
  const act = vi.fn((_v: unknown, _d?: unknown, _once?: string): void | Promise<string | null> => {})
  const phone = createPhone({ page: '', host: '127.0.0.1', act, vault, store: { load: () => saved, save: (d) => { saved = d } } })
  let server = await phone.start(0)
  stop.push(() => server.close())
  return { phone, act, async restart() { const { port } = server; await server.close(); server = await phone.start(port) } }
}
function follow(p: Parameters<typeof connect>[0]) {
  let state: Partial<Hub> = {}
  const status: Status[] = []
  const line: Line = connect(p, { state: (x) => { state = { ...state, ...x } }, status: (s) => status.push(s) })
  stop.push(() => line.stop())
  return { line, status, state: () => state }
}

describe('a device and its computer', () => {
  it('pairs, stays up to date, presses, comes back after a restart, and hears that it was removed', async () => {
    const { phone, act, restart } = await hub()
    phone.publish(deck)
    const at = readAddress((await phone.info())!.scan)!
    const wrong = await pair(at.url, '000000' === (await phone.info())!.code ? '111111' : '000000', 'code', 'x', 'phone').catch((e) => e as NoLink)
    expect(wrong).toMatchObject({ status: 401 })
    const paired = await pair(at.url, at.secret!, 'scan', 'Phone', 'phone')
    const { line, status, state } = follow(paired)
    await vi.waitFor(() => expect(state().deck?.boards[0]!.keys).toEqual([button]))
    phone.publish({ ...deck, keys: { desk: { on: true } } })
    await vi.waitFor(() => expect(state().keys).toEqual({ desk: { on: true } }))
    expect(await line.say({ do: 'press', id: 'desk' })).toEqual({ ok: true })
    expect(await line.say({ do: 'press', id: 'gone' })).toMatchObject({ ok: false })
    expect(act.mock.calls.map(([v]) => v)).toEqual([{ do: 'press', id: 'desk' }])
    await restart()
    phone.publish(deck)
    await vi.waitFor(() => { line.wake(); expect(status).toEqual(['on', 'looking', 'on']) }, 5000)
    expect(await line.say({ do: 'press', id: 'desk' })).toEqual({ ok: true })
    await phone.revoke(paired.id)
    await vi.waitFor(() => { line.wake(); expect(status.at(-1)).toBe('removed') }, 5000)
    expect(await line.say({ do: 'press', id: 'desk' })).toMatchObject({ ok: false })
    expect(act).toHaveBeenCalledTimes(2)
  })

  it('asks again under the same name when nobody knows what came of it, and a new one after that', async () => {
    const { phone, act } = await hub()
    phone.publish(deck)
    const at = readAddress((await phone.info())!.scan)!
    const { line } = follow(await pair(at.url, at.secret!, 'scan', 'Phone', 'phone'))
    const names = () => act.mock.calls.map(([, , once]) => once)
    act.mockResolvedValueOnce(UNSURE).mockResolvedValue(null)
    // What is written down it asks by itself, so the person hears what really came of it.
    expect(await line.say({ do: 'note', text: 'Room 4' })).toEqual({ ok: true })
    expect(names()).toHaveLength(2); expect(new Set(names()).size).toBe(1)
    // A press is not sent again by itself. Pressing again is the same press, until its outcome is known.
    act.mockClear(); act.mockResolvedValueOnce(UNSURE)
    const press = () => line.say({ do: 'press', id: 'desk' })
    expect(await press()).toEqual({ ok: false, error: UNSURE })
    expect(await press()).toEqual({ ok: true }); expect(await press()).toEqual({ ok: true })
    const [a, b, c] = names()
    expect(a).toBe(b); expect(c).not.toBe(b)
  })

  it('does not trust a computer that cannot prove it is the right one', async () => {
    const { phone, act } = await hub()
    phone.publish(deck)
    const at = readAddress((await phone.info())!.scan)!
    const paired = await pair(at.url, at.secret!, 'scan', 'Phone', 'phone')
    const { line, state } = follow({ ...paired, key: 'A'.repeat(43) })
    expect(await line.say({ do: 'press', id: 'desk' })).toMatchObject({ ok: false })
    expect(state()).toEqual({})
    expect(act).not.toHaveBeenCalled()
  })

  it('reads only addresses at home', () => {
    const secret = 'a'.repeat(32)
    expect(readAddress(`http://192.168.1.5:4272/#pair=${secret}`)).toEqual({ url: 'http://192.168.1.5:4272', secret })
    expect(readAddress(' 10.0.0.2:4272 ')).toEqual({ url: 'http://10.0.0.2:4272' })
    for (const bad of ['', 'hello', '192.168.1.5', 'https://192.168.1.5:4272', 'http://evil.org:4272', 'http://8.8.8.8:4272', 'http://192.168.1.5.evil.org:80', 'http://10.0.0.1@evil.org:4272', 'javascript:alert(1)']) expect(readAddress(bad), bad).toBeNull()
  })

  it('says beforehand all that a device gets to see and do', () => {
    const words: Record<string, RegExp | null> = { look: null, pages: /pages/, deck: /buttons/, keys: /buttons/, front: /app in front/, tasks: /tasks/, dates: /dates/, reminders: /reminders/, notes: /notes/, timer: /timer/, signals: /signals/, playing: /playing/, weather: /weather/ }
    expect(Object.keys(words).sort()).toEqual([...PARTS].sort())
    for (const w of Object.values(words)) if (w) expect(MAY.sees + MAY.does).toMatch(w)
    for (const w of [/press/, /tick/, /add tasks, notes and reminders/, /timer/, /clear signals/, /music/, /pages/]) expect(MAY.does).toMatch(w)
  })

  it('takes nothing but the words it knows', () => {
    for (const bad of [null, [], 'press', { do: 'press' }, { do: 'press', id: 5 }, { do: 'slide', id: 'a', value: NaN }, { do: 'slide', id: 'a', value: 1.1 }, { do: 'task', text: '  ' }, { do: 'task', text: 'x'.repeat(201) }, { do: 'timer', minutes: 0 }, { do: 'timer', minutes: 5000 }, { do: 'media', cmd: 'format' }, { do: 'open', path: '/etc' }, { do: '__proto__' }]) expect(cleanVerb(bad)).toBeNull()
    expect(cleanVerb({ do: 'tick', id: 't', done: true, command: 'x' })).toEqual({ do: 'tick', id: 't', done: true })
    expect(cleanParts({ pages: [{ id: 'a', name: 'A', cards: ['tasks', 'tasks', 'command', 'constructor'] }], extra: 1 })).toEqual({ pages: [{ id: 'a', name: 'A', cards: ['tasks'] }] })
    expect(cleanParts({ pages: [] })).toEqual({ pages: PAGES })
    expect(cleanParts({ keys: JSON.parse('{"__proto__":{"on":true},"a":{"on":true,"run":"x"}}') }).keys).toEqual({ a: { on: true } })
  })
})
