import { BUDDIES } from '../buddies/list'
import { ALERTS, REST } from '../buddies/who'
import { recordActivity } from '../store/activity'
import { allActions, cleanDeck, needsDesktop } from '../core/actions'
import { SOURCES } from '../connect'
import type { Link } from '../connect/types'
import { blankText, deckForExport, looksPrivate } from '../core/secrets'
import { cleanKeys } from '../core/keys'
import { cleanLife, type LifeData } from '../core/life'
import { archived } from '../core/numbers'
import { cleanRepeat } from '../core/repeat'
import { cleanRule } from '../core/rules'
import { CARRIED, cleanThings, heldToo, MANY, type Carried } from '../core/things'
import { cleanPrice, priceKey, type Price } from '../core/tokens/pricing'
import type { Action, Deadline, Deck, DoneEntry, Note, Reminder, Rule, Step, Task } from '../core/types'
import { caps, platform } from '../platform'
import { say } from '../platform/channel'
import { PREFIX } from '../platform/storage'
import { keepFeedsRight } from '../engine/feeds'
import { dropMedia } from '../backgrounds/media'
import { BackupFailed, importSaved } from '../store/backup'
import { cleanContents, PLACES, useContents, type Contents } from '../store/contents'
import { useData, type FocusEntry } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { cleanProfiles, countWidgets, useLayout, type Profile, type WidgetRef } from '../store/layout'
import { cleanLinks, useLinks } from '../store/links'
import { useRules } from '../store/rules'
import { clearSaved, patchSaved, uid } from '../store/persist'
import { useLife } from '../store/life'
import { useThings } from '../store/things'
import { type Plan as Block, usePlans } from '../today/plan'
import { settings, useSettings, type Settings } from '../store/settings'
import { confirmBox, toast, ui } from '../store/ui'
import { cleanTheme, THEMES, type Theme } from '../theme/themes'
import { pickFile } from './kit'

type Check = (v: any) => boolean
const num = (lo: number, hi: number): Check => (v) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const whole = (lo: number, hi: number): Check => (v) => Number.isInteger(v) && v >= lo && v <= hi
const flag: Check = (v) => typeof v === 'boolean'
const one = (...o: unknown[]): Check => (v) => o.includes(v)
const hex: Check = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const text = (max: number): Check => (v) => typeof v === 'string' && v.length <= max
const shape = (o: Record<string, Check>): Check => (v) => !!v && typeof v === 'object' && Object.keys(v).length === Object.keys(o).length && Object.entries(o).every(([k, ok]) => ok(v[k]))

