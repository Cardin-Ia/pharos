import { useEffect, useMemo } from 'react'
import { SOURCES } from '../connect'
import { keyName, refuse } from '../connect/gate'
import { Trouble, type Answer, type Ask, type Count, type Dated, type Fact, type Io, type Link, type Source } from '../connect/types'
import type { CalEvent } from '../core/types'
import { caps, platform } from '../platform'
import { hear, say } from '../platform/channel'
import { isDemo } from '../platform/storage'
import { broughtBy, linkSet, nameOf, NOTHING, useBrought, useLinks } from '../store/links'
import type { Feed } from '../store/live'
import { settled } from '../store/persist'

/** In the demo everything is connected, to made-up data. */
const demoLinks: Link[] = isDemo ? Object.values(SOURCES).map((s) => ({ id: `demo-${s.id}`, source: s.id, set: {}, keys: Object.keys(s.keys ?? {}), on: true, added: 0 })) : []
export const allLinks = (): Link[] => (isDemo ? demoLinks : useLinks.getState().links)

const put = (id: string, patch: Partial<Feed<any>>) => useBrought.setState((s) => ({ [id]: { ...(s[id] ?? NOTHING), ...patch } }))

export function ioFor(l: Link, src: Source): Io {
  const now = Date.now()
  const ask = async (a: string | Ask): Promise<Answer> => { const r = await platform.ask(l.id, typeof a === 'string' ? { url: a } : a); if (!r.ok) throw new Trouble(r.error); return r.data }
  const good = async (a: string | Ask) => { const r = await ask(a); if (r.status < 200 || r.status > 299) throw refuse(src.name, r, now); return r.text }
  return {
    now, desktop: caps.desktop, set: linkSet(l), has: (k) => l.keys.includes(k), ask, text: good,
    json: async (a) => { const t = await good(a); try { return JSON.parse(t) } catch { throw new Trouble(`${src.name} did not answer with data. The address may be wrong.`) } },
  }
}

const words = (e: unknown, src: Source) => { if (e instanceof Trouble) return e.message; console.error(e); return `${src.name} answered in a way Pharos does not understand.` }
/** One try with what is in the form, before anything is kept. */
export async function tryLink(l: Link): Promise<{ ok: true; found: string; data: unknown } | { ok: false; error: string }> {
  const src = SOURCES[l.source]!
  try { const data = await src.load(ioFor(l, src)); return { ok: true, data, found: src.found(data) } } catch (e) { return { ok: false, error: words(e, src) } }
}

const paceOf = (l: Link) => { const s = SOURCES[l.source]!; return s.pace?.(linkSet(l)) ?? s.every }
const busy = new Map<string, { run: number; done: Promise<void> }>()
/** When each may be asked again after it asked for a pause or failed. Each failure in a row doubles the time. */
const later = new Map<string, { at: number; fails: number }>()
let runs = 0
/** Loads a connection again when its copy is no longer fresh. `force` is the person pressing the button. */
export function loadLink(id: string, force = false): Promise<void> {
  const l = allLinks().find((x) => x.id === id)
  const src = l && SOURCES[l.source]
  if (!l || !src || !l.on) return Promise.resolve()
  const now = Date.now()
  const cur = broughtBy(id)
  const going = busy.get(id)
  if (going && !force) return going.done
  if (!force && ((cur.okAt && !cur.error && now - cur.okAt < paceOf(l) - 50) || (later.get(id)?.at ?? 0) > now)) return Promise.resolve()
  const run = ++runs
  const done = (async () => {
    put(id, { busy: true })
    await null
    let patch: Partial<Feed<any>>
    try {
      const data = isDemo ? src.demo(now) : await src.load(ioFor(l, src))
      const at = Date.now()
      patch = { data, error: null, busy: false, at, okAt: at }
    } catch (e) {
      const fails = (later.get(id)?.fails ?? 0) + 1
      later.set(id, { fails, at: Date.now() + Math.max((e as Trouble).wait ?? 0, Math.min(3600e3, Math.min(paceOf(l), 60e3) * 2 ** (fails - 1))) })
      patch = { error: words(e, src), busy: false, at: Date.now() }
    }
    // Something newer was started, or it was disconnected in the meantime.
    if (busy.get(id)?.run !== run) return
    busy.delete(id)
    if (!patch.error) later.delete(id)
    put(id, patch)
    if (!isDemo && patch.data !== undefined) say({ brought: id, data: patch.data, at: patch.okAt! })
  })()
  busy.set(id, { run, done })
  return done
}
/** Forgets what a connection brought, here and in the other windows. */
const drop = (id: string) => { busy.delete(id); later.delete(id); useBrought.setState((s) => { const { [id]: _, ...rest } = s; return rest }, true) }
hear((w) => {
  // Another window just loaded this one, so there is no need to ask twice.
  if ('brought' in w && useLinks.getState().links.some((l) => l.id === w.brought) && w.at > broughtBy(w.brought).okAt) put(w.brought, { data: w.data, error: null, busy: false, at: w.at, okAt: w.at })
  if ('unlinked' in w) drop(w.unlinked)
})

