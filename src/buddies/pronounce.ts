/** Turns a line into the sounds the natural voices are written in. The word list comes with their download. */
export type Said = string | Record<string, string | null>
export type Dictionary = (word: string) => string | undefined

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = '. . twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
export function count(n: number): string {
  if (n < 20) return ONES[n]!
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : '')
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1000, 'thousand'], [100, 'hundred']] as const) if (n >= size) return `${count(Math.floor(n / size))} ${name}${n % size ? ` ${count(n % size)}` : ''}`
  return ''
}
const ODD: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }
const nth = (n: number) => count(n).replace(/\w+$/, (w) => ODD[w] ?? (w.endsWith('y') ? `${w.slice(0, -1)}ieth` : `${w}th`))
const year = (n: number) => (n >= 2000 && n < 2010) || n % 1000 === 0 ? count(n) : `${count(Math.floor(n / 100))} ${n % 100 === 0 ? 'hundred' : n % 100 < 10 ? `oh ${ONES[n % 100]}` : count(n % 100)}`
/** Longer numbers are codes and not amounts, so their digits are read one by one. */
const digits = (s: string) => [...s].map((d) => ONES[+d]).join(' ')
const whole = (s: string) => { const plain = s.replace(/,/g, ''); return plain.length > 12 || (plain.length > 1 && plain[0] === '0') ? digits(plain) : count(+plain) }
const some = (n: string, one: string) => `${whole(n)} ${one}${+n.replace(/,/g, '') === 1 ? '' : 's'}`

const SHORT: Record<string, string> = { 'mr.': 'mister', 'mrs.': 'missus', 'dr.': 'doctor', 'prof.': 'professor', 'vs.': 'versus', vs: 'versus', 'etc.': 'et cetera', 'e.g.': 'for example', 'i.e.': 'that is', 'no.': 'number', mins: 'minutes', hrs: 'hours', approx: 'approximately' }
const UNITS: Record<string, string> = { min: 'minute', h: 'hour', hr: 'hour', s: 'second', sec: 'second', mm: 'millimeter', cm: 'centimeter', km: 'kilometer', kg: 'kilogram', mb: 'megabyte', gb: 'gigabyte', tb: 'terabyte' }
const COINS: Record<string, [string, string]> = { $: ['dollar', 'cent'], '€': ['euro', 'cent'], '£': ['pound', 'penny'] }

/** Numbers, times, money and short forms the way they are said. */
export function inWords(text: string): string {
  return text.normalize('NFKC').replace(/[‘’]/g, "'").replace(/\s*[–—]\s*|\s+-+\s+/g, ', ')
    .replace(/\S+/g, (w) => SHORT[w.toLowerCase()] ?? w)
    .replace(/\b(\d{1,2}):(\d\d)\b(?:\s*([ap])\.?m\b\.?)?/gi, (_, h: string, m: string, half?: string) => `${count(+h)}${m === '00' ? (half ? '' : +h > 12 || +h === 0 ? ' hundred' : " o'clock") : ` ${+m < 10 ? 'oh ' : ''}${count(+m)}`}${half ? ` ${half.toUpperCase()}M` : ''}`)
    .replace(/\b(\d{1,2})\s*([ap])\.?m\b/gi, (_, h: string, half: string) => `${count(+h)} ${half.toUpperCase()}M`)
    .replace(/([$€£])(\d[\d,]*)(?:\.(\d\d))?(?!\.?\d)(\s?(?:k|m|bn)\b)?/gi, (_, c: string, n: string, cents?: string, big?: string) => { const [a, b] = COINS[c]!; return big ? `${whole(n)} ${{ k: 'thousand', m: 'million', bn: 'billion' }[big.trim().toLowerCase()]} ${a}s` : `${some(n, a)}${cents && +cents ? ` and ${b === 'penny' ? `${count(+cents)} pence` : some(cents, b)}` : ''}` })
    .replace(/(\d)(k|m|bn)\b/gi, (_, d: string, u: string) => `${d} ${{ k: 'thousand', m: 'million', bn: 'billion' }[u.toLowerCase()]}`)
    .replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_, n: string) => nth(+n))
    .replace(/(\d)\s?(min|hr|h|sec|s|mm|cm|km|kg|mb|gb|tb)\b/gi, (_, d: string, u: string, at: number, all: string) => `${d} ${UNITS[u.toLowerCase()]}${d === '1' && !/[\d.,]/.test(all[at - 1] ?? ' ') ? '' : 's'}`)
    .replace(/(^|[\s(])-(?=\d)/g, '$1minus ').replace(/%/g, ' percent').replace(/&/g, ' and ').replace(/(\d)\s*\+\s*(?=\d)/g, '$1 plus ').replace(/@/g, ' at ')
    .replace(/\d[\d,]*\.\d+(?:\.\d+)*/g, (n) => n.split('.').map((p, i) => (i ? digits(p) : whole(p))).join(' point '))
    .replace(/\b(1[1-9]|20)\d\d\b(?!,\d)/g, (n) => year(+n))
    .replace(/\d[\d,]*/g, (n) => `${whole(n.replace(/,+$/, ''))}${/,+$/.exec(n)?.[0] ?? ''}`)
    .replace(/\s+/g, ' ').trim()
}