/** Settings worth carrying to another computer, and what each may hold. Keys and tokens are never part of an export. */
const CARRY = {
  sceneBuddy: flag, lighthouseKeeper: flag, overview: flag, looseGrid: flag, freePlacement: flag, phoneHome: flag, hand: one('off', 'left', 'right'), sceneDetail: one('default', '2d', '3d'), buddyDetail: one('default', '2d', '3d'),
  theme: text(60),
  autoTheme: shape({ on: flag, day: text(60), night: text(60), focus: text(60), from: whole(0, 23), to: whole(0, 23), profiles: (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 50 && Object.values(v).every((x) => text(60)(x)) }),
  background: one(null, 'lighthouse', 'bedroom', 'reef', 'station', 'city', 'garden', 'cabin', 'islands', 'aquarium', 'harbor', 'lens', 'aurora', 'contours', 'radar', 'flags', 'godrays', 'mesh', 'gradient', 'none'),
  backgroundDim: num(0, 0.8), gradient: shape({ from: hex, to: hex, angle: num(0, 360) }), performance: one('auto', 'high', 'low'), motion: one('system', 'full', 'reduced'),
  depth: one('3d', '2d'), tilt: flag, world: shape({ lamp: flag, weather: flag, focus: flag, day: flag }), clock24: flag, celsius: flag, buddy: shape({ on: flag, id: one(...BUDDIES.map((b) => b.id)), size: num(0.6, 1.8), x: num(0, 1) }),
  talk: shape({ chat: one('quiet', 'normal', 'chatty'), brief: flag, point: flag, sit: flag }), voice: (v) => { if (!v || typeof v !== 'object') return false; const { kind, own, offered, ...rest } = v; return shape({ on: flag, volume: num(0, 1), uri: (x) => x === null || text(300)(x) })(rest) && one(undefined, 'natural', 'system')(kind) && one(undefined, true)(offered) && (own === undefined || (!!own && typeof own === 'object' && Object.entries(own).every(([k, x]) => BUDDIES.some((b) => b.id === k) && text(30)(x)))) }, sound: shape({ on: flag, volume: num(0, 1) }), ring: flag,
  sounds: shape({ signals: flag, done: flag, focus: flag, deck: flag, panels: flag, sea: flag }),
  quiet: shape({ enabled: flag, from: whole(0, 1439), to: whole(0, 1439) }), repeatUrgent: flag, urgentBreaksThrough: flag, eventLead: whole(0, 60), brief: flag,
  budget: shape({ on: flag, amount: num(1, 100_000), period: one('week', 'month') }), focus: shape({ work: whole(1, 240), short: whole(1, 120), long: whole(1, 240) }),
  codexFast: flag, deckColumns: whole(2, 8), dockSide: one('left', 'right'), mailQuery: text(500),
  sources: (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 100 && Object.entries<any>(v).every(([k, x]) => k.length <= 40 && !!x && typeof x === 'object' && Object.entries(x).every(([a, b]) => (a === 'buddy' ? BUDDIES.some((who) => who.id === b) : a === 'mute' ? b === true : a === 'sound' && typeof b === 'string' && (b as string).length <= 20))),
  carriers: (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, id]) => (k === REST || ALERTS.some((a) => a.id === k)) && BUDDIES.some((b) => b.id === id)),
  keys: (v) => !!v && typeof v === 'object' && Object.keys(cleanKeys(v)).length === Object.keys(v).length,
} satisfies Partial<Record<keyof Settings, Check>>
const KEYS = Object.keys(CARRY) as (keyof typeof CARRY)[]

/** Everything in an export file, and how many key-like values had to be left out of the deck. */
export function buildExport(withContent: boolean) {
  const s = settings()
  const d = useData.getState()
  const l = useLayout.getState()
  let { deck, removed } = deckForExport(useDeck.getState())
  // What is connected goes along, so it is quick to set up again. The keys stay here.
  const links = useLinks.getState().links.map(({ source, name, set }, i) => ({ id: `link-${i + 1}`, source, name, set: Object.fromEntries(Object.entries(set).map(([k, v]) => { if (SOURCES[source]?.own?.includes(k) && looksPrivate(String(v))) { removed++; return [k, ''] } const b = typeof v === 'string' ? blankText(v) : null; removed += b?.found ?? 0; return [k, b ? b.text : v] })) }))
  // Their ids stay here as well, so what points at one says which in the list it is.
  const nth = (id: string) => { const i = useLinks.getState().links.findIndex((l) => l.id === id); return i < 0 ? id : `link-${i + 1}` }
  deck = { ...deck, boards: Object.fromEntries(Object.entries(deck.boards).map(([k, b]) => [k, { ...b, slots: b.slots.map((s) => (s.kind === 'action' && s.action.shows?.of === 'link' ? { ...s, action: { ...s.action, shows: { of: 'link' as const, id: nth(s.action.shows.id) } } } : s)) }])) }
  // The settings of a widget can hold an address that opens something for whoever has it.
  const plain = (v: unknown) => { if (typeof v !== 'string') return v; if (looksPrivate(v)) { removed++; return '' } if (/^https?:\/\/\S+$/.test(v)) return v; const b = blankText(v); removed += b.found; return b.text }
  const outward = (set: NonNullable<WidgetRef['set']>, type: string) => Object.fromEntries(Object.entries(set).map(([k, v]) => [k, plain(type !== 'ownboard' && k === 'from' && typeof v === 'string' ? nth(v) : v)])) as typeof set
  const profiles = l.profiles.map((p) => ({ ...p, pages: p.pages.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, widgets: i.widgets.map((w) => (w.set ? { ...w, set: outward(w.set, w.type) } : w)) })) })) }))
  // Pictures stay on this device. What was copied may well hold a password.
  const t = useThings.getState()
  const clips = t.clips.flatMap((c) => { if (c.kind === 'picture' || !withContent) return []; const b = blankText(c.text); removed += b.found; return [{ ...c, text: b.text }] })
  const things = Object.fromEntries((Object.keys(CARRIED) as (keyof typeof CARRIED)[]).map((k) => [k, k === 'clips' ? clips : t[k]]))
  const { fedAt: _, ...life } = useLife.getState()
  const snippets = withContent ? life.snippets.map((x) => { const b = blankText(x.text); removed += b.found; return { ...x, text: b.text } }) : []
  const modes = Object.fromEntries(Object.entries(useContents.getState().by).map(([place, list]) => [place, list!.map((w) => (w.set ? { ...w, set: outward(w.set, w.type) } : w))]))
  const file = {
    app: 'pharos', version: 1, made: new Date().toISOString(),
    // Your own picture or video stays on this device, so a background that needs it is left out too.
    settings: Object.fromEntries(KEYS.filter((k) => CARRY[k](s[k])).map((k) => [k, s[k]])), themes: s.customThemes, prices: s.prices,
    layouts: { profiles, active: l.active }, modes, deck,
    ...(withContent && { content: { tasks: d.tasks, deadlines: d.deadlines, notes: d.notes, reminders: d.reminders, focusLog: d.focusLog, doneLog: d.doneLog, plans: usePlans.getState().plans, things, life: { ...life, snippets } } }), rules: useRules.getState().rules, links,
  }
  return { file, removed }
}

