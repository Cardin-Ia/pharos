import { cleanSettings, fit, type Option, type Settings } from '../core/options'
import { cleanProfiles, COLS, countWidgets, page, ROOM, type Item, type Page, type Profile, type WidgetRef } from '../store/layout'
import { findCode } from './find'
import { cleanTheme, FONTS, THEMES, type Theme } from '../theme/themes'
import { COMMON, optionsFor } from '../widgets/options'

/**
 * A theme or a layout as a short text. It is made to be passed on, so it holds nothing that a person wrote, picked by
 * name or connected. And it can come from anyone, so what is read out of one is built again from nothing, through the
 * same cleaning as an imported file, and only shown until somebody says yes.
 */
const MARK = 'pharos1.'
/** Long enough for a layout of hundreds of widgets. */
export const MOST = 500_000
export type Shared = { theme: Theme; /** The id of a theme everybody has. */ builtIn?: string } | { layout: Profile } | { why: string }

const bytes = (s: string) => new TextEncoder().encode(s)
export const pack = (x: unknown) => MARK + btoa(Array.from(bytes(JSON.stringify(x)), (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
export { findCode }

const yours = (b: unknown) => b === 'image' || b === 'video'
export function themeCode(t: Theme): string {
  const known = THEMES.find((x) => x.id === t.id)
  if (known && known.background === t.background) return pack({ k: 'theme', b: t.id })
  const { id: _, name: __, blurb: ___, custom: ____, ...look } = t
  return pack({ k: 'theme', t: { ...look, background: yours(t.background) ? 'gradient' : t.background } })
}

/** Switches, numbers, colors and choices from a fixed list. Text, and lists made of your own things, stay out. */
const harmless = (o: Option | undefined): o is Option => !!o && (o.kind === 'switch' || o.kind === 'number' || o.kind === 'color' || (o.kind === 'pick' && !o.keep && Array.isArray(o.options)))
function choices(type: string, x: unknown): Settings | undefined {
  const all = { ...COMMON, ...optionsFor(type) } as Record<string, Option>
  const out = Object.entries(cleanSettings(x) ?? {}).filter(([k, v]) => Object.hasOwn(all, k) && harmless(all[k]) && v !== '' && fit(all[k]!, v) === v)
  return out.length ? Object.fromEntries(out) : undefined
}
/** Whatever else a widget has about its looks. Only a color, a number or a switch gets by here, and `cleanProfiles` has the last word. */
const style = (w: object) => Object.fromEntries(Object.entries(w).filter(([k, v]) => !/^(id|type|set)$/.test(k) && /^[a-z]\w{0,19}$/i.test(k) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)))).slice(0, 8))

type Packed = string | [string, Settings?, object?]
type Box = [Packed[], x: number, y: number, w: number, h: number, /** The only kind of screen it shows on. Codes from before this do not say. */ on?: 'phone' | 'wide']
/** Where a widget stands. One without a place on the wide screen goes below the others. */
const spot = (g: Page, it: Item) => g.layouts.lg?.find((q) => q.i === it.id) ?? { x: 0, y: Math.max(0, ...(g.layouts.lg ?? []).map((c) => c.y + c.h)), w: 4, h: 4 }
export function layoutCode(p: Profile): string {
  const one = (w: WidgetRef): Packed => { const set = choices(w.type, w.set), more = style(w); return Object.keys(more).length ? [w.type, set ?? {}, more] : set ? [w.type, set] : w.type }
  return pack({ k: 'layout', p: p.pages.map((g) => g.items.map((it): Box => { const c = spot(g, it); return it.on ? [it.widgets.map(one), c.x, c.y, c.w, c.h, it.on] : [it.widgets.map(one), c.x, c.y, c.w, c.h] })) })
}
/** What of a layout does not come out of its code again, in words. Empty when all of it does. */
export function leftOut(p: Profile, got: Profile): string {
  const pages = p.pages.filter((g) => !g.items.length).length, widgets = countWidgets([p]) - countWidgets([got])
  return [pages && (pages === 1 ? 'An empty page is left out.' : `${pages} empty pages are left out.`), widgets > 0 && `${widgets} widget${widgets === 1 ? ' is' : 's are'} left out, because the code cannot hold ${widgets === 1 ? 'it' : 'them'}.`].filter(Boolean).join(' ')
}

