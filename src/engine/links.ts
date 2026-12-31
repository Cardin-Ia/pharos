import { useEffect, useMemo } from 'react'
import { distinct, eventCount, isCalendar } from '../connect/calendar'
import { SOURCES } from '../connect'
import { keyName, refuse, trial } from '../connect/gate'
import { Trouble, type Answer, type Ask, type Count, type Dated, type Fact, type Io, type Link, type Source } from '../connect/types'
import type { CalEvent } from '../core/types'
import { caps, platform } from '../platform'
import { hear, say } from '../platform/channel'
import { isDemo, PREFIX } from '../platform/storage'
import { broughtBy, linkSet, nameOf, NOTHING, useBrought, useLinks } from '../store/links'
import { useLive, type Feed } from '../store/live'
import { settled } from '../store/persist'
import { answered, fromMain, second } from './feeds'

/** In the demo everything is connected, to made-up data. */
const demoLinks: Link[] = isDemo ? Object.values(SOURCES).map((s) => ({ id: `demo-${s.id}`, source: s.id, set: {}, keys: Object.keys(s.keys ?? {}), on: true, added: 0 })) : []
export const allLinks = (): Link[] => (isDemo ? demoLinks : useLinks.getState().links)

const put = (id: string, patch: Partial<Feed<any>>) => useBrought.setState((s) => ({ [id]: { ...(s[id] ?? NOTHING), ...patch } }))

/** Parts that failed while the rest went well, and how long to wait because of them. */
interface Notes { said: string[]; wait: number }
export function ioFor(l: Link, src: Source, notes: Notes = { said: [], wait: 0 }, as = l.id): Io {
  const now = Date.now()
  const ask = async (a: string | Ask): Promise<Answer> => { const r = await platform.ask(as, typeof a === 'string' ? { url: a } : a); if (!r.ok) throw new Trouble(r.error); return r.data }
  const good = async (a: string | Ask) => { const r = await ask(a); if (r.status < 200 || r.status > 299) throw refuse(src.name, r, now); return r.text }
  return {
    now, desktop: caps.desktop, set: linkSet(l), has: (k) => l.keys.includes(k), ask, text: good, had: as !== l.id && src.id === 'ghnotices' ? null : broughtBy(l.id).data,
    part: async (what, job, instead) => { try { return await job() } catch (e) { notes.said.push(`${what}: ${words(e, src)}`); notes.wait = Math.max(notes.wait, (e as Trouble).wait ?? 0); return instead } },
    json: async (a) => { const t = await good(a); try { return JSON.parse(t) } catch { throw new Trouble(`${src.name} did not answer with data. The address may be wrong.`) } },
  }
}

/** The message of an error can have a piece of the answer in it, which is private. Where it happened is enough. */
const logged = (name: string, e: unknown) => console.error(name, (e as Error)?.name, ((e as Error)?.stack ?? '').split('\n').filter((x) => /^\s+at |@/.test(x) && !/Error:/.test(x)).slice(0, 6).join('\n'))
const words = (e: unknown, src: Source) => { if (e instanceof Trouble) return e.message; logged(src.name, e); return `${src.name} answered in a way Pharos does not understand.` }
/** One try with what is in the form, before anything is kept. */
export async function tryLink(l: Link): Promise<{ ok: true; found: string; data: unknown } | { ok: false; error: string }> {
  const src = SOURCES[l.source]!
  try { const data = await src.load(ioFor(l, src, undefined, trial(l.id))); return { ok: true, data, found: src.found(data) } } catch (e) { return { ok: false, error: words(e, src) } }
}

