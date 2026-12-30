import { remindRoutines } from './routines'
import { checkJobs } from '../crew/schedule'
import { cheer, toast } from '../store/ui'
import { bySource, repeatDue, heldBack, parseWebhook, quietNow, quietSummary } from '../core/notify'
import { playSound } from '../core/sound'
import { startCues } from '../sound/cues'
import { localDay } from '../core/tokens/collector'
import { indexPrices, mergePrices } from '../core/tokens/pricing'
import { budgetStart, budgetStep, filterBuckets, totals } from '../core/tokens/report'
import { keepClock, nextTime } from '../core/repeat'
import type { NewNotif, Notif, Reminder } from '../core/types'
import { cleanRoam } from '../core/roam'
import { caps, platform } from '../platform'
import { isDemo, PREFIX } from '../platform/storage'
import { dueWordsAt } from '../core/when'
import { keepBackups } from '../store/backup'
import { withCloud } from '../core/tokens/cloud'
import { useBulk, useData, type Timer, type DataState } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { onSaveFailed, transact } from '../store/persist'
import { useLive } from '../store/live'
import { fresh, land, notify, onArrival, useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { buddyHasMorning } from '../store/buddy'
// Answers a buddy that lives in a window of its own, also when no buddy was ever shown in this one.
import '../buddies/facts'
import { seedDemo } from './demo'
import { deliver, listed } from './deliver'
import { refresh } from './feeds'
import { alsoDated, alsoDue, alsoOn, checkEveryday, checkTimers, watchHere } from './everyday'
import { gather, loadAll, type Told } from './links'
import type { News } from '../connect/types'
import { watchSystem } from './keys'
import { servePhones } from './phones'
import { runAction } from './run'
import { checkRules, watchRules } from './rules'
import { allActions } from '../core/actions'

const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !settings().clock24 })


/** "is in 2 minutes", "is in 5 hours", "is tomorrow". Always the real time left. */
export function dueWords(at: number, now: number): string {
  const min = Math.round((at - now) / 60e3)
  if (min < -5) return `was due ${dueWordsAt(at, now, { h24: settings().clock24 })}`
  if (min < 1) return 'is due now'
  if (min < 90) return `is in ${min} minute${min === 1 ? '' : 's'}`
  const a = new Date(at)
  const t = new Date(now); t.setDate(t.getDate() + 1)
  const h = Math.round(min / 60)
  return h > 14 && a.toDateString() === t.toDateString() ? 'is tomorrow' : `is in ${h} hours`
}

/**
 * Timers and reminders are taken off and announced in one transaction, going by what is saved at that moment. A timer
 * that another window has just stopped or replaced is left alone.
 */
export async function checkTimer(now: number) {
  const over = (t: Timer | null) => (t?.endsAt && t.endsAt <= now ? { ...t, endsAt: t.endsAt } : null)
  if (!over(useData.getState().timer)) return
  const done = await transact([useData, useNotifs], (d, n) => {
    const t = over(d.timer)
    if (!t) return [[null, null], null]
    const minutes = Math.round(t.total / 60e3)
    const work = t.kind === 'work'
    const held = work ? n.list.filter((x) => x.held === 'focus' && x.focusId === t.id && !x.told && !x.read && !x.dismissedAt && !x.snoozedUntil) : []
    const summary = held.length ? ` Held during focus: ${bySource(held)}.` : ''
    const say: NewNotif = work
      ? { title: 'Focus block done', body: `${minutes} minutes${t.label ? ` on ${t.label}` : ''}. Stand up, look far away.${summary}`, source: 'Focus', kind: 'focus', priority: 'high', own: true }
      : { title: t.kind === 'break' ? 'Break is over' : (t.label ?? 'Timer finished'), body: t.kind === 'break' ? 'Ready when you are.' : undefined, source: 'Focus', kind: 'focus', priority: 'high', own: true }
    return [[{ timer: null, ...(work && { focusLog: [...d.focusLog, { at: t.endsAt, minutes, label: t.label }].slice(-10_000) }) }, land({ sent: n.sent, list: n.list.map((x) => held.includes(x) ? { ...x, told: true } : x) }, fresh(say, now), now)], t.kind]
  })
  if (done === 'work') cheer()
}

