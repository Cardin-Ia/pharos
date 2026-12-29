import { cheer, toast } from '../store/ui'
import { inQuietHours, parseWebhook } from '../core/notify'
import { playSound } from '../core/sound'
import { localDay } from '../core/tokens/collector'
import { indexPrices, mergePrices } from '../core/tokens/pricing'
import { budgetStart, budgetStep, filterBuckets, totals } from '../core/tokens/report'
import type { Notif } from '../core/types'
import { caps, platform } from '../platform'
import { isDemo, PREFIX } from '../platform/storage'
import { useBulk, useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { onSaveFailed } from '../store/persist'
import { useLive } from '../store/live'
import { notify, onArrival, useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { refresh } from './feeds'
import { runAction } from './run'
import { allActions } from '../core/actions'

const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !settings().clock24 })

const BURST = 4
/**
 * Sends a signal for each item that was not there last time. The first look after connecting an account only
 * takes stock, so it does not set off a flood. A burst becomes a few signals and one that sums up the rest.
 * Items count as seen only once they have been handed over.
 */
export function deliver<T extends { id: string; title: string; url: string }>(name: string, items: T[], send: (x: T) => void, rest: (more: T[]) => void) {
  const key = `${PREFIX}seen:${name}`
  const raw = localStorage.getItem(key)
  const seen = new Set<string>(raw ? JSON.parse(raw) : [])
  const news = raw ? items.filter((i) => !seen.has(i.id)) : []
  const one = news.length > BURST + 1 ? news.slice(0, BURST) : news
  one.forEach(send)
  if (one.length < news.length) rest(news.slice(one.length))
  localStorage.setItem(key, JSON.stringify([...items.map((i) => i.id), ...seen].slice(0, 1000)))
}
const listed = (x: { title: string }[]) => x.slice(0, 4).map((i) => i.title).join(', ') + (x.length > 4 ? ` and ${x.length - 4} more` : '')

/** "is in 2 minutes", "is in 5 hours", "is tomorrow". Always the real time left. */
export function dueWords(at: number, now: number): string {
  const min = Math.round((at - now) / 60e3)
  if (min < 1) return 'is due now'
  if (min < 90) return `is in ${min} minute${min === 1 ? '' : 's'}`
  const a = new Date(at)
  const t = new Date(now); t.setDate(t.getDate() + 1)
  const h = Math.round(min / 60)
  return h > 14 && a.toDateString() === t.toDateString() ? 'is tomorrow' : `is in ${h} hours`
}

function checkTimer(now: number) {
  const d = useData.getState()
  const t = d.timer
  if (!t?.endsAt || t.endsAt > now) return
  d.stopTimer()
  if (t.kind === 'work') {
    d.logFocus({ at: now, minutes: Math.round(t.total / 60e3), label: t.label })
    notify({ title: 'Focus block done', body: `${Math.round(t.total / 60e3)} minutes${t.label ? ` on ${t.label}` : ''}. Stand up, look far away.`, source: 'Focus', kind: 'focus', priority: 'high' })
    cheer()
  } else notify({ title: t.kind === 'break' ? 'Break is over' : (t.label ?? 'Timer finished'), body: t.kind === 'break' ? 'Ready when you are.' : undefined, source: 'Focus', kind: 'focus', priority: 'high' })
}

function checkReminders(now: number) {
  const d = useData.getState()
  for (const r of d.reminders) {
    if (r.firedAt || r.at > now) continue
    d.fired(r.id)
    notify({ title: r.title, body: now - r.at > 5 * 60e3 ? `Was due at ${clock(r.at)}` : undefined, source: 'Reminders', kind: 'info', priority: r.priority })
  }
  const steps = [[86400e3, 'normal'], [3600e3, 'high'], [0, 'urgent']] as const
  for (const x of d.deadlines) {
    const left = x.at - now
    // Only the closest step fires, and nothing that ended long ago.
    const hit = [...steps].reverse().find(([ms]) => left <= ms)
    if (hit && left > -3600e3) {
      notify({ title: `${x.title} ${dueWords(x.at, now)}`, body: `Due ${new Date(x.at).toLocaleDateString(undefined, { weekday: 'long' })} at ${clock(x.at)}`, source: 'Deadlines', kind: 'deadline', priority: hit[1], dedupeKey: `dl:${x.id}:${x.at}:${hit[0]}` })
    }
  }
  for (const t of d.tasks) {
    if (!t.done && t.due && t.due <= now && now - t.due < 3600e3) notify({ title: t.title, body: 'This task is due.', source: 'Tasks', kind: 'info', priority: 'high', dedupeKey: `task:${t.id}:${t.due}` })
  }
}

function checkEvents(now: number) {
  const lead = settings().eventLead * 60e3
  for (const e of useLive.getState().calendar.data?.events ?? []) {
    if (e.allDay || e.start - lead > now || e.start < now - 60e3) continue
    const mins = Math.round((e.start - now) / 60e3)
    notify({ title: e.title, body: [mins > 0 ? `Starts in ${mins} min` : 'Starting now', e.location].filter(Boolean).join(' · '), source: 'Calendar', kind: 'event', priority: 'high', url: /^https?:/.test(e.url ?? '') ? e.url : undefined, dedupeKey: `ev:${e.uid}` })
  }
}

