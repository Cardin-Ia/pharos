import type { LayoutItem } from 'react-grid-layout'
import { cleanSettings, type Settings, type Value } from '../core/options'
import { readPositions, remember, type Positions } from '../core/free'
import { firstFit, reflow, rise, step, tidy } from '../core/grid'
import { heldToo } from '../core/things'
import { saved, uid } from './persist'
import { useThings } from './things'
import { MORE } from '../widgets/more'

export type Bp = 'lg' | 'md' | 'sm' | 'xs'
export const BREAKPOINTS: Record<Bp, number> = { lg: 1180, md: 820, sm: 540, xs: 0 }
export const COLS: Record<Bp, number> = { lg: 12, md: 8, sm: 6, xs: 4 }

export interface WidgetRef { id: string; type: string; /** What the person set for this one. See widgets/options.ts. */ set?: Settings }
/** Old Kanban widgets share one set of task columns across layouts and modes.
 * Change only the reference. The columns and placements stay in the life store. */
export function upgradeBoard<T extends WidgetRef>(w: T): T {
  return w.type === 'kanban' ? { ...w, type: 'ownboard', set: { ...w.set, from: 'shared' } } : w
}

export interface Item { id: string; widgets: WidgetRef[]; active: number; free?: Positions; /** Only on a phone, or only on a wide screen. Everywhere when it is not set. */ on?: 'phone' | 'wide' }
export type Layouts = Partial<Record<Bp, LayoutItem[]>>
export interface Page { id: string; name: string; items: Item[]; layouts: Layouts }
export interface Profile { id: string; name: string; icon: string; pages: Page[]; page: string }

export const WIDGET_TYPES = ['clock', 'weather', 'deadlines', 'calendar', 'tasks', 'notes', 'focus', 'github', 'inbox', 'tokens', 'stats', 'media', 'deck', 'signals', 'streak', 'reminders'] as const
export type BuiltIn = (typeof WIDGET_TYPES)[number]
export type WidgetType = BuiltIn | (string & {})
/** Every kind there is: the ones above, and the ones in src/widgets/more. */
export const isWidget = (t: unknown): t is WidgetType => typeof t === 'string' && ((WIDGET_TYPES as readonly string[]).includes(t) || Object.hasOwn(MORE, t))

type Cell = [type: string | string[], x: number, y: number, w: number, h: number]

/** Smaller screens get their own layout, flowed from the wide one in reading order. */
function flow(cells: LayoutItem[], cols: number): LayoutItem[] {
  const sorted = [...cells].sort((a, b) => a.y - b.y || a.x - b.x)
  const out: LayoutItem[] = []
  let x = 0
  let y = 0
  let rowH = 0
  for (const c of sorted) {
    const w = cols <= 4 ? 4 : Math.min(cols, Math.max(Math.ceil(cols / 2), Math.min(c.w, cols)))
    const h = cols <= 4 ? Math.max(3, Math.min(c.h, 6)) : c.h
    if (x + w > cols) { x = 0; y += rowH; rowH = 0 }
    out.push({ i: c.i, x, y, w, h })
    x += w
    rowH = Math.max(rowH, h)
  }
  return out
}

export function page(name: string, cells: Cell[], newId = uid): Page {
  const items: Item[] = []
  const lg: LayoutItem[] = []
  for (const [type, x, y, w, h] of cells) {
    const id = newId()
    items.push({ id, active: 0, widgets: (Array.isArray(type) ? type : [type]).map((t) => ({ id: newId(), type: t })) })
    lg.push({ i: id, x, y, w, h })
  }
  return { id: newId(), name, items, layouts: { lg, md: tidy(flow(lg, COLS.md), COLS.md), sm: tidy(flow(lg, COLS.sm), COLS.sm), xs: flow(lg, COLS.xs) } }
}

const profile = (id: string, name: string, icon: string, pages: Page[]): Profile => ({ id, name, icon, pages, page: pages[0]!.id })