/** Later than this, a reminder came due while nothing was open to ring it. */
const MISSED = 5 * 60e3
const FEW = 2
/** When reminders were last looked at. What came due before that did not come due behind anybody's back. */
let lastLook = 0
/** Rings what is due and moves repeats on. After a long absence many can be due at once: those become one signal, with each of them on the list. */
export async function checkReminders(now: number) {
  const before = lastLook
  lastLook = now
  type Lists = Pick<DataState, 'reminders' | 'tasks' | 'deadlines'>
  const thing = (r: Reminder, d: Lists) => (r.before?.kind === 'task' ? d.tasks.find((t) => t.id === r.before!.id) : d.deadlines.find((x) => x.id === r.before?.id))
  /** Nothing to remind of while the thing itself is done. It may still be opened again, until its own time has passed. */
  const waits = (r: Reminder, d: Lists) => { const x = r.before && thing(r, d); return !!x && ('done' in x ? x.done && (x.due ?? 0) > now : !!x.doneAt && x.at > now) }
  const over = (r: Reminder, d: Lists) => { const x = r.before && thing(r, d); return !!r.before && (!x || ('done' in x ? x.done : !!x.doneAt)) }
  const isDue = (r: Reminder, d: Lists) => !r.firedAt && r.at <= now && !waits(r, d)
  const here = useData.getState()
  if (!here.reminders.some((r) => isDue(r, here))) return
  await transact([useData, useNotifs], (d, n) => {
    const of = (r: Reminder) => thing(r, d)
    const due = (r: Reminder) => isDue(r, d)
    const ring = d.reminders.filter((r) => due(r) && !over(r, d))
    const missed = ring.filter((r) => now - r.at > MISSED && r.at > before)
    const many = missed.length > FEW
    let next: Pick<typeof n, 'list' | 'sent'> = n
    for (const r of ring) {
      const x = r.before && of(r)
      const at = x && ('at' in x ? x.at : x.due)
      const late = missed.includes(r) ? `Was due ${dueWordsAt(r.at, now, { h24: settings().clock24 }).replace(/^today /, '')}, while Pharos was closed or asleep.` : undefined
      const say = fresh({ title: x ? `${x.title} ${dueWords(at!, now)}` : r.title, body: late, source: 'Reminders', reason: 'The reminder time you set arrived.', kind: 'info', priority: r.priority, own: true, about: r.before ? { kind: r.before.kind, id: r.before.id } : { kind: 'reminder', id: r.id }, ...(late && many && { held: 'away' as const }) }, now)
      next = land(next, say, now) ?? next
    }
    if (many) next = land(next, fresh({ title: `${missed.length} reminders came up while Pharos was closed or asleep`, body: listed(missed), source: 'Reminders', kind: 'info', priority: 'high', own: true }, now), now) ?? next
    // What rang long ago has served its purpose. A repeat goes to its next time ahead, however many were missed.
    const reminders = d.reminders.filter((r) => !r.firedAt || now - r.firedAt < 30 * 86400e3).map((r) => (!due(r) ? r : r.repeat ? { ...r, repeat: keepClock(r.repeat, r.at), at: nextTime(r.at, r.repeat, now) } : { ...r, firedAt: now }))
    return [[{ reminders: reminders.sort((a, b) => a.at - b.at) }, { list: next.list, sent: next.sent }], null]
  })
}