export function budgetState() {
  const { budget, prices, codexFast } = settings()
  const buckets = caps.logs || isDemo ? useLive.getState().tokens.data?.buckets : useBulk.getState().imported?.buckets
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
  const ev = (useLive.getState().calendar.data?.events ?? []).filter((e) => e.start >= now.getTime() && e.start < end)
  const open = d.tasks.filter((t) => !t.done)
  const next = d.deadlines.find((x) => x.at > now.getTime())
  const parts: string[] = []
  if (ev.length) parts.push(`${ev.length} event${ev.length > 1 ? 's' : ''}, first at ${clock(ev[0]!.start)}`)
  if (open.length) parts.push(`${open.length} open task${open.length > 1 ? 's' : ''}`)
  if (next) parts.push(`${next.title} in ${Math.max(1, Math.ceil((next.at - now.getTime()) / 86400e3))} day${next.at - now.getTime() > 86400e3 ? 's' : ''}`)
  return parts.join(' · ')
}

function checkBrief(now: Date) {
  const s = settings()
  if (!s.brief || !s.welcomed || now.getHours() < 5 || inQuietHours(s.quiet, now)) return
  const body = briefText(now)
  if (body) notify({ title: 'First light', body, source: 'Pharos', kind: 'info', priority: 'low', dedupeKey: `brief:${localDay(now.getTime())}` })
}

let last = 0
function tick() {
  const now = Date.now()
  if (now - last < 900) return
  last = now
  const s = settings()
  if (s.dnd && s.dndUntil && s.dndUntil <= now) s.set({ dnd: false, dndUntil: undefined })
  useNotifs.getState().wake(now)
  checkTimer(now)
  checkReminders(now)
  checkEvents(now)
}

async function slow() {
  await Promise.all([refresh('calendar'), refresh('github'), refresh('mail'), refresh('tokens')])
  checkBrief(new Date())
  checkBudget()
  if (isDemo) return
  const live = useLive.getState()
  if (live.github.data) deliver('github', live.github.data.notices, (n) => notify({ title: n.title, body: `${n.repo} · ${n.reason}`, source: 'GitHub', kind: 'code', url: n.url, dedupeKey: `gh:${n.id}`, priority: /review|mention|assign/.test(n.reason) ? 'high' : 'normal' }),
    (more) => notify({ title: `${more.length} more on GitHub`, body: listed(more), source: 'GitHub', kind: 'code', url: 'https://github.com/notifications' }))
  if (live.mail.data) deliver('mail', live.mail.data.filter((x) => x.unread).map((m) => ({ ...m, title: m.subject })), (m) => notify({ title: m.subject, body: m.from, source: 'Inbox', kind: 'mail', priority: 'high', url: m.url, dedupeKey: `mail:${m.id}` }),
    (more) => notify({ title: `${more.length} more replies`, body: listed(more), source: 'Inbox', kind: 'mail', priority: 'high', url: 'https://mail.google.com/' }))
}

/** Runs in exactly one place: the main desktop window, or one browser tab. */
export function lead() {
  // Listen first, so an alert that is already due at the first tick is announced like any other.
  onArrival(announce)
  tick()
  void slow()
  setInterval(tick, 1000)
  setInterval(() => void slow(), 60e3)
  platform.on('tick', () => { tick(); void slow() })
  platform.on('incoming', (body) => { const n = parseWebhook(body); if (!('error' in n)) notify(n) })
  platform.on('press', (id) => void runAction(id, 'phone'))
  platform.on('hotkey', (id) => void runAction(id, 'hotkey'))
  const keys = () => {
    if (!caps.hotkeys) return
    const s = settings()
    void platform.hotkeys([{ id: '@palette', keys: s.paletteKey }, { id: '@show', keys: s.showKey }, ...allActions(useDeck.getState()).filter((a) => a.hotkey && isTrusted(a)).map((a) => ({ id: a.id, keys: a.hotkey! }))])
      .then((bad) => { if (bad.length) toast(`Another app already uses ${bad.join(', ')}.`, 'bad') })
  }
  keys()
  const sign = () => JSON.stringify([settings().paletteKey, settings().showKey, allActions(useDeck.getState()).filter((a) => a.hotkey).map((a) => [a.id, a.hotkey, isTrusted(a)])])
  let sig = sign()
  const again = () => { const next = sign(); if (next !== sig) { sig = next; keys() } }
  useDeck.subscribe(again)
  useSettings.subscribe(again)
}

function announce(n: Notif) {
  if (n.held) return
  const s = settings()
  if (s.sound.on) playSound(n.priority === 'urgent' ? 'alarm' : n.kind === 'focus' ? 'bell' : n.kind === 'success' ? 'hooray' : n.priority === 'low' ? 'drop' : 'lamp', s.sound.volume)
  platform.notify({ title: n.title, body: n.body, silent: true })
}

let started = false
export function startEngine() {
  let told = 0
  onSaveFailed(() => { if (Date.now() - told > 30_000) { told = Date.now(); toast('There is no room left to save. Remove an old import or a big note.', 'bad') } })
  if (started || platform.role !== 'main') return
  started = true
  if (caps.desktop || !navigator.locks) lead()
  else void navigator.locks.request(`${PREFIX}engine`, () => { lead(); return new Promise(() => {}) })
}
