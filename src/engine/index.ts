import { cheer, toast } from '../store/ui'
import { inQuietHours } from '../core/notify'
import { playSound } from '../core/sound'
import { localDay } from '../core/tokens/collector'
import { indexPrices, mergePrices } from '../core/tokens/pricing'
import { budgetStep, filterBuckets, rangeStart, totals } from '../core/tokens/report'
import type { Notif } from '../core/types'
import { caps, platform } from '../platform'
import { isDemo, PREFIX } from '../platform/storage'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import { useLive } from '../store/live'
import { notify, onArrival, useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { refresh } from './feeds'
import { runAction } from './run'
import { allActions } from '../core/actions'

const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !settings().clock24 })

/** Remembers which items have been seen, so connecting an account does not set off a flood. */
function fresh<T extends { id: string }>(name: string, items: T[]): T[] {
  const key = `${PREFIX}seen:${name}`
  const raw = localStorage.getItem(key)
  const seen = new Set<string>(raw ? JSON.parse(raw) : [])
  const out = raw ? items.filter((i) => !seen.has(i.id)) : []
  localStorage.setItem(key, JSON.stringify([...items.map((i) => i.id), ...seen].slice(0, 400)))
  return out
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
  const steps = [[86400e3, 'is tomorrow', 'normal'], [3600e3, 'is in an hour', 'high'], [0, 'is due now', 'urgent']] as const
  for (const x of d.deadlines) {
    const left = x.at - now
    // Only the closest step fires, and nothing that ended long ago.
    const hit = [...steps].reverse().find(([ms]) => left <= ms)
    if (hit && left > -3600e3) {
      const words = hit[0] === 86400e3 ? (left > 20 * 3600e3 ? 'is tomorrow' : `is in ${Math.max(1, Math.round(left / 3600e3))} hours`) : hit[1]
      notify({ title: `${x.title} ${words}`, body: `Due ${new Date(x.at).toLocaleDateString(undefined, { weekday: 'long' })} at ${clock(x.at)}`, source: 'Deadlines', kind: 'deadline', priority: hit[2], dedupeKey: `dl:${x.id}:${x.at}:${hit[0]}` })
    }
  }
  for (const t of d.tasks) {
    if (!t.done && t.due && t.due <= now && now - t.due < 3600e3) notify({ title: t.title, body: 'This task is due.', source: 'Tasks', kind: 'info', priority: 'high', dedupeKey: `task:${t.id}:${t.due}` })
  }
}

function checkEvents(now: number) {
  const lead = settings().eventLead * 60e3
  for (const e of useLive.getState().calendar.data ?? []) {
    if (e.allDay || e.start - lead > now || e.start < now - 60e3) continue
    const mins = Math.round((e.start - now) / 60e3)
    notify({ title: e.title, body: [mins > 0 ? `Starts in ${mins} min` : 'Starting now', e.location].filter(Boolean).join(' · '), source: 'Calendar', kind: 'event', priority: 'high', url: /^https?:/.test(e.url ?? '') ? e.url : undefined, dedupeKey: `ev:${e.uid}` })
  }
}

export function budgetState() {
  const { budget, prices } = settings()
  const buckets = caps.logs || isDemo ? useLive.getState().tokens.data?.buckets : useData.getState().imported?.buckets
  if (!buckets) return null
  const from = rangeStart(budget.period)
  const t = totals(filterBuckets(buckets, from), indexPrices(mergePrices(prices)))
  return { spent: t.cost, from, step: budgetStep(t.cost, budget.amount) }
}

function checkBudget() {
  const b = settings().budget
  const s = b.on ? budgetState() : null
  if (!s?.step) return
  notify({
    title: s.step === 100 ? 'Token budget used up' : `${s.step}% of your token budget`,
    body: `$${s.spent.toFixed(2)} of $${b.amount} this ${b.period}, estimated API value`, source: 'Tokens', kind: 'money',
    priority: s.step === 100 ? 'high' : 'normal', dedupeKey: `budget:${b.period}:${s.from}:${b.amount}:${s.step}`,
  })
}

export function briefText(now = new Date()): string {
  const d = useData.getState()
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  const ev = (useLive.getState().calendar.data ?? []).filter((e) => e.start >= now.getTime() && e.start < end)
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
  if (live.github.data) for (const n of fresh('github', live.github.data.notices).slice(0, 5)) notify({ title: n.title, body: `${n.repo} · ${n.reason}`, source: 'GitHub', kind: 'code', url: n.url, dedupeKey: `gh:${n.id}`, priority: /review|mention|assign/.test(n.reason) ? 'high' : 'normal' })
  if (live.mail.data) for (const m of fresh('mail', live.mail.data.filter((x) => x.unread)).slice(0, 5)) notify({ title: m.subject, body: m.from, source: 'Inbox', kind: 'mail', priority: 'high', url: m.url, dedupeKey: `mail:${m.id}` })
}

/** Runs in exactly one place: the main desktop window, or one browser tab. */
function lead() {
  tick()
  void slow()
  setInterval(tick, 1000)
  setInterval(() => void slow(), 60e3)
  platform.on('tick', () => { tick(); void slow() })
  platform.on('incoming', (n) => void notify(n))
  platform.on('press', (id) => void runAction(id, 'phone'))
  platform.on('hotkey', (id) => void runAction(id, 'hotkey'))
  const keys = () => {
    if (!caps.hotkeys) return
    const s = settings()
    void platform.hotkeys([{ id: '@palette', keys: s.paletteKey }, { id: '@show', keys: s.showKey }, ...allActions(useDeck.getState()).filter((a) => a.hotkey).map((a) => ({ id: a.id, keys: a.hotkey! }))])
      .then((bad) => { if (bad.length) toast(`Another app already uses ${bad.join(', ')}.`, 'bad') })
  }
  keys()
  let sig = ''
  const again = () => {
    const next = JSON.stringify([settings().paletteKey, settings().showKey, allActions(useDeck.getState()).map((a) => [a.id, a.hotkey])])
    if (next !== sig) { sig = next; keys() }
  }
  sig = JSON.stringify([settings().paletteKey, settings().showKey, allActions(useDeck.getState()).map((a) => [a.id, a.hotkey])])
  useDeck.subscribe(again)
  useSettings.subscribe(again)
  onArrival(announce)
}

function announce(n: Notif) {
  if (n.held) return
  const s = settings()
  if (s.sound.on) playSound(n.priority === 'urgent' ? 'alarm' : n.kind === 'focus' ? 'bell' : n.kind === 'success' ? 'hooray' : n.priority === 'low' ? 'drop' : 'lamp', s.sound.volume)
  platform.notify({ title: n.title, body: n.body, silent: true })
}

let started = false
export function startEngine() {
  if (started || platform.role !== 'main') return
  started = true
  if (caps.desktop || !navigator.locks) lead()
  else void navigator.locks.request(`${PREFIX}engine`, () => { lead(); return new Promise(() => {}) })
}