/** What to do with a word nobody wrote down. English spelling is not fair, but most names come out close. Longest first. */
const LETTERS: [string, string][] = Object.entries({
  tion: 'ʃən', sion: 'ʒən', ture: 'ʧəɹ', ough: 'O', eigh: 'A', igh: 'I', tch: 'ʧ', dge: 'ʤ', sch: 'sk', ous: 'əs', air: 'ɛɹ', ear: 'ɪɹ', eer: 'ɪɹ', oor: 'ɔɹ', our: 'Wəɹ',
  ch: 'ʧ', sh: 'ʃ', th: 'θ', ph: 'f', wh: 'w', ck: 'k', ng: 'ŋ', qu: 'kw', gh: 'ɡ', kn: 'n', wr: 'ɹ', ee: 'i', ea: 'i', oo: 'u', ou: 'W', ow: 'O', oi: 'Y', oy: 'Y', ai: 'A', ay: 'A', au: 'ɔ', aw: 'ɔ', oa: 'O', ie: 'i', ei: 'A', ey: 'i', ew: 'u', ue: 'u', ar: 'ɑɹ', er: 'əɹ', ir: 'ɜɹ', or: 'ɔɹ', ur: 'ɜɹ', ce: 'sɛ', ci: 'sɪ', cy: 'sI', ge: 'ʤɛ', gi: 'ʤɪ',
  a: 'æ', b: 'b', c: 'k', d: 'd', e: 'ɛ', f: 'f', g: 'ɡ', h: 'h', i: 'ɪ', j: 'ʤ', k: 'k', l: 'l', m: 'm', n: 'n', o: 'ɑ', p: 'p', q: 'k', r: 'ɹ', s: 's', t: 't', u: 'ʌ', v: 'v', w: 'w', x: 'ks', y: 'i', z: 'z',
}).sort((a, b) => b[0].length - a[0].length)
const LONG: Record<string, string> = { a: 'A', e: 'i', i: 'I', o: 'O', u: 'u', y: 'I' }
const VOWELS = 'AIOWYiuæɑɔəɛɜɪʊʌᵻɐ'
function guess(word: string): string {
  let w = word.replace(/([b-df-hj-np-tv-z])\1/g, '$1'), out = ''
  while (w) {
    const e = /^([aeiouy])([b-df-hj-np-tvz])(e)$/.exec(w)
    if (e) { out += LONG[e[1]!]! + (e[2] === 'c' ? 's' : e[2] === 'g' ? 'ʤ' : LETTERS.find(([l]) => l === e[2])![1]); break }
    if (/^[ao]$/.test(w) && out) { out += w === 'a' ? 'ə' : 'O'; break }
    if (w === 'e' && out) break
    const [l, s] = LETTERS.find(([l]) => w.startsWith(l)) ?? [w[0]!, '']
    out += s; w = w.slice(l.length)
  }
  const at = [...out].findIndex((c) => VOWELS.includes(c))
  return at < 0 ? out : `${out.slice(0, at)}ˈ${out.slice(at)}`
}