/** The same ids every time, so two windows opened on a new install are looking at the same page. */
export const defaultProfiles = (): Profile[] => {
  let n = 0
  const id = () => `first-${++n}`
  return [
    profile('work', 'Work', 'briefcase', [
      page('Today', [
        ['clock', 0, 0, 6, 4], ['weather', 6, 0, 3, 4], ['focus', 9, 0, 3, 4],
        ['deadlines', 0, 4, 4, 5], ['calendar', 4, 4, 4, 5], ['tasks', 8, 4, 4, 5],
        ['deck', 0, 9, 5, 4], ['tokens', 5, 9, 7, 4],
      ], id),
      page('Build', [
        ['tokens', 0, 0, 8, 6], ['github', 8, 0, 4, 6],
        ['deck', 0, 6, 4, 4], [['stats', 'media'], 4, 6, 4, 4], ['notes', 8, 6, 4, 4],
      ], id),
    ]),
    profile('school', 'School', 'graduation-cap', [
      page('Classes', [
        ['clock', 0, 0, 5, 3], ['deadlines', 5, 0, 7, 6], ['calendar', 0, 3, 5, 6],
        ['tasks', 5, 6, 4, 5], ['focus', 9, 6, 3, 5], ['inbox', 0, 9, 5, 4],
      ], id),
    ]),
    profile('chill', 'Chill', 'sofa', [
      page('Evening', [['clock', 0, 0, 8, 5], ['weather', 8, 0, 4, 5], [['media', 'streak'], 0, 5, 4, 4], ['notes', 4, 5, 4, 4], ['deck', 8, 5, 4, 4]], id),
    ]),
  ]
}

interface LayoutState {
  trial: { id: string; original: Profile } | null
  tryLayout: () => void
  finishTrial: (keep: boolean) => void
  profiles: Profile[]
  active: string
  setProfile: (id: string) => void
  setPage: (id: string) => void
  addProfile: (name: string, copy: boolean) => void
  renameProfile: (id: string, name: string) => void
  removeProfile: (id: string) => void
  addPage: (name: string) => void
  renamePage: (id: string, name: string) => void
  removePage: (id: string) => void
  movePage: (id: string, by: number) => void
  setLayouts: (page: string, layouts: Layouts) => void
  addWidget: (type: string, size: { w: number; h: number }) => string
  removeWidget: (item: string, widget: string) => void
  /** Another one of the same, with its settings and what is in it. Its id, or nothing when it is gone. */
  duplicate: (item: string) => string | undefined
  removeItems: (items: string[]) => void
  /** Settings of one widget. An empty value for one takes it back to how it was at first. */
  setWidget: (widget: string, patch: Record<string, Value | undefined>, /** The page it is on. Older copies of a layout have widgets with the same ids. */ page?: string) => void
  stack: (from: string, onto: string) => void
  unstack: (item: string, widget: string, id?: string) => void
  flip: (item: string, to: number) => void
  nudge: (item: string, bp: Bp, d: { x?: number; y?: number; w?: number; h?: number }) => void
  /** Puts the widgets of this page in this order at one size of screen, side by side where two fit. */
  lineUp: (bp: Bp, ids: string[], sizes?: Record<string, { w: number; h: number }>) => void
  /** Keeps a widget off the phone, or off the wide screen, without taking it away. */
  showOn: (item: string, on: Item['on']) => void
  placeFreely: (page: string, bp: Exclude<Bp, 'xs'>, cell: LayoutItem, width: number, pitch: number) => void
  /** Close grid gaps or reset the free positions for this screen size. */
  tidy: (bp: Bp, free?: boolean) => void
  /** Takes these kinds of widgets off every page and closes the gaps. A page keeps at least one. */
  leaveOut: (types: ReadonlySet<string>) => void
  /** Puts a page back as it was, in whichever layout it is. */
  putPage: (p: Page) => void
}

export const activeProfile = (s: Pick<LayoutState, 'profiles' | 'active'>) => s.profiles.find((p) => p.id === s.active) ?? s.profiles[0]!
export const activePage = (s: Pick<LayoutState, 'profiles' | 'active'>) => {
  const p = activeProfile(s)
  return p.pages.find((x) => x.id === p.page) ?? p.pages[0]!
}

/** The widgets on one page, as they are right now. */
export const onPage = (id: string): WidgetRef[] => useLayout.getState().profiles.flatMap((p) => p.pages).find((p) => p.id === id)?.items.flatMap((i) => i.widgets) ?? []

/** Copies made before version 2 have the same page ids as what they were copied from. The new ones are the same each time this is read. */
export function ownPages(profiles: Profile[]): Profile[] {
  const used = new Set<string>()
  return profiles.map((p) => {
    const now = new Map<string, string>()
    const pages = p.pages.map((g) => {
      const id = used.has(g.id) ? `${g.id}-${p.id}` : g.id
      used.add(id); now.set(g.id, id)
      return id === g.id ? g : { ...g, id }
    })
    return { ...p, pages, page: now.get(p.page) ?? p.page }
  })
}

