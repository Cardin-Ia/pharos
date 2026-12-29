/** Pointing at one value inside an answer. A path is written with slashes, "wind/knots" or "lamps/0/name". */
const enc = (k: string) => k.replaceAll('~', '~0').replaceAll('/', '~1')
const dec = (k: string) => k.replaceAll('~1', '/').replaceAll('~0', '~')
export const join = (path: string, key: string | number) => (path ? `${path}/` : '') + enc(String(key))
export function dig(json: unknown, path: string): unknown {
  let x = json
  for (const k of path ? path.split('/').map(dec) : []) {
    if (!x || typeof x !== 'object' || !Object.hasOwn(x, k)) return undefined
    x = (x as Record<string, unknown>)[k]
  }
  return x
}
/** How a person would call it: the last word of the path, not a number of a list. */
export const label = (path: string) => { const w = path.split('/').map(dec).filter((k) => !/^\d+$/.test(k)).pop() ?? 'Value'; const s = w.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1) }
const number = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? +v : null)
export const asNumber = (v: unknown) => { const n = number(v); return n !== null && Number.isFinite(n) ? n : null }
/** The value in words. A date that is written like one is shown as one, everything else stays what it is. */
export function say(v: unknown, h24 = false): string {
  if (v === undefined) return 'No data'
  if (v === null) return 'None'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'number') return v.toLocaleString(undefined, { maximumFractionDigits: 6 })
  if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? '' : 's'}`
  if (typeof v === 'object') return `${Object.keys(v).length} fields`
  const s = String(v)
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s) && Number.isFinite(Date.parse(s))) return new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: !h24 })
  return s.slice(0, 500)
}
export interface Leaf { path: string; value: unknown; list: boolean }
/** Everything worth pointing at, not too deep and not too much. Of a list only the first few are shown. */
export function leaves(json: unknown, most = 200): Leaf[] {
  const out: Leaf[] = []
  const walk = (x: unknown, path: string, deep: number) => {
    if (out.length >= most) return
    if (x && typeof x === 'object') {
      const list = Array.isArray(x)
      if (list) out.push({ path, value: x, list: true })
      if (deep < 6) for (const [k, v] of Object.entries(x).slice(0, list ? 3 : 60)) walk(v, join(path, k), deep + 1)
    } else out.push({ path, value: x, list: false })
  }
  walk(json, '', 0)
  return out
}