const paceOf = (l: Link) => {
  const s = SOURCES[l.source]!
  if (s.id === 'spotify' && !broughtBy(l.id).data?.playing) return 30_000
  return s.pace?.(linkSet(l), l.keys) ?? s.every
}
const isFresh = (l: Link) => { const c = broughtBy(l.id); return !!c.okAt && !c.error && Date.now() - c.okAt < paceOf(l) - 50 }
const busy = new Map<string, { run: number; done: Promise<void> }>()
/** When each may be asked again after it asked for a pause or failed. Each failure in a row doubles the time. */
const later = new Map<string, { at: number; fails: number }>()
let runs = 0
/** The day somebody last looked at, so that a refresh does not take it away again. */
const looked = new Map<string, number>()
/** Loads a connection again when its copy is no longer fresh. `force` is the person pressing the button. */
export function loadLink(id: string, force = false, day?: number): Promise<void> {
  if (import.meta.env.MODE === 'mirror') return Promise.resolve()
  const l = allLinks().find((x) => x.id === id)
  const src = l && SOURCES[l.source]
  if (!l || !src || !l.on) return Promise.resolve()
  if (day !== undefined) looked.set(id, day)
  if (second) return fromMain(id, true, force, day)
  const now = Date.now()
  const cur = broughtBy(id)
  const going = busy.get(id)
  if (l.source === 'ghnotices' && now - cur.okAt < cur.data?.interval) return Promise.resolve()
  if (going && !force) return going.done
  if (!force && (isFresh(l) || (later.get(id)?.at ?? 0) > now)) return Promise.resolve()
  const run = ++runs
  const done = (async () => {
    put(id, { busy: true })
    await null
    let patch: Partial<Feed<any>>
    const notes: Notes = { said: [], wait: 0 }
    try {
      // A window that has just opened asks the others first. They only tell by themselves when something new comes in.
      if (!isDemo && !force && !cur.okAt) { say({ missing: id }); await new Promise((r) => setTimeout(r, 80)); if (busy.get(id)?.run !== run) return }
      const known = () => { const c = broughtBy(id); return !force && (c.okAt > now || (!cur.okAt && isFresh(l))) }
      const data = isDemo ? src.demo(now) : await alone(id, () => (known() ? undefined : src.load({ ...ioFor(l, src, notes), day: looked.get(id) })))
      // Another window was at it, and it told this one what it got.
      if (data === undefined) { if (busy.get(id)?.run === run) { busy.delete(id); put(id, { busy: false }) } return }
      const at = Date.now()
      patch = { data, error: null, note: notes.said.join(' ') || null, busy: false, at, okAt: at }
    } catch (e) {
      const fails = (later.get(id)?.fails ?? 0) + 1
      later.set(id, { fails, at: Date.now() + Math.max((e as Trouble).wait ?? 0, Math.min(3600e3, Math.min(paceOf(l), 60e3) * 2 ** (fails - 1))) })
      patch = { error: words(e, src), busy: false, at: Date.now() }
    }
    // Something newer was started, or it was disconnected in the meantime.
    if (busy.get(id)?.run !== run) return
    busy.delete(id)
    // It was set up anew, here or in another window. What the old setup brought is not what was asked for.
    if (!isDemo && allLinks().find((x) => x.id === id)?.rev !== l.rev) { put(id, { busy: false }); return }
    if (!patch.error) { if (notes.wait) later.set(id, { fails: 0, at: Date.now() + notes.wait }); else later.delete(id) }
    put(id, patch)
    if (!isDemo && patch.data !== undefined) say({ brought: id, rev: l.rev, data: patch.data, note: patch.note!, at: patch.okAt! })
  })()
  busy.set(id, { run, done })
  return done
}
/** One window at a time asks a service. The others wait, and take what the first one got. */
async function alone<T>(id: string, job: () => T | Promise<T>): Promise<T> {
  if (!globalThis.navigator?.locks) return job()
  let first = true
  return navigator.locks.request(`${PREFIX}link:${id}`, { ifAvailable: true }, async (lock) => { first = !!lock; return first ? await job() : undefined as T }).then((x) => (first ? x : navigator.locks.request(`${PREFIX}link:${id}`, async () => {
    // What the other window says takes a moment to get here.
    await new Promise((r) => setTimeout(r, 80))
    return job()
  })))
}
/** Forgets what a connection brought, here and in the other windows. */
const drop = (id: string) => { busy.delete(id); later.delete(id); useBrought.setState((s) => { const { [id]: _, ...rest } = s; return rest }, true) }
hear((w) => {
  // Another window just loaded this one, so there is no need to ask twice.
  if ('brought' in w && useLinks.getState().links.some((l) => l.id === w.brought && l.rev === w.rev) && w.at > broughtBy(w.brought).okAt) put(w.brought, { data: w.data, error: null, note: w.note, busy: false, at: w.at, okAt: w.at })
  if ('unlinked' in w) drop(w.unlinked)
  if ('want' in w && w.link && caps.desktop && platform.role === 'main') void loadLink(w.want, w.force === true, typeof w.day === 'number' ? w.day : undefined).then(() => say({ have: w.want, link: true, feed: broughtBy(w.want) }))
  if ('have' in w && w.link && second) { put(w.have, w.feed as Feed<any>); answered(`link ${w.have}`) }
  if ('missing' in w) {
    const l = isDemo ? undefined : useLinks.getState().links.find((x) => x.id === w.missing)
    const c = broughtBy(w.missing)
    if (l && isFresh(l)) say({ brought: l.id, rev: l.rev, data: c.data, note: c.note!, at: c.okAt })
  }
})

