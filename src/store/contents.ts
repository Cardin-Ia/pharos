import { cleanSettings, type Value } from '../core/options'
import { caps } from '../platform'
import { isWidget, upgradeBoard, useLayout, type WidgetRef } from './layout'
import { saved } from './persist'

/** The modes that can be filled. The dashboard has its own pages, see ./layout. */
export const PLACES = ['island', 'dock', 'deck', 'tray', 'minimal'] as const
export type Place = (typeof PLACES)[number]
export const isPlace = (x: unknown): x is Place => PLACES.includes(x as Place)
export type Size = 's' | 'm' | 'l'
/** One thing in a mode: a widget with an id and settings of its own, or a built-in part, whose type starts with @. */
export interface Part extends WidgetRef { size: Size }

/** The parts that are not widgets, and the modes each can go in. */
export const BLOCKS = {
  '@timer': ['island', 'dock', 'deck', 'tray', 'minimal'],
  '@sound': ['island', 'dock', 'deck', 'tray', 'minimal'],
  '@commands': ['island', 'dock', 'deck', 'tray', 'minimal'],
  '@dashboard': ['island', 'dock', 'deck', 'tray', 'minimal'],
  '@next': ['island', 'deck', 'tray', 'minimal'],
  '@keys': ['island', 'dock', 'deck', 'tray', 'minimal'],
  '@signals': ['island', 'dock', 'deck', 'tray', 'minimal'],
  '@clock': ['island', 'dock', 'tray', 'minimal'],
  '@chips': ['minimal'],
  '@deck': ['deck'],
  '@line': ['dock'],
} satisfies Record<string, Place[]>
export type Block = keyof typeof BLOCKS
export const isBlock = (t: unknown): t is Block => typeof t === 'string' && Object.hasOwn(BLOCKS, t)
export const fitsIn = (type: unknown, place: Place) => (isBlock(type) ? (BLOCKS[type] as Place[]).includes(place) : isWidget(type))
/** These are there once or not at all. Of keys, lines and widgets there can be several. */
export const single = (type: string) => isBlock(type) && type !== '@line' && type !== '@keys'

/** What each mode holds before anybody changes it. The ids are the same every time, so every window means the same part. */
export function firstParts(place: Place, desktop = caps.desktop): Part[] {
  const types: Record<Place, Block[]> = {
    // In the desktop app the island is a window of its own, and Commands was never in it.
    island: ['@timer', '@sound', ...(desktop ? [] : ['@commands'] as const), '@dashboard', '@next', '@keys', '@signals'],
    tray: ['@timer', '@sound', '@dashboard', '@next', '@keys', '@signals'],
    dock: ['@clock', '@signals', '@timer', '@line', '@keys', ...(desktop ? [] : ['@line', '@dashboard'] as const)],
    deck: ['@deck'],
    minimal: ['@clock', '@next', '@chips'],
  }
  const parts: Part[] = types[place].map((type, i) => ({ id: `${place}-${i + 1}`, type, size: 'm' }))
  // Widgets go in front of the buttons, with ids of their own, so that the parts around them keep theirs.
  if (place === 'dock') parts.splice(4, 0, ...(['weather', 'today', 'media'] as const).map((type): Part => ({ id: `dock-${type}`, type, size: 'm' })), { id: 'dock-line', type: '@line', size: 'm' })
  // With those there is room for fewer buttons. A dock that somebody arranged before keeps the seven it had.
  if (place === 'dock') parts.find((p) => p.type === '@keys')!.set = { count: 5 }
  return parts
}

export interface Contents {
  /** Only modes that were changed are in here. The others show what they come with, also when a later version comes with more. */
  by: Partial<Record<Place, Part[]>>
  add: (place: Place, part: Part) => void
  remove: (place: Place, id: string) => void
  /** Puts one part in the place of another. */
  move: (place: Place, id: string, onto: string) => void
  resize: (place: Place, id: string, size: Size) => void
  /** Settings of one part, wherever it is. An empty value takes one back to how it was at first. */
  setPart: (id: string, patch: Record<string, Value | undefined>) => void
  /** Puts a whole list back, or takes a mode back to how it came. */
  put: (place: Place, list: Part[] | undefined) => void
}