const list = (x: unknown): any[] => (Array.isArray(x) ? x : [])
const whole = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo)
const named = (x: unknown) => x === undefined || x === null || (typeof x === 'object' && !Array.isArray(x))
const isPacked = (x: unknown) => typeof x === 'string' || (Array.isArray(x) && typeof x[0] === 'string' && named(x[1]) && named(x[2]))
const isBox = (b: unknown) => Array.isArray(b) && Array.isArray(b[0]) && b[0].every(isPacked) && [1, 2, 3, 4].every((i) => Number.isFinite(b[i])) && (b[5] === undefined || typeof b[5] === 'string')
/** Nothing of a layout that has something of the wrong kind in it is used. */
const sound = (pages: unknown) => Array.isArray(pages) && pages.every((g) => !Array.isArray(g) || g.every(isBox))
function readLayout(pages: unknown): Profile | null {
  const made = list(pages).slice(0, ROOM.pages).flatMap((boxes, n) => {
    const each = list(boxes).slice(0, ROOM.items).map((b) => {
      const w = whole(b?.[3], 1, COLS.lg)
      return { widgets: list(b?.[0]).slice(0, ROOM.widgets).map((x) => { const [type, set, more] = Array.isArray(x) ? x : [x]; const ok = choices(type, set); return { ...style(Object(more)), type, ...(ok && { set: ok }) } }), at: [whole(b?.[1], 0, COLS.lg - w), whole(b?.[2], 0, ROOM.far), w, whole(b?.[4], 1, ROOM.tall)] as const, on: b?.[5] }
    })
    // Smaller screens get the same order, worked out from the wide one.
    const g = page(`Page ${n + 1}`, each.map((e) => [[], ...e.at]))
    return each.length ? [{ ...g, items: g.items.map((it, i) => ({ ...it, widgets: each[i]!.widgets, on: each[i]!.on })) }] : []
  })
  const p = cleanProfiles([{ name: 'Shared layout', icon: 'share-2', pages: made }])?.[0]
  const full = p?.pages.filter((g) => g.items.length)
  return p && full?.length ? { ...p, pages: full, page: full[0]!.id } : null
}

/** Whatever is in it, this never throws. */
export function readCode(text: string): Shared { try { return read(text) } catch { return { why: ODD } } }
const ODD = 'There is something in this code that Pharos did not put there, so it is not used.'
function read(text: string): Shared {
  const code = findCode(text)
  if (!code) return { why: 'There is no Pharos code in this.' }
  if (!code.startsWith(MARK)) return { why: 'This code is from another version of Pharos. Load Pharos again and try once more.' }
  if (code.length > MOST) return { why: 'This code is too long to be one of ours.' }
  let x: any
  try { x = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)))) } catch { return { why: 'A part of this code is missing. Copy all of it and try again.' } }
  if (x?.k === 'theme') {
    const known = THEMES.find((t) => t.id === x.b)
    if (known) return { theme: known, builtIn: known.id }
    const f = x.t?.fonts
    const own = (v: unknown) => (typeof v === 'string' && Object.hasOwn(FONTS, v) ? v : undefined)
    const t = x.t && typeof x.t === 'object' ? cleanTheme({ ...x.t, id: 'shared', name: 'Shared theme', blurb: 'From a code', fonts: { ...f, display: own(f?.display), body: own(f?.body) }, background: yours(x.t.background) ? 'gradient' : x.t.background }) : null
    return t ? { theme: t } : { why: 'There is no theme in this code.' }
  }
  if (x?.k === 'layout' && x.p !== undefined && !sound(x.p)) return { why: ODD }
  if (x?.k === 'layout') { const layout = readLayout(x.p); return layout ? { layout } : { why: 'There is no widget in this code that this Pharos has.' } }
  return { why: 'There is no theme and no layout in this code.' }
}
