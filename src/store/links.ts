import { create } from 'zustand'
import { SOURCES } from '../connect'
import type { Link } from '../connect/types'
import { cleanSettings, valuesOf } from '../core/options'
import type { Feed } from './live'
import { saved } from './persist'

interface LinksState {
  /** What the person connected. Keys are not in here, only their names. */
  links: Link[]
  put: (l: Link) => void
  remove: (id: string) => void
}
export const useLinks = saved<LinksState>('links', (set) => ({
  links: [],
  put: (l) => set((s) => ({ links: s.links.some((x) => x.id === l.id) ? s.links.map((x) => (x.id === l.id ? l : x)) : [...s.links, l] })),
  remove: (id) => set((s) => ({ links: s.links.filter((x) => x.id !== id) })),
}))

const EMPTY: Feed<any> = { data: null, error: null, note: null, busy: false, at: 0, okAt: 0 }
/** What the connections brought. Never saved to disk, so an old copy can never pass for a fresh one. */
export const useBrought = create<Record<string, Feed<any>>>(() => ({}))
export const broughtBy = (id: string): Feed<any> => useBrought.getState()[id] ?? EMPTY
export const NOTHING = EMPTY

/** The settings of a connection as its source allows them. */
export const linkSet = (l: Pick<Link, 'source' | 'set'>) => valuesOf(SOURCES[l.source]?.fields ?? {}, l.set)
export const nameOf = (l: Link) => l.name || SOURCES[l.source]?.name || l.source

/** Connections from a file. They come in switched off and without keys, so nothing is asked of anyone before the person says so. */
export function cleanLinks(x: unknown, id: () => string): Link[] {
  return (Array.isArray(x) ? x : []).slice(0, 60).flatMap((o): Link[] => (o && typeof o === 'object' && typeof o.source === 'string' && Object.hasOwn(SOURCES, o.source)
    ? [{ id: id(), source: o.source, set: cleanSettings(o.set) ?? {}, keys: [], on: false, added: Date.now(), ...(typeof o.name === 'string' && o.name.trim() && { name: o.name.trim().slice(0, 40) }) }] : []))
}