/** The same pages with ids of their own for everything on them, and which widget each new one was copied from. */
export function freshPages(old: Page[]): { pages: Page[]; from: [string, string][] } {
  const from: [string, string][] = []
  const pages = structuredClone(old).map((p) => {
    const boxes = new Map(p.items.map((x) => [x.id, uid()]))
    const items = p.items.map((x) => ({ ...x, id: boxes.get(x.id)!, widgets: x.widgets.map((w) => { const id = uid(); from.push([w.id, id]); return { ...w, id } }) }))
    return { ...p, id: uid(), items, layouts: Object.fromEntries(Object.entries(p.layouts).map(([bp, l]) => [bp, l!.map((c) => ({ ...c, i: boxes.get(c.i) ?? c.i }))])) }
  })
  return { pages, from }
}

/** The page a pop-out took its widget from. Older copies of a layout have widgets with the same ids, so an edit in there only goes to this page. */
let closest: string | undefined
export const stayBy = (page: string | undefined) => { closest = page }

export const useLayout = saved<LayoutState>('layout', (set, get) => {
  const editProfile = (id: string, fn: (p: Profile) => Profile) => set((s) => ({ profiles: s.profiles.map((p) => (p.id === id ? fn(p) : p)) }))
  const editPage = (fn: (p: Page) => Page, id = activePage(get()).id) => editProfile(activeProfile(get()).id, (p) => ({ ...p, pages: p.pages.map((x) => (x.id === id ? fn(x) : x)) }))
  /** The page something is on. When it is known which one that has to be, no other will do: the same id there is another widget. */
  const homeOf = (has: (x: Item) => boolean, only = closest) => { const all = get().profiles.flatMap((p) => p.pages); return (only ? all.filter((p) => p.id === only) : [activePage(get()), ...all]).find((p) => p.items.some(has))?.id }
  const place = (p: Page, i: string, size: { w: number; h: number }): Layouts => {
    const out: Layouts = {}
    for (const bp of Object.keys(COLS) as Bp[]) {
      const l = p.layouts[bp] ?? []
      const w = bp === 'xs' ? 4 : Math.min(COLS[bp], Math.max(size.w, bp === 'lg' ? 2 : 3))
      out[bp] = [...l, { i, w, h: size.h, ...firstFit(l, w, size.h, COLS[bp]) }]
    }
    return out
  }
  const drop = (p: Page, id: string): Page => ({
    ...p, items: p.items.filter((x) => x.id !== id),
    layouts: Object.fromEntries(Object.entries(p.layouts).map(([k, l]) => [k, rise(l!.filter((c) => c.i !== id))])),
  })
  const first = defaultProfiles()
  return {
    profiles: first, trial: null,
    tryLayout: () => {
      const id = uid(), here = activeProfile(get()).id
      set((s) => {
        const original = s.profiles.find((p) => p.id === here)
        return s.trial || !original ? {} : { trial: { id, original } }
      })
    },
    finishTrial: (keep) => {
      const id = get().trial?.id
      set((s) => {
        if (!s.trial || s.trial.id !== id) return {}
        const p = s.trial.original
        const found = s.profiles.some((x) => x.id === p.id)
        return keep && found ? { trial: null } : { trial: null, active: p.id, profiles: found ? s.profiles.map((x) => x.id === p.id ? p : x) : [...s.profiles, p] }
      })
    },
    active: first[0]!.id,
    setProfile: (id) => { if (get().profiles.some((p) => p.id === id)) set({ active: id }) },
    setPage: (id) => editProfile(activeProfile(get()).id, (p) => ({ ...p, page: id })),
    addProfile: (name, copy) => {
      const src = activeProfile(get())
      // Everything in a copy gets an id of its own, so nothing done to it can reach what it was copied from.
      const { pages, from } = copy ? freshPages(src.pages) : { pages: [page('Home', [['clock', 0, 0, 6, 4]])], from: [] }
      // Notes, lists and pictures go by the id of their widget.
      if (from.length) useThings.setState((t) => heldToo(t, from))
      const p = { id: uid(), name, icon: 'layout-grid', pages, page: pages[0]!.id }
      set((s) => ({ profiles: [...s.profiles, p], active: p.id }))
    },
    renameProfile: (id, name) => editProfile(id, (p) => ({ ...p, name })),
    removeProfile: (id) => set((s) => {
      if (s.trial?.original.id === id || s.profiles.length < 2) return s
      const profiles = s.profiles.filter((p) => p.id !== id)
      return { profiles, active: s.active === id ? profiles[0]!.id : s.active }
    }),
    addPage: (name) => {
      const n = page(name, [])
      editProfile(activeProfile(get()).id, (p) => ({ ...p, pages: [...p.pages, n], page: n.id }))
    },
    renamePage: (id, name) => editPage((p) => ({ ...p, name }), id),
    removePage: (id) => editProfile(activeProfile(get()).id, (p) => {
      if (p.pages.length < 2) return p
      const pages = p.pages.filter((x) => x.id !== id)
      return { ...p, pages, page: p.page === id ? pages[0]!.id : p.page }
    }),
    movePage: (id, by) => { const all = activeProfile(get()).pages; const next = all[all.findIndex((x) => x.id === id) + by]?.id; editProfile(activeProfile(get()).id, (p) => {
      const i = p.pages.findIndex((x) => x.id === id)
      const j = p.pages.findIndex((x) => x.id === next)
      if (i < 0 || j < 0) return p
      const pages = [...p.pages]
      pages.splice(j, 0, ...pages.splice(i, 1))
      return { ...p, pages }
    }) },
    setLayouts: (id, layouts) => editPage((p) => {
      const here = new Set(p.items.map((x) => x.id))
      // Widgets that came or went in another window meanwhile keep the place they have there.
      const merged = Object.entries(layouts).map(([bp, l]) => [bp, [...l!.filter((c) => here.has(c.i)), ...(p.layouts[bp as Bp] ?? []).filter((c) => here.has(c.i) && !l!.some((x) => x.i === c.i))]])
      return { ...p, layouts: { ...p.layouts, ...Object.fromEntries(merged) } }
    }, id),
    addWidget: (type, size) => {
      const id = uid()
      const w = { id: uid(), type }
      editPage((p) => ({ ...p, items: [...p.items, { id, active: 0, widgets: [w] }], layouts: place(p, id, size) }))
      return id
    },
    setWidget: (widget, patch, on) => { const home = homeOf((x) => x.widgets.some((w) => w.id === widget), on); if (home) set((s) => ({ profiles: s.profiles.map((q) => ({ ...q, pages: q.pages.map((p) => (p.id === home ? { ...p, items: p.items.map((x) => (x.widgets.some((w) => w.id === widget) ? { ...x, widgets: x.widgets.map((w) => {
      if (w.id !== widget) return w
      const { set, ...rest } = w
      const next = Object.fromEntries(Object.entries({ ...set, ...patch }).filter((e): e is [string, Value] => e[1] !== undefined))
      return Object.keys(next).length ? { ...rest, set: next } : rest
    }) } : x)) } : p)) })) })) },
    removeWidget: (item, widget) => editPage((p) => {
      const it = p.items.find((x) => x.id === item)
      // Another window may have taken this one out already. What is left in the stack stays.
      if (!it?.widgets.some((w) => w.id === widget)) return p
      if (it.widgets.length < 2) return drop(p, item)
      return { ...p, items: p.items.map((x) => (x.id === item ? { ...x, active: 0, widgets: x.widgets.filter((w) => w.id !== widget) } : x)) }
    }),
    duplicate: (item) => {
      const p = activePage(get())
      const it = p.items.find((x) => x.id === item)
      if (!it) return undefined
      const id = uid()
      const from: [string, string][] = []
      const copy: Item = { ...structuredClone(it), id, widgets: it.widgets.map((w) => { const n = uid(); from.push([w.id, n]); return { ...structuredClone(w), id: n } }) }
      delete copy.free
      useThings.setState((t) => heldToo(t, from))
      editPage((q) => {
        const layouts = Object.fromEntries((Object.keys(COLS) as Bp[]).map((bp) => {
          const l = q.layouts[bp] ?? []
          const c = l.find((x) => x.i === item)
          return [bp, c ? [...l, { ...c, i: id, ...firstFit(l, c.w, c.h, COLS[bp]) }] : l]
        }))
        return { ...q, items: [...q.items, copy], layouts }
      })
      return id
    },
    removeItems: (ids) => editPage((p) => ids.reduce(drop, p)),
    stack: (from, onto) => {
      if (from === onto) return
      editPage((p) => {
        const a = p.items.find((x) => x.id === from)
        if (!a || !p.items.some((x) => x.id === onto)) return p
        const next = drop(p, from)
        return { ...next, items: next.items.map((x) => (x.id === onto ? { ...x, active: x.widgets.length, widgets: [...x.widgets, ...a.widgets] } : x)) }
      })
    },
    unstack: (item, widget, id = uid()) => editPage((p) => {
      const it = p.items.find((x) => x.id === item)
      const w = it?.widgets.find((x) => x.id === widget)
      if (!it || !w || it.widgets.length < 2) return p
      const size = p.layouts.lg?.find((c) => c.i === item) ?? { w: 4, h: 4 }
      return {
        ...p, layouts: place(p, id, { w: size.w, h: size.h }),
        items: [...p.items.map((x) => (x.id === item ? { ...x, active: 0, widgets: x.widgets.filter((y) => y.id !== widget) } : x)), { id, active: 0, widgets: [w] }],
      }
    }),
    flip: (item, to) => { const home = homeOf((x) => x.id === item); if (home) set((s) => ({ profiles: s.profiles.map((q) => ({ ...q, pages: q.pages.map((p) => (p.id === home ? { ...p, items: p.items.map((x) => (x.id === item ? { ...x, active: (to + x.widgets.length) % x.widgets.length } : x)) } : p)) })) })) },
    nudge: (item, bp, d) => editPage((p) => {
      const all = p.layouts[bp] ?? []
      const me = all.find((c) => c.i === item)
      if (!me) return p
      const next = d.w || d.h
        ? reflow(all, item, { x: me.x, y: me.y, w: Math.min(COLS[bp] - me.x, Math.max(2, me.w + (d.w ?? 0))), h: Math.max(2, me.h + (d.h ?? 0)) }, COLS[bp])
        : step(all, item, d.x ?? 0, d.y ?? 0, COLS[bp])
      return { ...p, layouts: { ...p.layouts, [bp]: next } }
    }),
    lineUp: (bp, ids, sizes) => editPage((p) => {
      const all = p.layouts[bp] ?? []
      const wanted = [...ids, ...all.map((c) => c.i).filter((i) => !ids.includes(i))].flatMap((i) => all.find((c) => c.i === i) ?? [])
      let x = 0, y = 0, tall = 0
      const next = wanted.map((c) => {
        const { w, h } = { w: c.w, h: c.h, ...sizes?.[c.i] }
        if (x + w > COLS[bp]) { x = 0; y += tall; tall = 0 }
        const at = { ...c, x, y, w, h }
        x += w; tall = Math.max(tall, h)
        return at
      })
      return { ...p, layouts: { ...p.layouts, [bp]: rise(next) } }
    }),
    showOn: (item, on) => editPage((p) => ({ ...p, items: p.items.map((x) => { if (x.id !== item) return x; const { on: _, ...rest } = x; return on ? { ...rest, on } : rest }) })),
    placeFreely: (id, bp, cell, width, pitch) => editPage(p => {
      const order = 1 + p.items.reduce((max, it) => Math.max(max, it.free?.[bp]?.order ?? 0), 0)
      const box = remember(cell, width, pitch, order)
      return { ...p, items: p.items.map(item => item.id === cell.i
        ? { ...item, free: { ...item.free, [bp]: box } } : item) }
    }, id),
    tidy: (bp, free) => editPage(p => {
      if (!free || bp === 'xs') return { ...p, layouts: { ...p.layouts, [bp]: tidy(p.layouts[bp] ?? [], COLS[bp]) } }
      return { ...p, items: p.items.map(item => {
        if (!item.free?.[bp]) return item
        const { free, ...rest } = item
        const { [bp]: _, ...keep } = free
        return Object.keys(keep).length ? { ...rest, free: keep } : rest
      }) }
    }),
    leaveOut: (types) => set((s) => ({
      profiles: s.profiles.map((p) => ({
        ...p,
        pages: p.pages.map((g) => {
          const items = g.items.map((it) => ({ ...it, widgets: it.widgets.filter((w) => !types.has(w.type)), active: 0 })).filter((it) => it.widgets.length)
          if (!items.length || (items.length === g.items.length && items.every((it, i) => it.widgets.length === g.items[i]!.widgets.length))) return g
          const stay = new Set(items.map((it) => it.id))
          return { ...g, items, layouts: Object.fromEntries((Object.entries(g.layouts) as [Bp, LayoutItem[]][]).map(([bp, l]) => [bp, tidy(l.filter((c) => stay.has(c.i)), COLS[bp])])) }
        }),
      })),
    })),
    putPage: (old) => set((s) => ({ profiles: s.profiles.map((p) => ({ ...p, pages: p.pages.map((x) => (x.id === old.id ? old : x)) })) })),
  }
}, { version: 3, migrate: (old, version) => {
  if (!Array.isArray(old?.profiles)) return old
  const profiles: Profile[] = version < 2 ? ownPages(old.profiles) : old.profiles
  return { ...old, profiles: profiles.map(p => ({ ...p, pages: p.pages.map(g => ({
    ...g, items: g.items.map(i => ({ ...i, widgets: i.widgets.map(upgradeBoard) })),
  })) })) }
} })

