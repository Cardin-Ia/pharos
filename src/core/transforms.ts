/** What can be done with a piece of text. It works on what is on the clipboard, and nothing leaves the device. */
export interface Transform { id: string; name: string; /** Other words to find it by. */ also: string; /** The text after it, or an answer about the text that leaves it alone. */ run(text: string): { text: string } | { says: string } | { error: string } }

const many = (n: number, what: string) => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`
const SMALL = /^(a|an|and|as|at|but|by|for|in|nor|of|on|or|the|to|up|via|with)$/i
const title = (t: string) => t.split('\n').map((line) => {
  const words = line.split(/(\s+)/)
  const real = words.filter((w) => w.trim())
  let i = -1
  return words.map((w) => {
    if (!w.trim()) return w
    i++
    if (i && i < real.length - 1 && SMALL.test(w)) return w.toLowerCase()
    // NASA and iPhone know better.
    if (/\p{Ll}\p{Lu}/u.test(w) || (/^\p{Lu}{2,}$/u.test(w) && t !== t.toUpperCase())) return w
    return w.toLowerCase().replace(/(^|[-("'\u2018\u201c])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/(\p{L})'(\p{Lu})(?=\p{L}{0,2}$)/u, (_, a: string, b: string) => `${a}'${b.toLowerCase()}`)
  }).join('')
}).join('\n')
/** Keeps the line break at the end, if there was one, out of the sorting. */
const lines = (t: string, fn: (l: string[]) => string[]) => { const end = /\r?\n$/.exec(t)?.[0] ?? ''; return fn(t.slice(0, t.length - end.length).split(/\r?\n/)).join('\n') + end }
const json = (t: string, gap?: number) => { try { return { text: JSON.stringify(JSON.parse(t), null, gap) } } catch { return { error: 'That is not JSON.' } } }

import { extract } from './extract'
export const TRANSFORMS: Transform[] = [
  { id: 'summary', name: 'Summarize copied text', also: 'clipboard selection extract key sentences', run: (text) => ({ says: extract(text) }) },
  { id: 'upper', name: 'Clipboard to UPPER CASE', also: 'uppercase capitals', run: (t) => ({ text: t.toUpperCase() }) },
  { id: 'lower', name: 'Clipboard to lower case', also: 'lowercase', run: (t) => ({ text: t.toLowerCase() }) },
  { id: 'title', name: 'Clipboard to Title Case', also: 'capitalize headline', run: (t) => ({ text: title(t) }) },
  { id: 'trim', name: 'Trim the clipboard', also: 'spaces blank whitespace clean', run: (t) => ({ text: t.split(/\r?\n/).map((l) => l.trim().replace(/[ \t\u00a0]+/g, ' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim() }) },
  { id: 'json', name: 'Tidy JSON on the clipboard', also: 'pretty format indent', run: (t) => json(t, 2) },
  { id: 'json-small', name: 'Shrink JSON on the clipboard', also: 'minify compact', run: (t) => json(t) },
  { id: 'sort', name: 'Sort the lines on the clipboard', also: 'order alphabetical', run: (t) => ({ text: lines(t, (l) => l.toSorted((a, b) => a.localeCompare(b, undefined, { numeric: true }))) }) },
  { id: 'unique', name: 'Drop double lines on the clipboard', also: 'duplicates unique dedupe', run: (t) => ({ text: lines(t, (l) => [...new Set(l)]) }) },
  { id: 'count', name: 'Count the clipboard', also: 'words letters characters lines length', run: (t) => ({ says: `${many(t.trim() ? t.trim().split(/\s+/).length : 0, 'word')}, ${many([...t].length, 'character')}, ${many(t ? t.split(/\r?\n/).length : 0, 'line')}` }) },
]
/** The ones that go with what was typed. Every word has to be in there somewhere. */
export const findTransforms = (q: string) => {
  const want = q.toLowerCase().split(/\s+/).filter(Boolean)
  return want.length ? TRANSFORMS.filter((t) => { const all = `${t.name} ${t.also}`.toLowerCase(); return want.every((w) => all.includes(w)) }) : []
}