/** Keeps the keys of a connection. They go to these hosts and nowhere else. */
export async function keepKeys(l: Link, keys: Record<string, string>, remember: boolean, as = l.id): Promise<string | null> {
  const src = SOURCES[l.source]!
  let hosts: string[]
  try { hosts = src.hosts?.(linkSet(l), keys) ?? [] } catch { return 'That is not a web address.' }
  for (const [k, v] of Object.entries(keys)) { const r = await platform.keep(keyName(as, k), v, hosts, remember); if (!r.ok) return r.error }
  return null
}
export const dropKeys = async (id: string, keys: string[]) => { for (const k of keys) await platform.secrets.clear(keyName(id, k)) }
/** A connection as it is from now on. What the old one brought goes at once. */
export function connect(l: Link, data?: unknown) {
  useLinks.getState().put({ ...l, rev: Date.now() })
  drop(l.id)
  if (data !== undefined) { const at = Date.now(); put(l.id, { data, at, okAt: at }) }
  void settled().then(() => say({ unlinked: l.id }))
}
export async function disconnect(id: string) {
  const l = useLinks.getState().links.find((x) => x.id === id)
  if (!l) return
  if (SOURCES[l.source]?.signIn) await platform.signOut?.(id)
  if (l.source === 'canvas') await platform.school?.(null)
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
    if (import.meta.env.MODE === 'mirror') return
    const all = () => { if (!document.hidden) for (const id of ids.split(',')) if (id) void loadLink(id) }
    all()
    const t = setInterval(all, Math.max(5000, Math.min(60e3, SOURCES[source]?.every ?? 60e3)))
    document.addEventListener('visibilitychange', all)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', all) }
  }, [ids, source])
  const brought = useBrought()
  return links.map((link) => ({ link, name: nameOf(link), feed: brought[link.id] ?? NOTHING }))
}

export interface Told<T> { link: Link; name: string; items: T[]; /** Set when it no longer answers: from when this copy is. */ asOf: number | null }
/** What every connection has to say about one thing, going by what is loaded. One that breaks does not take the others with it. */
export function gather<K extends 'news' | 'dates' | 'events' | 'facts' | 'counts'>(what: K, now = Date.now()): Told<any>[] {
  return allLinks().flatMap((link) => {
    const src = SOURCES[link.source]
    const { data, error, okAt } = broughtBy(link.id)
    if (!link.on || !src?.[what] || data === null) return []
    try { return [{ link, name: nameOf(link), asOf: error ? okAt : null, items: (src[what] as (d: unknown, s: unknown, n: number) => unknown[])(data, linkSet(link), now) }] } catch (e) { logged(src.name, e); return [] }
  })
}
/** Said as true right now, so a copy that could not be refreshed for half an hour does not count. */
export const facts = (now = Date.now()) => (gather('facts', now) as Told<Fact>[]).filter((t) => !t.asOf || now - t.asOf < 30 * 60e3).flatMap((t) => t.items.map((f) => ({ ...f, from: t.name, id: `${t.link.id}:${f.id}` }))).sort((a, b) => b.weight - a.weight)
export const dated = () => (gather('dates') as Told<Dated>[]).flatMap((t) => t.items.map((d) => ({ ...d, from: t.name, asOf: t.asOf, id: `${t.link.id}:${d.id}` }))).sort((a, b) => a.at - b.at)
export const counted = () => {
  const groups = gather('counts') as Told<Count>[]
  const others = groups.filter((t) => !isCalendar(SOURCES[t.link.source]))
  const out = others.flatMap((t) => t.items.map((c) => ({ ...c, from: t.name })))
  if (others.length < groups.length) out.push({ ...eventCount(eventsElsewhere()), from: 'Calendars' })
  return out
}
/** What is still due somewhere else, in the shape of a deadline, for everything that looks at both. */
export const dueElsewhere = () => dated().filter((d) => !d.done).map((d) => ({ id: d.id, title: d.title, at: d.at, createdAt: 0, of: d.of, from: d.from, asOf: d.asOf, url: d.url }))
/** Events that connections bring, next to the ones in the calendar. */
export function eventsElsewhere(known: CalEvent[] = []) {
  if (known === useLive.getState().calendar.data?.events) return []
  return distinct((gather('events') as Told<CalEvent>[]).flatMap((t) => t.items.map((e) => ({ ...e, calendar: e.calendar ?? t.name }))), known)
}
/** Loads what has something to tell even when no widget shows it. */
export const loadAll = () => Promise.all(allLinks().filter((l) => { const s = SOURCES[l.source]; return l.on && s && (s.news || s.dates || s.events || s.facts) }).map((l) => loadLink(l.id)))