export function checkDue(now: number) {
  const d = useData.getState()
  const steps = [[86400e3, 'normal'], [3600e3, 'high'], [0, 'urgent']] as const
  /** The person asked for a reminder at this very moment, and that one rings. */
  const asked = (id: string, at: number) => d.reminders.some((r) => r.before?.id === id && r.at === at)
  const others = alsoDue()
  for (const x of [...d.deadlines, ...others]) {
    if ('doneAt' in x && x.doneAt) continue
    const other = 'from' in x ? x : null
    const left = x.at - now
    // Only the closest step fires, and nothing that ended long ago.
    const hit = [...steps].reverse().find(([ms]) => left <= ms)
    if (hit && left > -3600e3 && !asked(x.id, x.at - hit[0])) {
      notify({ title: `${x.title} ${dueWords(x.at, now)}`, body: `${other?.of ? `${other.of}. ` : ''}Due ${new Date(x.at).toLocaleDateString(undefined, { weekday: 'long' })} at ${clock(x.at)}${other && 'asOf' in other && other.asOf ? `. ${other.from} did not answer since ${clock(other.asOf)}, so this may have changed.` : ''}`, source: other?.from ?? 'Deadlines', kind: 'deadline', priority: hit[1], dedupeKey: `dl:${x.id}:${x.at}:${hit[0]}`, ...(other ? { url: other.url } : { about: { kind: 'deadline' as const, id: x.id } }) })
    }
  }
  for (const t of d.tasks) {
    if (!t.done && t.due && t.due <= now && now - t.due < 3600e3 && !asked(t.id, t.due)) notify({ title: t.title, body: t.dueDay ? 'This task is due today.' : 'This task is due.', source: 'Tasks', kind: 'info', priority: 'high', own: !t.dueDay, about: { kind: 'task', id: t.id }, dedupeKey: `task:${t.id}:${t.due}` })
  }
}

const allEvents = () => { const mine = useLive.getState().calendar.data?.events ?? []; return [...mine, ...alsoOn(mine)].sort((a, b) => a.start - b.start) }
function checkEvents(now: number) {
  const lead = settings().eventLead * 60e3
  for (const e of allEvents()) {
    if (e.allDay || e.start - lead > now || e.start < now - 60e3) continue
    const mins = Math.round((e.start - now) / 60e3)
    notify({ title: e.title, reason: `Calendar alert set for ${settings().eventLead} minutes before the event.`, body: [mins > 0 ? `Starts in ${mins} min` : 'Starting now', e.location].filter(Boolean).join(' · '), source: e.calendar && !useLive.getState().calendar.data?.events.includes(e) ? e.calendar : 'Calendar', kind: 'event', priority: 'high', url: /^https?:/.test(e.url ?? '') ? e.url : undefined, dedupeKey: `ev:${e.uid}` })
  }
}

export function budgetState() {
  const { budget, prices, codexFast } = settings()
  const buckets = withCloud(caps.logs || isDemo ? useLive.getState().tokens.data?.buckets : useBulk.getState().imported?.buckets, isDemo ? undefined : useBulk.getState().cloud)
  if (!buckets) return null
  const from = budgetStart(budget.period)
  const t = totals(filterBuckets(buckets, from), indexPrices(mergePrices(prices), codexFast))
  return { spent: t.cost, unpriced: t.unpricedTokens, from, step: budgetStep(t.cost, budget.amount) }
}

function checkBudget() {
  const b = settings().budget
  const s = b.on ? budgetState() : null
  if (!s?.step) return
  notify({
    title: s.step === 100 ? 'Token budget used up' : `${s.step}% of your token budget`,
    body: `$${s.spent.toFixed(2)} of $${b.amount} this ${b.period}, estimated API value.${s.unpriced ? ' Some models have no price, so the real figure is higher.' : ''}`, source: 'Tokens', kind: 'money',
    priority: s.step === 100 ? 'high' : 'normal', dedupeKey: `budget:${b.period}:${s.from}:${b.amount}:${s.step}`,
  })
}

export function briefText(now = new Date()): string {
  const d = useData.getState()
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  const ev = allEvents().filter((e) => e.start >= now.getTime() && e.start < end)
  const open = d.tasks.filter((t) => !t.done)
  const next = [...d.deadlines.filter((x) => !x.doneAt), ...alsoDated()].filter((x) => x.at > now.getTime()).sort((a, b) => a.at - b.at)[0]
  const parts: string[] = []
  if (ev.length) parts.push(`${ev.length} event${ev.length > 1 ? 's' : ''}, first at ${clock(ev[0]!.start)}`)
  if (open.length) parts.push(`${open.length} open task${open.length > 1 ? 's' : ''}`)
  if (next) parts.push(`${next.title} in ${Math.max(1, Math.ceil((next.at - now.getTime()) / 86400e3))} day${next.at - now.getTime() > 86400e3 ? 's' : ''}`)
  return parts.join(' · ')
}