/** More than anybody makes by hand, so only a file that is broken or a trap is ever cut short. */
export const ROOM = { layouts: 200, pages: 200, items: 500, widgets: 60, tall: 400, far: 20_000 }
const str = (v: unknown, d: string, max = 40) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : d)
const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d)

/** Works on files nobody has checked yet, too. */
export const countWidgets = (x: unknown): number => {
  const list = (v: any): any[] => (Array.isArray(v) ? v : [])
  return list(x).flatMap((p) => list(p?.pages)).flatMap((g) => list(g?.items)).reduce((n, i) => n + list(i?.widgets).length, 0)
}

/** Rebuilds layouts from an imported file. Widget types this version does not know are left out. `copies` gets the old and the new id of each widget that had to have another one. */
export function cleanProfiles(x: unknown, copies: [string, string][] = []): Profile[] | null {
  if (!Array.isArray(x)) return null
  const out: Profile[] = []
  const used = new Set<string>()
  /** Ids are kept so buttons can still name a layout, but the second use of one gets a new id. */
  const once = (v: unknown, taken?: (old: string, id: string) => void) => { const k = str(v, uid()); const id = used.has(k) ? uid() : k; used.add(id); if (id !== k) taken?.(k, id); return id }
  for (const p of x.slice(0, ROOM.layouts) as any[]) {
    if (!p || !Array.isArray(p.pages)) continue
    const pages: Page[] = []
    let open = p.page
    for (const g of p.pages.slice(0, ROOM.pages)) {
      if (!g || !Array.isArray(g.items)) continue
      const items: Item[] = []
      /** What an item was called in the file. Its place there goes by that. */
      const was = new Map<string, unknown>()
      for (const it of g.items.slice(0, ROOM.items)) {
        const widgets = (Array.isArray(it?.widgets) ? it.widgets : []).filter((w: any) => w?.type === 'kanban' || isWidget(w?.type)).slice(0, ROOM.widgets).map((w: any) => { const set = cleanSettings(w.set); return upgradeBoard({ id: once(w.id, (a, b) => copies.push([a, b])), type: w.type as string, ...(set && { set }) }) })
        if (!widgets.length) continue
        const id = once(it.id)
        was.set(id, it.id)
        const free = readPositions(it.free)
        items.push({ id, widgets, ...(free && { free }), active: int(it.active, 0, widgets.length - 1, 0), ...((it.on === 'phone' || it.on === 'wide') && { on: it.on }) })
      }
      const layouts: Layouts = {}
      for (const bp of Object.keys(COLS) as Bp[]) {
        layouts[bp] = items.map((it, n) => {
          const c = (Array.isArray(g.layouts?.[bp]) ? g.layouts[bp] : []).find((q: any) => q?.i === was.get(it.id))
          const w = int(c?.w, 1, COLS[bp], Math.min(4, COLS[bp]))
          return { i: it.id, w, h: int(c?.h, 1, ROOM.tall, 4), x: int(c?.x, 0, COLS[bp] - w, 0), y: int(c?.y, 0, ROOM.far, n * 4) }
        })
      }
      const id = once(g.id, (a, b) => { if (open === a && !pages.some((q) => q.id === a)) open = b })
      pages.push({ id, name: str(g.name, 'Page'), items, layouts })
    }
    if (pages.length) out.push({ id: once(p.id), name: str(p.name, 'Layout'), icon: str(p.icon, 'layout-grid'), pages, page: pages.some((q) => q.id === open) ? open : pages[0]!.id })
  }
  return out.length ? out : null
}