export function exportFile(withContent: boolean) {
  const { file, removed } = buildExport(withContent)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }))
  a.download = `pharos-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  toast(removed ? `Saved. ${removed} value${removed === 1 ? '' : 's'} in your buttons, connections and clipboard shelf looked like a key or password and ${removed === 1 ? 'was' : 'were'} left out.` : 'Saved a copy.', 'good')
}

export interface Plan {
  settings: Partial<Settings>
  themes: Theme[]
  prices: Price[]
  layouts: { profiles: Profile[]; active: string } | null
  /** Widgets that were in the file twice under one id: that id, and the one the second got. */
  copies: [string, string][]
  /** What the island, the dock and the other modes hold. */
  modes: Contents['by'] | null
  deck: Deck | null
  content: Partial<{ tasks: Task[]; deadlines: Deadline[]; notes: Note[]; reminders: Reminder[]; focusLog: FocusEntry[]; doneLog: DoneEntry[] }> | null
  /** What the everyday widgets hold. */
  things: Carried | null
  /** What the workspace, money and leisure widgets hold. */
  life: Partial<LifeData> | null
  /** Focus blocks planned for later. */
  plans: Block[] | null
  /** They come in switched off. */
  rules: Rule[]
  links: Link[]
  /** What is in the file, in words. */
  has: string[]
  /** Which of the person's own things it takes the place of. */
  replaces: string[]
  /** What will not come along, and why. */
  left: string[]
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 8.64e15
const MOST = 20_000

/** Reads and checks a whole file without changing anything. Throws when it is not a file Pharos can use. */
export function planImport(j: any): Plan {
  if (!j || typeof j !== 'object' || j.app !== 'pharos') throw new Error('That is not a Pharos export file.')
  if (j.version !== undefined && j.version !== 1) throw new Error('That file was made by a newer version of Pharos. Update this one first.')
  const left: string[] = []
  const lose = (n: number, what: string, many?: string) => { if (n > 0) left.push(count(n, what, many)) }
  const has: string[] = []
  const replaces: string[] = []
  const list = (x: unknown): any[] => (Array.isArray(x) ? x : [])

  const patch: Record<string, unknown> = {}
  const mine = settings()
  const themes: Theme[] = []
  for (const t of list(j.themes).map(cleanTheme)) if (t && themes.length < 100 && ![...THEMES, ...themes].some((x) => x.id === t.id)) themes.push(t)
  lose(list(j.themes).length - themes.length, 'theme')
  if (themes.length) {
    const kept = mine.customThemes.filter((x) => !themes.some((t) => t.id === x.id))
    has.push(count(themes.length, 'theme'))
    if (kept.length < mine.customThemes.length) replaces.push(count(mine.customThemes.length - kept.length, 'theme'))
  }
  const given = j.settings && typeof j.settings === 'object' ? j.settings : {}
  const known = [...THEMES, ...mine.customThemes, ...themes].map((t) => t.id)
  let badSettings = 0
  for (const k of KEYS) {
    if (!Object.hasOwn(given, k)) continue
    if (CARRY[k](given[k]) && (k !== 'theme' || known.includes(given[k]))) patch[k] = given[k]
    else badSettings++
  }
  if (KEYS.some((k) => k in patch)) { has.push('settings'); replaces.push('settings') }
  lose(badSettings, 'setting')
  const prices = new Map<string, Price>()
  for (const p of list(j.prices).slice(0, 1000)) { const c = cleanPrice(p); if (c) prices.set(priceKey(c), c) }
  lose(list(j.prices).length - prices.size, 'price')
  if (prices.size) {
    const kept = mine.prices.filter((p) => !prices.has(priceKey(p)))
    has.push(count(prices.size, 'price'))
    if (kept.length < mine.prices.length) replaces.push(count(mine.prices.length - kept.length, 'price'))
  }

  const copies: Plan['copies'] = []
  const profiles = cleanProfiles(j.layouts?.profiles, copies)
  const layouts = profiles && { profiles, active: profiles.some((p) => p.id === j.layouts.active) ? (j.layouts.active as string) : profiles[0]!.id }
  if (profiles) {
    has.push(count(profiles.length, 'layout')); replaces.push('layouts')
    lose(countWidgets(j.layouts.profiles) - countWidgets(profiles), 'widget')
  } else if (j.layouts) left.push('the layouts')

  const inPages = new Set((profiles ?? useLayout.getState().profiles).flatMap((p) => p.pages).flatMap((p) => p.items).flatMap((i) => i.widgets).map((w) => w.id))
  const filled = cleanContents(j.modes, uid, inPages)
  const modes = Object.keys(filled.by).length ? filled.by : null
  if (modes) {
    has.push(`what is in ${count(Object.keys(modes).length, 'mode')}`)
    if (PLACES.some((p) => modes[p] && useContents.getState().by[p])) replaces.push('changes to those modes')
  }
  lose(filled.lost, 'part of a mode', 'parts of modes')

  const got = cleanDeck(j.deck)
  if (got) {
    has.push(count(allActions(got.deck).length, 'button')); replaces.push('deck')
    lose(got.skipped, 'button or folder', 'buttons or folders')
    lose(got.pages, 'deck page')
    lose(got.keys, 'private header value', 'private header values')
  } else if (j.deck) left.push('the deck')

  let content: Plan['content'] = null
  let things: Plan['things'] = null
  let life: Plan['life'] = null
  let plans: Plan['plans'] = null
  if (j.content && typeof j.content === 'object') {
    let lost = 0
    const rows = <T,>(x: unknown, make: (o: any) => T | null): T[] => {
      const out: T[] = []
      for (const o of list(x)) { const r = o && typeof o === 'object' && out.length < MOST ? make(o) : null; if (r) out.push(r); else lost++ }
      return out
    }
    const seen = new Set<string>()
    const validId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 80
    const id = (v: unknown) => { const k = validId(v) && !seen.has(v) ? v : uid(); seen.add(k); return k }
    const title = (v: unknown) => (typeof v === 'string' && v.trim() ? v.slice(0, 500) : null)
    const now = Date.now()
    const all = {
      tasks: () => rows(j.content.tasks, (o): Task | null => (title(o.title) ? { id: id(o.id), title: title(o.title)!, done: o.done === true, createdAt: isNum(o.createdAt) ? o.createdAt : now, ...(isNum(o.due) && { due: o.due, ...(o.dueDay === true && { dueDay: true }) }), ...(isNum(o.doneAt) && { doneAt: o.doneAt }) } : null)),
      deadlines: () => rows(j.content.deadlines, (o): Deadline | null => (title(o.title) && isNum(o.at) ? { id: id(o.id), title: title(o.title)!, at: o.at, createdAt: isNum(o.createdAt) ? o.createdAt : now, ...(isNum(o.doneAt) && { doneAt: o.doneAt }), ...(title(o.tag) && { tag: o.tag.slice(0, 40) as string }) } : null)).sort((a, b) => a.at - b.at),
      notes: () => rows(j.content.notes, (o): Note | null => (typeof o.text === 'string' && o.text.length <= 1_000_000 ? { id: id(o.id), text: o.text, updatedAt: isNum(o.updatedAt) ? o.updatedAt : now, tint: whole(0, 5)(o.tint) ? o.tint : 0 } : null)),
      reminders: () => rows(j.content.reminders, (o): Reminder | null => (title(o.title) && isNum(o.at) ? { id: id(o.id), title: title(o.title)!, at: o.at, priority: one('low', 'normal', 'high', 'urgent')(o.priority) ? o.priority : 'normal', ...(isNum(o.firedAt) && { firedAt: o.firedAt }), ...(cleanRepeat(o.repeat) && { repeat: cleanRepeat(o.repeat) }),
        ...(o.before && one('task', 'deadline')(o.before.kind) && text(80)(o.before.id) && num(0, 366 * 86400e3)(o.before.ms) && { before: { kind: o.before.kind, id: o.before.id, ms: o.before.ms } }) } : null)).sort((a, b) => a.at - b.at),
      focusLog: () => rows(j.content.focusLog, (o): FocusEntry | null => (isNum(o.at) && num(0, 1440)(o.minutes) ? { at: o.at, minutes: o.minutes, ...(title(o.label) && { label: o.label.slice(0, 80) as string }) } : null)),
      doneLog: () => rows(j.content.doneLog, (o): DoneEntry | null => (title(o.title) && isNum(o.at) && one('task', 'deadline')(o.kind) ? { id: validId(o.id) ? o.id : uid(), kind: o.kind, title: title(o.title)!, at: o.at, ...(isNum(o.due) && { due: o.due }) } : null)),
    }
    // Only lists that are in the file take the place of yours, and only when they hold something.
    const got = (Object.keys(all) as (keyof typeof all)[]).filter((k) => list(j.content[k]).length).map((k) => [k, all[k]()] as const).filter(([, rs]) => rs.length)
    if (got.length) {
      content = Object.fromEntries(got)
      const names = { tasks: 'task', deadlines: 'deadline', notes: 'note', reminders: 'reminder', focusLog: 'focus session', doneLog: 'finished thing' }
      for (const [k, rs] of got) { has.push(count(rs.length, names[k])); replaces.push(`${names[k]}s`) }
    }
    const blocks = rows(j.content.plans, (o): Block | null => (isNum(o.at) && num(1, 1440)(o.minutes) ? { id: id(o.id), at: o.at, minutes: o.minutes, ...(title(o.label) && { label: o.label.slice(0, 120) as string }), ...(validId(o.task) && { task: o.task }) } : null))
    if (blocks.length) { plans = blocks; has.push(count(blocks.length, 'planned focus block')); replaces.push('planned focus blocks') }
    const more = cleanThings(j.content.things, uid)
    lost += more.lost
    const lists = (Object.keys(more.things) as (keyof typeof CARRIED)[]).map((k) => [k, more.things[k]!.length] as const)
    if (lists.length) {
      things = more.things
      for (const [k, n] of lists) { has.push(count(n, CARRIED[k], MANY[k])); replaces.push(MANY[k] ?? `${CARRIED[k]}s`) }
    }
    const lived = cleanLife(j.content.life, uid)
    lost += lived.lost
    if (Object.keys(lived.life).length) {
      life = lived.life
      for (const h of lived.has) { has.push(count(h.n, h.one, h.many)); replaces.push(h.many ?? `${h.one}s`) }
    }
    lose(lost, 'task, note or other entry', 'tasks, notes or other entries')
  }
  /** The new id of what had an old one in the file. Two with the same old id cannot be told apart, so that leads nowhere. */
  const note = (m: Map<string, string | null>, old: unknown, id: string) => { if (typeof old === 'string' && old) m.set(old, m.has(old) ? null : id) }
  const now = (m: Map<string, string | null>, old: string) => (m.has(old) ? m.get(old) ?? uid() : old)
  const [ruleIds, linkIds] = [new Map<string, string | null>(), new Map<string, string | null>()]
  const rules = list(j.rules).slice(0, 200).flatMap((o): (Rule & { old: unknown })[] => {
    const r = cleanRule(o)
    if (!r) return []
    for (const e of r.then) {
      if (e.type === 'button') e.id = got?.buttons.get(e.id) ?? e.id
      if (e.type === 'notify' && e.button) e.button = got?.buttons.get(e.button) ?? e.button
    }
    return [{ ...r, id: uid(), old: o.id }]
  })
  lose(list(j.rules).length - rules.length, 'rule')
  // The same file twice, or a copy of what is here, adds nothing.
  const same = (r: Rule) => { const c = cleanRule(r) ?? r; return JSON.stringify([c.name, c.when, c.then]) }
  const had = new Map(useRules.getState().rules.map((r) => [same(r), r.id]))
  const news = rules.flatMap(({ old, ...r }): Rule[] => { const k = same(r); const is = had.get(k); note(ruleIds, old, is ?? r.id); if (!is) had.set(k, r.id); return is ? [] : [r] })
  if (rules.length && !news.length) has.push('rules you already have')
  if (news.length) has.push(`${count(news.length, 'rule')}, switched off`)
  const alike = (l: Pick<Link, 'source' | 'name' | 'set'>) => JSON.stringify([l.source, l.name ?? '', Object.entries(l.set).sort()])
  const linked = new Map(useLinks.getState().links.map((l) => [alike(l), l.id]))
  const links = list(j.links).slice(0, 60).flatMap((o) => { const [l] = cleanLinks([o], uid); if (l) note(linkIds, o.id, linked.get(alike(l)) ?? l.id); return l ?? [] })
  lose(list(j.links).length - links.length, 'connection')
  const more = links.filter((l) => !linked.has(alike(l)))
  if (links.length && !more.length) has.push('connections you already have')
  if (more.length) has.push(`${count(more.length, 'connection')}, switched off and without keys`)
  // Rules, connections and deck pages got ids of their own, so whatever points at one goes along.
  const names = new Map([...useRules.getState().rules, ...news].map((r) => [r.id, r.name || 'A rule']))
  const aim = (s: Step): Step => { if (s.type !== 'rule') return s; const rule = now(ruleIds, s.rule); return { ...s, rule, name: names.get(rule) } }
  const aimed = (a: Action): Action => ({ ...a, steps: a.steps.map(aim), ...(a.off && { off: a.off.map(aim) }), ...(a.shows?.of === 'rule' && { shows: { of: 'rule', id: now(ruleIds, a.shows.id) } }), ...(a.shows?.of === 'link' && { shows: { of: 'link', id: now(linkIds, a.shows.id) } }) })
  for (const b of Object.values(got?.deck.boards ?? {})) b.slots = b.slots.map((s) => (s.kind === 'action' ? { ...s, action: aimed(s.action) } : s))
  for (const w of [...(profiles ?? []).flatMap((p) => p.pages).flatMap((p) => p.items).flatMap((i) => i.widgets), ...Object.values(modes ?? {}).flat()] as WidgetRef[]) {
    const { page, from } = w.set ?? {}
    if ((w.type === 'deck' || w.type === '@keys') && typeof page === 'string' && got?.places.has(page)) w.set = { ...w.set, page: got.places.get(page)! }
    if (w.type !== 'ownboard' && typeof from === 'string' && linkIds.has(from)) w.set = { ...w.set, from: now(linkIds, from) }
  }
  if (!has.length) throw new Error('There is nothing in that file Pharos can use.')
  return { settings: patch as Partial<Settings>, themes, prices: [...prices.values()], layouts, copies, modes, deck: got?.deck ?? null, content, things, life, plans, rules: news, links: more, has, replaces, left }
}

// Only the lists in the file change. A live task or deadline takes its old place back from the log.
export async function commitImport(p: Plan, withBackup = true): Promise<void> {
  const content = p.content
  try {
    await importSaved((now) => ({
      ...patchSaved(now, useSettings, (s) => ({
        ...p.settings,
        // Speaking out loud, and with which voice, is settled on each device. Some voices send every word over the internet.
        ...(p.settings.voice && { voice: { ...p.settings.voice, kind: s.voice.kind, offered: s.voice.offered, on: s.voice.on && p.settings.voice.on && s.voice.uri === p.settings.voice.uri } }),
        ...(p.themes.length && { customThemes: [...s.customThemes.filter((x) => !p.themes.some((t) => t.id === x.id)), ...p.themes] }),
        ...(p.prices.length && { prices: [...s.prices.filter((x) => !p.prices.some((t) => priceKey(t) === priceKey(x))), ...p.prices] }),
      })),
      ...patchSaved(now, useLayout, p.layouts),
      ...patchSaved(now, useContents, p.modes && ((s) => ({ by: { ...s.by, ...p.modes } }))),
      ...patchSaved(now, useData, content && ((d) => {
        if (!content.tasks && !content.deadlines && !content.doneLog) return content
        return { ...content, doneLog: archived({ ...d, ...content }) }
      })),
      // Approvals go with the old buttons. Rules and connections from a file stay switched off.
      ...patchSaved(now, useDeck, p.deck && { pages: p.deck.pages, boards: p.deck.boards, trusted: {} }),
      ...patchSaved(now, useLinks, p.links.length ? (l) => ({ links: [...l.links, ...p.links] }) : null),
      // Pictures are not in a file, so the ones on the shelf stay.
      ...patchSaved(now, useThings, p.things || p.copies.length ? (t) => {
        const next = { ...p.things, ...(p.things?.clips && { clips: [...t.clips.filter((c) => c.kind === 'picture'), ...p.things.clips] }) }
        return { ...next, ...(p.copies.length > 0 && heldToo({ ...t, ...next }, p.copies)) }
      } : null),
      ...patchSaved(now, useLife, p.life),
      ...patchSaved(now, usePlans, p.plans && { plans: p.plans }),
      ...patchSaved(now, useRules, p.rules.length ? (r) => ({ rules: [...r.rules, ...p.rules] }) : null),
    }), withBackup)
    recordActivity('Pharos import', p.has.join(', ') || 'Completed')
  } catch (e) {
    recordActivity('Pharos import', 'Nothing changed')
    if (e instanceof BackupFailed) throw e
    throw new Error((e as DOMException | null)?.name === 'QuotaExceededError' ? 'There is not enough room here for that file. Nothing was changed.' : 'That could not be saved. Nothing was changed.')
  }
}

export const applyImport = async (j: unknown): Promise<Plan> => { const p = planImport(j); await commitImport(p); return p }

const listed = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`)