function checkBrief(now: Date) {
  const s = settings()
  if (!s.brief || !s.welcomed || now.getHours() < 5 || quietNow(s, now) || buddyHasMorning(now.getTime())) return
  const body = briefText(now)
  if (body) notify({ title: 'First light', body, source: 'Pharos', kind: 'info', priority: 'low', dedupeKey: `brief:${localDay(now.getTime())}` })
}

/**
 * Once it is no longer quiet, one signal sums up what was held. It goes by what is on the list and not by the clock,
 * so it also comes when the app was closed at the moment the quiet ended.
 */
async function checkHeld(now: number) {
  if (quietNow(settings(), new Date(now)) || !heldBack(useNotifs.getState().list).length) return
  await transact([useNotifs], (n) => {
    const held = heldBack(n.list)
    const say = quietSummary(held.filter((x) => now - x.ts < 7 * 86400e3))
    const list = n.list.map((x) => (held.includes(x) ? { ...x, told: true } : x))
    return [[say ? land({ list, sent: n.sent }, fresh(say, now), now) : { list }], null]
  })
}

let told = 0
/** Says that something could not be saved, but not over and over. */
export function trouble(e: unknown) {
  const now = Date.now()
  if (now >= told && now - told < 30_000) return
  told = now
  toast((e as DOMException | null)?.name === 'QuotaExceededError' ? 'There is no room left to save. Remove an old import or a big note.' : 'Pharos cannot save here. What you change now is gone when you close it.', 'bad')
}

let last = 0
function tick() {
  const now = Date.now()
  if (now >= last && now - last < 900) return
  last = now
  remindRoutines(now)
  const s = settings()
  if (s.dnd && s.dndUntil && s.dndUntil <= now) useSettings.setState((x) => (x.dnd && x.dndUntil && x.dndUntil <= now ? { dnd: false, dndUntil: undefined } : {}))
  useNotifs.getState().wake(now)
  checkJobs(now)
  // One that could not be saved is still there at the next tick, and the person has been told.
  void checkTimer(now).catch(trouble)
  void checkReminders(now).catch(trouble)
  void checkTimers(now).catch(trouble)
  void checkHeld(now).catch(trouble)
  if (s.repeatUrgent) {
    const timer = useData.getState().timer
    const list = useNotifs.getState().list
    if (!list.some((n) => n.repeatedAt && now - n.repeatedAt < 60e3) && !(timer?.kind === 'work' && timer.endsAt) && !quietNow(s, new Date(now))) {
      const item = list.find((n) => repeatDue(n, now, s))
      if (item) {
        const repeats = (item.repeats ?? 0) + 1
        useNotifs.setState((state) => ({ list: state.list.map((n) => n.id === item.id ? { ...n, repeats, repeatedAt: now } : n) }))
        announce({ ...item, title: `Reminder ${repeats} of 3: ${item.title}` }, repeats / 3)
      }
    }
  }
  checkDue(now)
  checkEvents(now)
  checkEveryday(now)
  checkRules(now)
}

async function slow() {
  await Promise.all([refresh('calendar'), refresh('github'), refresh('mail'), refresh('tokens'), loadAll()])
  checkBrief(new Date())
  checkBudget()
  if (isDemo) return
  const live = useLive.getState()
  if (live.github.data) await deliver('github', live.github.data.notices, (n) => ({ title: n.title, body: `${n.repo} · ${n.reason}`, source: 'GitHub', kind: 'code', url: n.url, dedupeKey: `gh:${n.id}`, priority: /review|mention|assign/.test(n.reason) ? 'high' : 'normal' }),
    (more) => ({ title: `${more.length} more on GitHub`, body: listed(more), source: 'GitHub', kind: 'code', priority: 'normal', url: 'https://github.com/notifications' }))
  if (live.mail.data) await deliver('mail', live.mail.data.filter((x) => x.unread && !x.box).map((m) => ({ ...m, title: m.subject })), (m) => ({ title: m.subject, body: m.from, source: 'Inbox', kind: 'mail', priority: 'high', url: m.url, dedupeKey: `mail:${m.id}` }),
    (more) => ({ title: `${more.length} more messages`, body: listed(more), source: 'Inbox', kind: 'mail', priority: 'high', url: 'https://mail.google.com/' }))
  for (const { link, name, items } of gather('news') as Told<News>[]) {
    await deliver(`link:${link.id}`, items, (n) => ({ title: n.title, body: n.body, source: name, kind: n.kind ?? 'info', priority: n.priority ?? 'normal', url: n.url, ...(!n.of && { dedupeKey: `ln:${link.id}:${n.id}` }) }),
      (more) => ({ title: `${more.length} more from ${name}`, body: listed(more), source: name, kind: 'info', priority: 'normal' }))
  }
}