const s = (x: string) => x + (/[ptkfθ]$/.test(x) ? 's' : /[szʃʒʧʤ]$/.test(x) ? 'ᵻz' : 'z')
const ed = (x: string) => (/[pkfθʃsʧ]$/.test(x) ? `${x}t` : /[dt]$/.test(x) ? `${x}ᵻd` : `${x}d`)
/** Names people have connected here, which nobody could guess from their spelling. */
const NAMES: Record<string, string> = { spotify: 'spˈɑTəfˌI', gmail: 'ʤˈimˌAl' }
/** One word, by the list, by an ending on a word from the list, as two words, letter by letter, or by its spelling. */
export function word(w: string, find: Dictionary): string {
  const known = (x: string) => (x.length > 1 || /^[AIaio]$/.test(x) ? find(x) ?? find(x.toLowerCase()) ?? find(x[0]!.toUpperCase() + x.slice(1).toLowerCase()) ?? NAMES[x.toLowerCase()] : undefined)
  const letters = (x: string) => { const all = [...x.toUpperCase()].map((c) => find(c) ?? '').join('').replace(/ˈ/g, 'ˌ'); const at = all.lastIndexOf('ˌ'); return at < 0 ? all : `${all.slice(0, at)}ˈ${all.slice(at + 1)}` }
  const stem = (x: string): string | undefined => {
    const got = known(x)
    if (got) return got
    const end = (cut: number, how: (y: string) => string, add = '') => { if (x.length - cut < 2) return undefined; const y = known(x.slice(0, -cut) + add); return y && how(y) }
    const l = x.toLowerCase()
    if (l.endsWith("'s")) { const y = stem(x.slice(0, -2)); return y && s(y) }
    if (l.endsWith("'")) return stem(x.slice(0, -1))
    if (l.endsWith('ies')) { const y = end(3, s, 'y'); if (y) return y }
    if (l.endsWith('s') && !l.endsWith('ss')) { const y = end(1, s) ?? (l.endsWith('es') ? end(2, s) : undefined); if (y) return y }
    if (l.endsWith('ed')) { const y = end(1, ed) ?? end(2, ed) ?? (/(.)\1ed$/.test(l) ? end(3, ed) : undefined); if (y) return y }
    if (l.endsWith('ing')) { const g = (y: string) => `${y}ɪŋ`; return end(3, g) ?? end(3, g, 'e') ?? (/(.)\1ing$/.test(l) ? end(4, g) : undefined) }
    return undefined
  }
  if (/^[A-Z]$/.test(w)) return w === 'I' ? 'ˌI' : w === 'A' ? 'ˈA' : letters(w)
  const short = /^([A-Z]{2,5})('?s)?$/.exec(w)
  if (short && !(w.length > 2 && known(w))) return short[2] ? s(letters(short[1]!)) : letters(w)
  const got = stem(w)
  if (got) return got
  const bits = w.split(/(?<=[a-z])(?=[A-Z])/)
  if (bits.length > 1) return bits.map((b) => word(b, find)).join(' ')
  const l = w.toLowerCase().replace(/[^a-z]/g, '')
  for (let i = l.length - 3; i >= 3; i--) { const a = known(l.slice(0, i)), b = stem(l.slice(i)); if (a && b) return a + b.replace('ˈ', 'ˌ') }
  return /[aeiouy]/.test(l) ? guess(l) : letters(l)
}

/** The whole line. Signs that mean a pause stay in, since the voice breathes there. */
export function pronounce(text: string, find: Dictionary): string {
  const parts = inWords(text).match(/[\p{L}']*\p{L}[\p{L}']*|[;:,.!?…()"“”]|\s+|[^\s]/gu) ?? []
  const out: string[] = []
  /** Whether the next word starts with a vowel. Little words change with it. */
  let vowel: boolean | null = null
  for (const p of parts.reverse()) {
    if (/^\s+$/.test(p)) { out.push(' '); continue }
    if (/^[;:,.!?…()"“”]$/.test(p)) { out.push(p); if (!/["“”]/.test(p)) vowel = null; continue }
    if (!/\p{L}/u.test(p)) { out.push(' '); continue }
    const plain = p.normalize('NFD').replace(/[^A-Za-z']/g, '').replace(/^'+/, '')
    if (!plain) continue
    const l = plain.toLowerCase()
    const said = l === 'the' ? (vowel ? 'ði' : 'ðə') : plain === 'a' || (plain === 'A' && vowel !== null) ? 'ɐ' : l === 'an' ? 'ɐn' : l === 'to' && vowel !== null ? (vowel ? 'tʊ' : 'tə') : l === 'in' && vowel !== null ? 'ɪn' : word(plain, find)
    out.push(said)
    vowel = VOWELS.includes(said.replace(/[ˈˌ]/g, '')[0] ?? ' ')
  }
  return out.reverse().join('').replace(/ɾ/g, 'T').replace(/ʔ/g, 't').replace(/\s+/g, ' ').replace(/ (?=[;:,.!?…)])/g, '').trim()
}

/** The number of each sound in the model. */
const IDS = new Map(Object.entries({ ';': 1, ':': 2, ',': 3, '.': 4, '!': 5, '?': 6, '…': 10, '"': 11, '(': 12, ')': 13, '“': 14, '”': 15, ' ': 16, A: 24, I: 25, O: 31, T: 36, W: 39, Y: 41, ᵊ: 42, b: 44, d: 46, f: 48, h: 50, i: 51, j: 52, k: 53, l: 54, m: 55, n: 56, p: 58, s: 61, t: 62, u: 63, v: 64, w: 65, z: 68, ɑ: 69, ɐ: 70, æ: 72, ɔ: 76, ð: 81, ʤ: 82, ə: 83, ɛ: 86, ɜ: 87, ɡ: 92, ɪ: 102, ŋ: 112, θ: 119, ɹ: 123, ʃ: 131, ʧ: 133, ʊ: 135, ʌ: 138, ʒ: 147, ˈ: 156, ˌ: 157, ᵻ: 177 }))
export const tokens = (sounds: string) => [...sounds].flatMap((c) => IDS.get(c) ?? []).slice(0, 508)

/** Sentence by sentence, so that the first is heard while the next is made. Very short ones sound better in company. */
export function pieces(text: string): string[] {
  const out: string[] = []
  for (const x of text.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|[.!?…]+|$)/g)?.reduce<string[]>((a, x) => { if (a.length && !/[.!?…]$/.test(a.at(-1)!)) a[a.length - 1] += x; else if (a.length && !/^\s/.test(x)) a[a.length - 1] += x; else a.push(x); return a }, []) ?? []) {
    const t = x.trim()
    if (!t) continue
    if (out.length && (out.at(-1)!.length < 24 || t.length < 12)) out[out.length - 1] += ` ${t}`
    else out.push(t)
  }
  return out.flatMap((t) => (t.length > 260 ? t.match(/.{1,240}(?:[,;:]\s|\s|$)|\S{240}/g) ?? [t] : [t])).map((t) => t.trim()).filter(Boolean)
}