const first = Object.fromEntries(PLACES.map((p) => [p, firstParts(p)])) as Record<Place, Part[]>
export const partsOf = (s: Pick<Contents, 'by'>, place: Place) => s.by[place] ?? first[place]
export const placeOf = (id: string) => PLACES.find((p) => partsOf(useContents.getState(), p).some((x) => x.id === id))
/** Settings of one widget or part, on whichever page or mode it is. */
export const setWidget = (id: string, patch: Record<string, Value | undefined>, page?: string) => (!page && placeOf(id) ? useContents.getState().setPart(id, patch) : useLayout.getState().setWidget(id, patch, page))

/** As many as a mode holds. */
export const MOST = 40
export const patched = <W extends WidgetRef>(w: W, patch: Record<string, Value | undefined>): W => {
  const { set, ...rest } = w
  const next = Object.fromEntries(Object.entries({ ...set, ...patch }).filter((e): e is [string, Value] => e[1] !== undefined))
  return (Object.keys(next).length ? { ...rest, set: next } : rest) as W
}

export const useContents = saved<Contents>('contents', (set) => {
  const edit = (place: Place, fn: (l: Part[]) => Part[]) => set((s) => ({ by: { ...s.by, [place]: fn(partsOf(s, place)) } }))
  return {
    by: {},
    add: (place, part) => edit(place, (l) => (l.length >= MOST || l.some((x) => x.id === part.id) || (single(part.type) && l.some((x) => x.type === part.type)) ? l : [...l, part])),
    remove: (place, id) => edit(place, (l) => l.filter((x) => x.id !== id)),
    move: (place, id, onto) => edit(place, (l) => {
      const [a, b] = [l.findIndex((x) => x.id === id), l.findIndex((x) => x.id === onto)]
      if (a < 0 || b < 0 || a === b) return l
      const out = [...l]
      out.splice(b, 0, ...out.splice(a, 1))
      return out
    }),
    resize: (place, id, size) => edit(place, (l) => l.map((x) => (x.id === id ? { ...x, size } : x))),
    setPart: (id, patch) => { const place = placeOf(id); if (place) edit(place, (l) => l.map((x) => (x.id === id ? patched(x, patch) : x))) },
    put: (place, list) => set((s) => { const { [place]: _, ...rest } = s.by; return { by: list ? { ...rest, [place]: list } : rest } }),
  }
}, { version: 2, migrate: old => ({
  ...old, by: Object.fromEntries(Object.entries<Part[]>(old.by ?? {}).map(([place, parts]) => [place, parts.map(upgradeBoard)])),
}) })

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.slice(0, 40) : '')
/** Rebuilds the contents of modes from a file nobody has checked yet. `lost` counts what this version cannot use. */
export function cleanContents(x: unknown, newId: () => string, taken: ReadonlySet<string> = new Set()): { by: Contents['by']; lost: number } {
  const by: Contents['by'] = {}
  let lost = 0
  if (!x || typeof x !== 'object') return { by, lost }
  const used = new Set(taken)
  for (const place of PLACES) {
    const list = (x as Record<string, unknown>)[place]
    if (!Object.hasOwn(x, place) || !Array.isArray(list)) continue
    const out: Part[] = []
    for (const w of list as any[]) {
      if (!w || typeof w !== 'object' || out.length >= MOST || (w.type !== 'kanban' && !fitsIn(w.type, place)) || (single(w.type) && out.some((p) => p.type === w.type))) { lost++; continue }
      const given = str(w.id)
      const id = given && !used.has(given) ? given : newId()
      used.add(id)
      const set = cleanSettings(w.set)
      out.push(upgradeBoard<Part>({ id, type: w.type, size: w.size === 's' || w.size === 'l' ? w.size : 'm', ...(set && { set }) }))
    }
    // An emptied mode is a choice as well, but a list of which nothing could be used is not.
    if (out.length || !list.length) by[place] = out
  }
  return { by, lost }
}

/** Every widget there is: on any page, in any layout, and in any mode. */
export const everyWidget = (profiles = useLayout.getState().profiles, by = useContents.getState().by): WidgetRef[] =>
  [...profiles.flatMap((p) => p.pages).flatMap((p) => p.items).flatMap((i) => i.widgets), ...PLACES.flatMap((p) => by[p] ?? []).filter((p) => !isBlock(p.type))]