/** What a paired phone sees: labels and a little status. What a button does never leaves this computer. */
/** Runs in exactly one place: the main desktop window, or one browser tab. */
export function lead() {
  // Listen first, so an alert that is already due at the first tick is announced like any other.
  onArrival(announce)
  // The desktop side has to know which buttons there are before a rule for opening Pharos can press one.
  const approvals = () => platform.deck.sync(allActions(useDeck.getState()))
  approvals()
  useDeck.subscribe(approvals)
  watchRules()
  keepBackups()
  if (!caps.logs) void import('./logs').then((l) => l.followFolders())
  tick()
  void slow().catch(trouble)
  setInterval(tick, 1000)
  setInterval(() => void slow().catch(trouble), 60e3)
  platform.on('tick', () => { tick(); void slow().catch(trouble) })
  platform.on('incoming', (body) => { const n = parseWebhook(body); if (!('error' in n)) notify({ ...n, reason: 'An incoming webhook sent this.' }) })
  servePhones()
  watchSystem()
  // Ids that start with @ belong to the window itself, like opening the palette.
  platform.on('hotkey', ({ id, press }) => { if (!id.startsWith('@')) void runAction(id, 'hotkey', { press }) })
  const keys = () => {
    if (!caps.hotkeys) return
    const s = settings()
    void platform.hotkeys([{ id: '@palette', keys: s.paletteKey }, { id: '@show', keys: s.showKey }, { id: '@crew', keys: cleanRoam(s.roam).key }, { id: '@shot', keys: s.shotKey }, ...allActions(useDeck.getState()).filter((a) => a.hotkey && isTrusted(a)).map((a) => ({ id: a.id, keys: a.hotkey! }))])
      .then((bad) => { if (bad.length) toast(`Another app already uses ${bad.join(', ')}.`, 'bad') })
  }
  keys()
  const sign = () => JSON.stringify([settings().paletteKey, settings().showKey, settings().roam?.key, settings().shotKey, allActions(useDeck.getState()).filter((a) => a.hotkey).map((a) => [a.id, a.hotkey, isTrusted(a)])])
  let sig = sign()
  const again = () => { const next = sign(); if (next !== sig) { sig = next; keys() } }
  useDeck.subscribe(again)
  useSettings.subscribe(again)
}

function announce(n: Notif, volume = 1) {
  if (n.held) return
  const s = settings()
  const mine = Object.hasOwn(s.sources, n.source) ? s.sources[n.source]!.sound : undefined
  if (mine !== 'none' && ((s.sound.on && s.sounds.signals) || (n.own && s.ring))) playSound(mine ? mine : n.own && n.priority !== 'urgent' && n.kind !== 'focus' ? 'bell' : n.priority === 'urgent' ? 'alarm' : n.kind === 'focus' ? 'shore' : n.kind === 'success' ? 'hooray' : n.priority === 'low' ? 'drop' : 'lamp', s.sound.volume * volume)
  platform.notify({ title: n.title, body: n.body, silent: true })
}

let started = false
export function startEngine() {
  onSaveFailed(trouble)
  if (started || platform.role !== 'main') return
  started = true
  watchHere()
  startCues()
  if (isDemo) seedDemo()
  if (caps.desktop || !navigator.locks) lead()
  else void navigator.locks.request(`${PREFIX}engine`, () => { lead(); return new Promise(() => {}) })
}
