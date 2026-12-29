import { chacha20poly1305 } from '@noble/ciphers/chacha.js'
import { ristretto255, ristretto255_hasher, x25519 } from '@noble/curves/ed25519.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256, sha512 } from '@noble/hashes/sha2.js'

/**
 * How a phone, or the website in a browser, talks to the desktop app. The page a hub serves over http has no crypto.subtle,
 * so this uses the audited noble libraries, the same on both sides.
 *
 * Pairing is CPace (draft-irtf-cfrg-cpace, ristretto255 with SHA-512) with the secret of the QR code or the six digits as the
 * password. Whoever listens cannot try codes on what was recorded, and whoever meddles gets one guess for each try, which the
 * hub counts. Out of it comes a key for this one device.
 *
 * After that every connection starts with a fresh x25519 exchange, proven with the device's key. What was recorded cannot
 * be read later, not even by somebody who finds that key.
 */
const text = new TextEncoder()
const words = new TextDecoder('utf-8', { fatal: true })
export const bytes = (s: string) => text.encode(s)
export const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
export const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
export function toText(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function toBytes(s: unknown, length?: number): Uint8Array {
  if (typeof s !== 'string' || !/^[\w-]*$/.test(s)) throw new Error('Not base64url')
  const b = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  if (length !== undefined && b.length !== length) throw new Error('Wrong length')
  return b
}
/** Takes as long for a near miss as for a far one. */
export function same(a: Uint8Array, b: Uint8Array) {
  let d = a.length ^ b.length
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ (b[i] ?? 0)
  return d === 0
}

/** Each part goes in with its length, so no two lists of parts can read the same. */
const sized = (b: Uint8Array) => {
  const head: number[] = []
  let n = b.length
  do { head.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7 } while (n)
  return join(Uint8Array.from(head), b)
}
const list = (...parts: Uint8Array[]) => join(...parts.map(sized))

/* ---- CPace ---- */
const DSI = bytes('CPaceRistretto255')
const BLOCK = 128
type Scalar = bigint
type Point = InstanceType<typeof ristretto255.Point>
const { Point: P } = ristretto255
const little = (b: Uint8Array) => b.reduceRight((n, x) => (n << 8n) | BigInt(x), 0n)

export function generator(password: Uint8Array, channel: Uint8Array, sid: Uint8Array): Point {
  const pad = Math.max(0, BLOCK - sized(password).length - sized(DSI).length - 1)
  return ristretto255_hasher.deriveToCurve!(sha512(list(DSI, password, new Uint8Array(pad), channel, sid))) as Point
}
export const scalar = (seed = random(64)): Scalar => { const y = little(seed) % P.Fn.ORDER; return y || scalar() }
export const share = (g: Point, y: Scalar) => g.multiply(y).toBytes()
/** The secret both sides end up with. Throws for a share that would give the secret away. */
export function agree(y: Scalar, theirs: Uint8Array, sid: Uint8Array, a: { y: Uint8Array; ad: Uint8Array }, b: { y: Uint8Array; ad: Uint8Array }) {
  const k = P.fromBytes(theirs).multiply(y)
  if (k.is0()) throw new Error('Empty share')
  return sha512(join(list(bytes('CPaceRistretto255_ISK'), sid, k.toBytes()), list(a.y, a.ad), list(b.y, b.ad)))
}

export type By = 'scan' | 'code'
/** The two sides name themselves, so one cannot be talked into playing the other. */
const PHONE = bytes('phone'), HUB = bytes('hub')
const channel = (by: By) => bytes(`pharos link 1 ${by}`)
const pairKeys = (isk: Uint8Array, sid: Uint8Array) => { const k = hkdf(sha256, isk, sid, bytes('pharos link 1 pair'), 96); return { up: k.slice(0, 32), down: k.slice(32, 64), device: k.slice(64) } }

/** The device's half of pairing. */
export function pairStart(password: string, by: By) {
  const sid = random(16)
  const y = scalar()
  const mine = share(generator(bytes(password), channel(by), sid), y)
  return {
    ask: { sid: toText(sid), y: toText(mine), by },
    finish(theirs: unknown) { const t = toBytes(theirs, 32); return pairKeys(agree(y, t, sid, { y: mine, ad: PHONE }, { y: t, ad: HUB }), sid) },
  }
}
/** The hub's half. Whether the password was right shows only once the device has proved it. */
export function pairAnswer(password: string, by: By, sidText: unknown, theirsText: unknown) {
  const sid = toBytes(sidText, 16)
  const theirs = toBytes(theirsText, 32)
  const y = scalar()
  const mine = share(generator(bytes(password), channel(by), sid), y)
  return { y: toText(mine), keys: pairKeys(agree(y, theirs, sid, { y: theirs, ad: PHONE }, { y: mine, ad: HUB }), sid) }
}

/* ---- A connection ---- */
const mark = (key: Uint8Array, ...parts: Uint8Array[]) => toText(hmac(sha256, key, list(...parts)))
export const proven = (key: Uint8Array, given: unknown, ...parts: Uint8Array[]) => typeof given === 'string' && same(bytes(mark(key, ...parts)), bytes(given))
function sessionKeys(key: Uint8Array, shared: Uint8Array, ...parts: Uint8Array[]) {
  const k = hkdf(sha256, join(shared, key), sha256(list(...parts)), bytes('pharos link 1 session'), 64)
  return { up: k.slice(0, 32), down: k.slice(32) }
}
export function openStart(id: string, key: Uint8Array) {
  const me = x25519.keygen()
  return {
    ask: { id, e: toText(me.publicKey), m: mark(key, bytes('open'), bytes(id), me.publicKey) },
    finish(r: { s?: unknown; e?: unknown; m?: unknown }) {
      const e = toBytes(r.e, 32), s = toBytes(r.s, 16)
      if (!proven(key, r.m, bytes('opened'), bytes(id), me.publicKey, e, s)) throw new Error('Not the same computer')
      return { s: r.s as string, ...sessionKeys(key, x25519.getSharedSecret(me.secretKey, e), bytes(id), me.publicKey, e, s) }
    },
  }
}
export const openAsked = (key: Uint8Array, a: { id: string; e?: unknown; m?: unknown }) => { try { return proven(key, a.m, bytes('open'), bytes(a.id), toBytes(a.e, 32)) } catch { return false } }
export function openAnswer(key: Uint8Array, id: string, theirs: unknown) {
  const e = toBytes(theirs, 32), s = random(16)
  const me = x25519.keygen()
  return { answer: { s: toText(s), e: toText(me.publicKey), m: mark(key, bytes('opened'), bytes(id), e, me.publicKey, s) }, ...sessionKeys(key, x25519.getSharedSecret(me.secretKey, e), bytes(id), e, me.publicKey, s) }
}
/** Each time a device starts listening it gets a key of its own, so numbers can start over. */
export const streamKey = (down: Uint8Array, n: number) => hkdf(sha256, down, undefined, bytes(`pharos link 1 stream ${n}`), 32)

const nonce = (n: number) => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b }
/** Closes a message under a number. A key and a number are only ever used once. `about` is not hidden, but cannot be changed. */
export const seal = (key: Uint8Array, n: number, about: string, data: unknown) => toText(chacha20poly1305(key, nonce(n), bytes(about)).encrypt(bytes(JSON.stringify(data) ?? 'null')))
/** Throws when anything about it was changed. */
export const unseal = (key: Uint8Array, n: number, about: string, sealed: unknown): unknown => JSON.parse(words.decode(chacha20poly1305(key, nonce(n), bytes(about)).decrypt(toBytes(sealed))))

/** Lets every number through once. Messages may overtake each other a little, and old ones are refused. */
export class Once {
  private top = -1
  private seen = new Set<number>()
  fresh(n: unknown): n is number { return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n > this.top - 64 && !this.seen.has(n) }
  take(n: number) {
    this.seen.add(n)
    this.top = Math.max(this.top, n)
    for (const x of this.seen) if (x <= this.top - 64) this.seen.delete(x)
  }
}