/** Keeps the keys of a connection. They go to these hosts and nowhere else. */
export async function keepKeys(l: Link, keys: Record<string, string>, remember: boolean): Promise<string | null> {
  const src = SOURCES[l.source]!
  let hosts: string[]
  try { hosts = src.hosts?.(linkSet(l), keys) ?? [] } catch { return 'That is not a web address.' }
  for (const [k, v] of Object.entries(keys)) { const r = await platform.keep(keyName(l.id, k), v, hosts, remember); if (!r.ok) return r.error }
  return null
}
export const dropKeys = async (id: string, keys: string[]) => { for (const k of keys) await platform.secrets.clear(keyName(id, k)) }
/** A connection as it is from now on. What the old one brought goes at once. */
export function connect(l: Link, data?: unknown) {
  useLinks.getState().put(l)
  drop(l.id)
  if (data !== undefined) { const at = Date.now(); put(l.id, { data, at, okAt: at }) }
  void settled().then(() => say({ unlinked: l.id }))
}
export async function disconnect(id: string) {
  const l = useLinks.getState().links.find((x) => x.id === id)
  if (!l) return
  useLinks.getState().remove(id)
  drop(id)
  await dropKeys(id, Object.keys(SOURCES[l.source]?.keys ?? {}))
  void settled().then(() => say({ unlinked: id }))
}

export interface Linked<D = any> { link: Link; name: string; feed: Feed<D> }
/** The connections of one kind, kept fresh while something on screen uses them. `only` is the id of one of them. */
export function useLinked<D = any>(source: string, only = ''): Linked<D>[] {
  const saved = useLinks((s) => s.links)
  const links = useMemo(() => (isDemo ? demoLinks : saved).filter((l) => l.source === source && l.on && (!only || l.id === only)), [saved, source, only])
  const ids = links.map((l) => l.id).join()
  useEffect(() => {
    const all = () => { if (!document.hidden) for (const id of ids.split(',')) if (id) void loadLink(id) }
    all()
    const t = setInterval(all, Math.max(5000, Math.min(60e3, SOURCES[source]?.every ?? 60e3)))
    document.addEventListener('visibilitychange', all)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', all) }
  }, [ids, source])
  const brought = useBrought()
  return links.map((link) => ({ link, name: nameOf(link), feed: brought[link.id] ?? NOTHING }))
}

export interface Told<T> { link: Link; name: string; items: T[] }
/** What every connection has to say about one thing, going by what is loaded. One that breaks does not take the others with it. */
export function gather<K extends 'news' | 'dates' | 'events' | 'facts' | 'counts'>(what: K, now = Date.now()): Told<any>[] {
  return allLinks().flatMap((link) => {
    const src = SOURCES[link.source]
    const data = broughtBy(link.id).data
    if (!link.on || !src?.[what] || data === null) return []
    try { return [{ link, name: nameOf(link), items: (src[what] as (d: unknown, s: unknown, n: number) => unknown[])(data, linkSet(link), now) }] } catch (e) { console.error(e); return [] }
  })
}
export const facts = (now = Date.now()) => (gather('facts', now) as Told<Fact>[]).flatMap((t) => t.items.map((f) => ({ ...f, from: t.name, id: `${t.link.id}:${f.id}` }))).sort((a, b) => b.weight - a.weight)
export const dated = () => (gather('dates') as Told<Dated>[]).flatMap((t) => t.items.map((d) => ({ ...d, from: t.name, id: `${t.link.id}:${d.id}` }))).sort((a, b) => a.at - b.at)
export const counted = () => (gather('counts') as Told<Count>[]).flatMap((t) => t.items.map((c) => ({ ...c, from: t.name })))
/** What is still due somewhere else, in the shape of a deadline, for everything that looks at both. */
export const dueElsewhere = () => dated().filter((d) => !d.done).map((d) => ({ id: d.id, title: d.title, at: d.at, createdAt: 0, of: d.of, from: d.from, url: d.url }))
/** Events that connections bring, next to the ones in the calendar. */
export const eventsElsewhere = () => (gather('events') as Told<CalEvent>[]).flatMap((t) => t.items.map((e) => ({ ...e, uid: `${t.link.id}:${e.uid}`, calendar: e.calendar ?? t.name })))
/** Loads what has something to tell even when no widget shows it. */
export const loadAll = () => Promise.all(allLinks().filter((l) => { const s = SOURCES[l.source]; return l.on && s && (s.news || s.dates || s.events || s.facts) }).map((l) => loadLink(l.id)))