export async function importFile() {
  const [f] = await pickFile('.json,application/json')
  if (!f) return
  try {
    if (f.size > 20e6) throw new Error('That file is too big to be a Pharos export.')
    const plan = planImport(JSON.parse(await f.text()))
    const ok = await confirmBox({
      title: 'Bring in this copy?', yes: 'Bring it in', danger: plan.replaces.length > 0,
      body: `${f.name} has ${listed(plan.has)}.${plan.replaces.length ? ` It takes the place of your ${listed(plan.replaces)}. A backup of how it is now is made first.` : ''}${plan.deck ? ' Its buttons stay off until you have read what each one does.' : ''}`,
      code: plan.left.length ? `Not coming along, because they could not be used here:\n${plan.left.join('\n')}` : undefined,
    })
    if (!ok) return
    try { await keepFeedsRight(() => commitImport(plan)) } catch (e) {
      if (!(e instanceof BackupFailed)) throw e
      if (plan.replaces.length && !(await confirmBox({ title: 'Go on without a backup?', body: `No backup could be made here, so your ${listed(plan.replaces)} would be gone for good. Export a copy first if you want to keep those.`, yes: 'Bring it in anyway', danger: true }))) return
      await keepFeedsRight(() => commitImport(plan, false))
    }
    toast(`Brought in ${listed(plan.has)}.`, 'good')
    if (plan.deck && allActions(useDeck.getState()).some((a) => !isTrusted(a) && (caps.commands || !needsDesktop(a)))) ui({ sheet: 'review' })
  } catch (e) {
    toast(e instanceof SyntaxError ? 'That file could not be read.' : (e as Error).message, 'bad')
  }
}

export async function eraseAll() {
  await platform.erase()
  for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith(PREFIX)) s.removeItem(k)
  await dropMedia()
  // The backups go with it.
  await clearSaved()
  // Other windows and tabs still hold copies in memory. This tells them to start over too.
  say({ erased: true })
  location.reload()
}
