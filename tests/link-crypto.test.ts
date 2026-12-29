import { describe, expect, it } from 'vitest'
import { agree, bytes, generator, Once, openAnswer, openAsked, openStart, pairAnswer, pairStart, seal, share, streamKey, toBytes, toText, unseal } from '../src/link/crypto'

const hex = (s: string) => Uint8Array.from(s.replace(/\s/g, '').match(/../g)!, (x) => parseInt(x, 16))
const show = (b: Uint8Array) => Buffer.from(b).toString('hex')
const little = (s: string) => hex(s).reduceRight((n, x) => (n << 8n) | BigInt(x), 0n)

describe('the link', () => {
  // draft-irtf-cfrg-cpace-14, appendix B.3
  it('does CPace the way the draft says', () => {
    const sid = hex('7e4b4791d6a8ef019b936c79fb7f2c57')
    const g = generator(bytes('Password'), hex('6f630b425f726573706f6e6465720b415f696e69746961746f72'), sid)
    expect(show(g.toBytes())).toBe('a6fc82c3b8968fbb2e06fee81ca858586dea50d248f0c7ca6a18b0902a30b36b')
    const ya = little('da3d23700a9e5699258aef94dc060dfda5ebb61f02a5ea77fad53f4ff0976d08')
    const yb = little('d2316b454718c35362d83d69df6320f38578ed5984651435e2949762d900b80d')
    const a = { y: share(g, ya), ad: bytes('ADa') }
    const b = { y: share(g, yb), ad: bytes('ADb') }
    expect(show(a.y)).toBe('d40fb265a7abeaee7939d91a585fe59f7053f982c296ec413c624c669308f87a')
    expect(show(b.y)).toBe('08bcf6e9777a9c313a3db6daa510f2d398403319c2341bd506a92e672eb7e307')
    const isk = '4c5469a16b2364c4b944ebc1a79e51d1674ad47db26e8718154f59faebfaa52d8346f30aa58377117eb20d527f2cbc5c76381f7fd372e89df8239f87f2e02ed1'
    expect(show(agree(ya, b.y, sid, a, b))).toBe(isk)
    expect(show(agree(yb, a.y, sid, a, b))).toBe(isk)
    expect(() => agree(ya, new Uint8Array(32), sid, a, b)).toThrow()
    expect(() => agree(ya, new Uint8Array(32).fill(255), sid, a, b)).toThrow()
  })

  it('gives both sides the same key for the right code, and nothing in common for a wrong one', () => {
    const phone = pairStart('123456', 'code')
    const hub = pairAnswer('123456', 'code', phone.ask.sid, phone.ask.y)
    const mine = phone.finish(hub.y)
    expect(show(mine.device)).toBe(show(hub.keys.device))
    expect(new Set([mine.up, mine.down, mine.device].map(show)).size).toBe(3)
    for (const [code, by] of [['123457', 'code'], ['123456', 'scan']] as const) {
      const p = pairStart('123456', 'code')
      const h = pairAnswer(code, by, p.ask.sid, p.ask.y)
      const keys = p.finish(h.y)
      expect(show(keys.device)).not.toBe(show(h.keys.device))
      expect(() => unseal(h.keys.up, 0, 'pair', seal(keys.up, 0, 'pair', {}))).toThrow()
    }
  })

  it('starts each connection with new keys that only the two of them can know', () => {
    const key = new Uint8Array(32).fill(7)
    const dev = openStart('dev', key)
    expect(openAsked(key, dev.ask)).toBe(true)
    for (const bad of [{ ...dev.ask, id: 'other' }, { ...dev.ask, e: toText(new Uint8Array(32).fill(9)) }, { ...dev.ask, m: dev.ask.m.slice(1) }, { ...dev.ask, m: undefined }]) expect(openAsked(key, bad)).toBe(false)
    expect(openAsked(new Uint8Array(32).fill(8), dev.ask)).toBe(false)
    const hub = openAnswer(key, 'dev', dev.ask.e)
    const mine = dev.finish(hub.answer)
    expect([show(mine.up), show(mine.down)]).toEqual([show(hub.up), show(hub.down)])
    const again = openAnswer(key, 'dev', dev.ask.e)
    expect(show(again.up)).not.toBe(show(hub.up))
    // Somebody in between who puts in a key of their own is found out.
    expect(() => dev.finish({ ...hub.answer, e: again.answer.e })).toThrow('Not the same computer')
    expect(show(streamKey(hub.down, 1))).not.toBe(show(streamKey(hub.down, 2)))
  })

  it('refuses a message that was changed, moved or sent twice', () => {
    const key = new Uint8Array(32).fill(3)
    const wire = seal(key, 5, 'say', { do: 'press', id: 'desk' })
    expect(Buffer.from(toBytes(wire)).toString('latin1')).not.toContain('desk')
    expect(unseal(key, 5, 'say', wire)).toEqual({ do: 'press', id: 'desk' })
    const b = toBytes(wire)
    for (let i = 0; i < b.length; i++) { const c = b.slice(); c[i]! ^= 1; expect(() => unseal(key, 5, 'say', toText(c))).toThrow() }
    expect(() => unseal(key, 6, 'say', wire)).toThrow()
    expect(() => unseal(key, 5, 'hear', wire)).toThrow()
    const once = new Once()
    for (const n of [0, 2, 1, 3]) { expect(once.fresh(n)).toBe(true); once.take(n) }
    for (const n of [0, 1, 2, 3, -1, 1.5, '4', NaN, null]) expect(once.fresh(n)).toBe(false)
    once.take(1000)
    expect(once.fresh(936)).toBe(false)
    expect(once.fresh(937)).toBe(true)
  })
})
