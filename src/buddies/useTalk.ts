import { useCallback, useEffect, useRef, useState } from 'react'
import { alone } from '../backgrounds/pace'
import { quietNow } from '../core/notify'
import type { Notif } from '../core/types'
import { clockText } from '../core/when'
import { platform } from '../platform'
import { hush, unhush, useAsked, useBuddy } from '../store/buddy'
import { useData } from '../store/data'
import { activeProfile, useLayout, type WidgetType } from '../store/layout'
import { transact } from '../store/persist'
import { useNotifs } from '../store/notifs'
import { settings, useSettings, type BuddyId } from '../store/settings'
import { dealsFor } from '../ui/deal'
import { reveal } from '../ui/reveal'
import { whileSeen } from './awake'
import { arriveHere, gather, lookAround, markSeen, remembered, touch } from './facts'
import { hushed } from './habits'
import { pick, type Situation, type Values } from './lines'
import { dayKey } from '../core/numbers'
import { anything, briefing, dayPart, PLAY, think, told, worthReading, wrapUp, type Facts, type Line, type Thought } from './mind'
import { taken, widgetInSight } from './page'
import { theSpeaker } from './speaker'
import { TOTAL } from './natural'
import { alertIn, carrierOf, wordsFor } from './who'

export interface Choice { id: string; label: string; run: () => void }
export interface Words { n: number; text: string; /** Only a hello. Anything else may take its place at once. */ light?: true; do: Choice[]; /** Which line of a briefing this is. */ step?: [now: number, of: number]; /** The person asked for these words, so they are not lost to a signal. */ keep?: true; /** Somebody else than usual says it. */ by?: BuddyId }
/** What the rest of the buddy does along with the words. */
export interface Body {
  /** Moves its mouth. */
  chat: (text: string) => void
  /** Goes to a widget, points at it and lights it up. False when that widget is not in sight. */
  show: (w: WidgetType) => boolean
  /** Ends that. */
  done: () => void
  play: (how: NonNullable<(typeof PLAY)[Situation]>) => void
  /** Called a few times a minute with what is going on, for everything it does without words. */
  live: (f: Facts, still: boolean) => void
  /** Somebody else takes its place while it speaks, and nobody does when this is null. */
  guest: (by: BuddyId | null) => void
}

const EVERY = 20_000
/** Things to be seen on a widget. Everything else is said without going anywhere. */
const POINTS = new Set<Situation>(['deadlineNear', 'overdue', 'eventSoon', 'reminderRang', 'buildFailed', 'newMail', 'streakAtRisk', 'breakOver', 'rainSoon', 'snowSoon', 'longFocus', 'nothingDue'])
const onLayout = (w: WidgetType) => activeProfile(useLayout.getState()).pages.some((p) => p.items.some((i) => i.widgets.some((x) => x.type === w)))
/** What rules want said and has not been yet. It outlives the buddy, which may be put away and come back in between. */
const later: string[] = []
let count = 0
let opened = 0

/** Decides when a buddy speaks and what it says. At most one thing at a time, and nothing at all when there is nothing to say. */
export function useTalk(id: BuddyId, card: React.RefObject<HTMLElement | null>, top: Notif | undefined, body: Body) {
  const [words, setWords] = useState<Words | null>(null)
  /** The words of this very moment. What was drawn last can be one step behind, and a line that a rule wants said got lost in that step. */
  const cur = useRef<Words | null>(null)
  const put = useCallback((w: Words | null) => { cur.current = w; setWords(w); now.current.body.guest(w?.by ?? null) }, [])
  const since = useRef(0)
  const now = useRef({ words, top, id, body })
  now.current = { words, top, id, body }
  /** What is still to come of a briefing. */
  const script = useRef<{ lines: Line[]; at: number } | null>(null)

  const aloud = useCallback((text: string, important = false, by = now.current.id) => { const s = settings(); if (s.voice.on && (!s.voice.importantOnly || important) && !hushed(s, Date.now()) && !quietNow(s, new Date())) void theSpeaker().speak(text, by, s.voice, () => now.current.body.chat(text)) }, [])
  const say = useCallback((text: string, o: { do?: Choice[]; step?: Words['step']; keep?: true; by?: BuddyId; light?: true } = {}) => {
    // Cut off before anybody could read it: it comes round again.
    if (cur.current?.keep && Date.now() - since.current < 1500) later.unshift(cur.current.text)
    // Not there to be read yet.
    since.current = Infinity
    now.current.body.chat(text)
    if (!o.light) aloud(text, false, o.by)
    put({ n: ++count, text, do: o.do ?? [], step: o.step, ...(o.keep && { keep: true as const }), ...(o.by && { by: o.by }), ...(o.light && { light: true as const }) })
  }, [aloud, put])
  /** For a rule the person made. */
  const relay = useCallback((text: string) => { if (now.current.top || cur.current?.keep || later.length) later.push(text); else say(text, { keep: true }) }, [say])
  /** The keyboard was on a button of the last line. It goes on to the next one, or back to the buddy. */
  const held = useRef(false)
  const onKeys = useCallback(() => !!card.current?.querySelector(':focus-visible'), [card])
  const close = useCallback(() => { if (onKeys()) card.current!.parentElement?.querySelector<HTMLElement>('.buddy-touch')?.focus(); script.current = null; put(null); now.current.body.done(); theSpeaker().stop() }, [card, onKeys, put])

  /** For a widget that is on another page or further down. It never scrolls there by itself. A buddy in a window of its own has no widgets around it. */
  const lead = useCallback((w?: WidgetType): Choice[] => (w && platform.role === 'main' && !widgetInSight(w) && onLayout(w) ? [{ id: 'show', label: 'Show me', run: () => { if (reveal(w)) setTimeout(() => now.current.body.show(w), 700) } }] : []), [])
  /** The next line of the briefing, or the end of it. */
  const next = useCallback(() => {
    const s = script.current
    const l = s?.lines[s.at]
    if (!s || !l) { close(); return }
    held.current = onKeys()
    // From one widget to the next it stays up where it is, and only points somewhere else.
    if (!l.widget || !widgetInSight(l.widget)) now.current.body.done()
    s.at++
    say(l.text, { step: [s.at, s.lines.length], do: s.at < s.lines.length ? [{ id: 'next', label: 'Next', run: () => next() }, ...lead(l.widget), { id: 'stop', label: 'Enough', run: close }] : [{ id: 'stop', label: 'Thanks', run: close }, ...lead(l.widget)] })
    if (l.widget) now.current.body.show(l.widget)
  }, [close, say, lead, onKeys])
  const read = useCallback((first: string, lines: Line[]) => { script.current = { lines, at: 0 }; say(first, { do: [{ id: 'next', label: 'Next', run: () => next() }, { id: 'stop', label: 'Enough', run: close }] }); now.current.body.play('read') }, [say, close, next])

  // A line stays long enough to be read, and for as long as somebody is on it with the mouse or the keyboard.
  useEffect(() => {
    if (!words) return
    let t: ReturnType<typeof setTimeout>
    const over = () => { if (card.current?.matches(':hover') || onKeys() || theSpeaker().busy()) { t = setTimeout(over, 900); return } if (script.current) next(); else close() }
    // While nobody can see it, it waits, and starts its time over when they are back.
    // The card before it has to leave first, which takes a slow machine seconds. Its time begins when it is there to be read.
    const until = Date.now() + 30_000
    const drawn = () => { const c = card.current; return !c || Date.now() > until || c.style.visibility !== 'hidden' && [...c.querySelectorAll('.says p')].some((x) => x.textContent === words.text) }
    let begun = false
    const start = () => { clearTimeout(t); if (document.hidden) return; if (!begun && !drawn()) { t = setTimeout(start, 60); return } if (!begun) { begun = true; since.current = Date.now() } t = setTimeout(over, Math.max(3600, 1800 + words.text.length * 60) + (words.do.length && !words.step ? 4000 : 0)) }
    start()
    document.addEventListener('visibilitychange', start)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', start) }
  }, [words, card, next, close, onKeys])
  /** The signal it holds, in its own words. */
  const [line, setLine] = useState<{ id: string; text: string } | null>(null)
  const own = (n: Notif) => { const s = settings(), w = s.talk.chat === 'quiet' || hushed(s, Date.now()) ? null : wordsFor(n, useData.getState().deadlines, Date.now(), s.clock24); return w && phrase(w.situation, w.values) }
  // A signal comes first. A briefing goes on after it.
  useEffect(() => {
    // The line it broke into is said again afterwards.
    if (top) { if (cur.current?.step && script.current) script.current.at--; if (cur.current?.keep) later.unshift(cur.current.text); put(null); now.current.body.done(); theSpeaker().stop(); const said = own(top); setLine(said ? { id: top.id, text: said } : null); aloud(!said ? top.title : said.includes(top.title) ? said : `${said} ${top.title}`, top.priority === 'high' || top.priority === 'urgent') } else if (later.length) say(later.shift()!, { keep: true }); else if (script.current) next()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top?.id])
  // One after the other, once nothing else is being said.
  useEffect(() => { if (!words && !cur.current && !now.current.top && !script.current && later.length) say(later.shift()!, { keep: true }) }, [words, say])
  useEffect(() => () => { if (cur.current?.keep && Date.now() - since.current < 1500) later.unshift(cur.current.text); cur.current = null }, [])

  /** A line for something that needs no remembering, apart from the words themselves. */
  const phrase = useCallback((s: Situation, v: Values = {}) => { const p = pick(now.current.id, s, v, useBuddy.getState().said); if (p) useBuddy.setState({ said: p.said }); return p?.text ?? null }, [])
  /** Keeps what is said and hands back the words, or null when another window was first or there is no way to put it. */
  const claim = useCallback((t: Pick<Thought, 'key' | 'situation' | 'values'>, again = false, by = now.current.id) => transact([useBuddy], (b) => {
    const at = Date.now()
    if (!again && Object.hasOwn(b.memory.at, t.key)) return [[null], null]
    const p = pick(by, t.situation, t.values, b.said)
    return [[{ memory: told(b.memory, t, at), ...(p && { said: p.said }) }], p?.text ?? null]
  }).catch(() => null), [])

  const tell = useCallback(async (t: Thought, asked = false) => {
    const { body, id } = now.current
    // An alert is for whoever was picked for it. With a signal up, the one that holds it is there already.
    const alert = asked || now.current.top ? null : alertIn(t.situation, t.about), who = alert ? carrierOf(settings(), alert) : id, by = who === id ? undefined : who
    const text = await claim(t, asked, by)
    if (!text) return
    // Something a rule or a person asked for may have begun while this was being saved. That is said to the end first.
    if (!asked) while (cur.current?.keep || later.length) await new Promise((r) => setTimeout(r, 300))
    const how = PLAY[t.situation]
    // The card already says it. The buddy only acts it out.
    if (now.current.top) { if (how && how !== 'point') body.play(how); if (t.widget && settings().talk.point && POINTS.has(t.situation)) body.show(t.widget); return }
    if (t.more) { read(text, asked ? t.more : t.more.filter((l) => !l.text.startsWith('Not connected'))); return }
    const about = t.situation === 'longFocus' || t.situation === 'breakOver' ? { source: 'Focus', kind: 'focus' as const, title: t.situation === 'breakOver' ? 'Break is over' : '' } : { source: '', kind: 'info' as const, title: '' }
    const done = (run: () => void) => () => { close(); run() }
    const can: Choice[] = dealsFor({ id: t.key, priority: t.urgency, ts: 0, read: true, about: t.about, ...about }).map((d) => ({ id: d.id, label: d.label, run: done(d.run) }))
    const w = t.widget
    const near = !!w && !!widgetInSight(w)
    if (POINTS.has(t.situation)) can.push(...lead(w))
    say(text, { do: can, by })
    const goes = near && settings().talk.point && POINTS.has(t.situation) && body.show(w!)
    if (how && !(goes && (how === 'point' || how === 'worry'))) body.play(how)
  }, [claim, read, say, close, lead])

  const busy = useRef(false)
  /** The calendar and the rest have answered, or have had their chance to. */
  const ready = useRef(false)
  const consider = useCallback(async () => {
    const s = settings()
    if (busy.current || document.hidden || !s.welcomed || !ready.current) return
    const f = gather()
    const { top, body } = now.current, words = cur.current
    const focusing = f.timer?.kind === 'work' && !!f.timer.endsAt
    const speaking = (!!words && !words.light) || !!script.current || taken()
    const { memory } = useBuddy.getState()
    const t = speaking ? null : think(f, remembered(memory, useNotifs.getState().sent, f.now), { ...s.talk, brief: s.talk.brief && worthReading(f), hushUntil: s.hushUntil })
    body.live(f, speaking || !!top || !!t)
    // Somebody who had the voice on before there were natural ones hears of them once. Nothing is fetched without a yes.
    if (!t && !speaking && !top && s.voice.on && !s.voice.kind && !s.voice.offered && !hushed(s, f.now) && !quietNow(s, new Date())) {
      const put = (p: Partial<typeof s.voice>) => useSettings.setState((x) => ({ voice: { ...x.voice, ...p } }))
      const natural = theSpeaker().natural
      await theSpeaker().look()
      put({ offered: true })
      if (natural.state.getState().has === 'away') say(`I can have a natural voice now. It is a download of about ${Math.round(TOTAL / 1e6)} MB.`, { keep: true, do: [{ id: 'voice', label: 'Get it', run: () => { put({ kind: 'natural' }); natural.get(); close() } }, { id: 'no', label: 'No thanks', run: close }] })
      return
    }
    if (!t) return
    // While a signal is up it only says what belongs to that one.
    if (top && t.signal !== top.id) return
    // Nobody is there to hear it. What cannot wait has a signal too.
    if (alone() > 180_000 && !(t.own && t.urgency === 'urgent') && !focusing) return
    busy.current = true
    try { await tell(t) } finally { busy.current = false }
  }, [tell, say, close])

  const talk = useSettings((s) => s.talk), hushUntil = useSettings((s) => s.hushUntil)
  useEffect(() => {
    let off = false
    let soon: ReturnType<typeof setTimeout> | null = null
    let first = true
    opened ||= performance.now()
    const look = () => {
      arriveHere()
      markSeenNowAndThen()
      // Talking about the day waits until the calendar and the rest have answered. Later on, what is there is new enough.
      const answers = lookAround()
      if (first) { first = false; void Promise.race([answers, new Promise((r) => setTimeout(r, 8000))]).then(() => setTimeout(() => { if (off) return; ready.current = true; void consider() }, Math.max(0, 2600 - (performance.now() - opened)))) } else void consider()
    }
    let marked = 0
    const markSeenNowAndThen = () => { if (Date.now() - marked > 300e3) { marked = Date.now(); markSeen() } }
    const stop = whileSeen(EVERY, look)
    const hide = () => { if (document.hidden) markSeen() }
    document.addEventListener('visibilitychange', hide)
    // Ticking something off or a new signal is answered at once and not at the next look.
    const change = () => { if (document.hidden) return; if (soon) clearTimeout(soon); soon = setTimeout(() => void consider(), 350) }
    const offs = [useData.subscribe((a, b) => { if (a.tasks !== b.tasks || a.deadlines !== b.deadlines || a.timer !== b.timer || a.focusLog !== b.focusLog) change() }), useNotifs.subscribe((a, b) => { if (a.list !== b.list) change() })]
    return () => { off = true; stop(); document.removeEventListener('visibilitychange', hide); if (soon) clearTimeout(soon); for (const f of offs) f() }
  }, [consider])
  // Once hushed it stops in the middle of a word.
  useEffect(() => { if (hushed({ hushUntil }, Date.now())) { later.length = 0; close() } }, [hushUntil, close])
  useEffect(() => { void consider() }, [talk, consider])

  const brief = useCallback(async () => {
    await Promise.race([lookAround(), new Promise((r) => setTimeout(r, 4000))])
    const f = gather()
    const late = new Date(f.now).getHours() >= 18
    const s: Situation = late ? 'wrapUp' : 'briefing'
    const text = await claim({ situation: s, values: { name: f.name?.trim() || undefined }, key: `${late ? 'wrap' : 'briefing'}:${dayKey(f.now)}` }, true)
    read(text ?? (late ? 'This was your day.' : 'This is your day.'), late ? wrapUp(f) : briefing(f))
  }, [claim, read])
  const chat = useCallback(async () => {
    await Promise.race([lookAround(), new Promise((r) => setTimeout(r, 2500))])
    const f = gather()
    const t = anything(f, useBuddy.getState().memory)
    if (t) { await tell(t, true); return }
    const text = phrase('poked')
    if (text) say(text)
  }, [phrase, say, tell])
  const asked = useAsked()
  const answered = useRef(asked.n)
  useEffect(() => { if (asked.n === answered.current || !asked.want) return; answered.current = asked.n; if (asked.want === 'brief') void brief(); else void chat() }, [asked, brief, chat])

  /** An answer to being poked, dragged or dropped. Those come from the person, so a hush does not count for them. */
  const react = useCallback((s: 'poked' | 'pokedLots' | 'dragged' | 'dropped', unread?: Choice) => {
    touch()
    const { hushUntil, clock24 } = settings()
    if (now.current.top) return
    script.current = null
    if (hushed({ hushUntil }, Date.now())) { if (s === 'poked') say(`Quiet until ${clockText(hushUntil!, clock24)}.`, { do: [{ id: 'talk', label: 'You can talk again', run: () => { unhush(); close() } }] }); return }
    const text = phrase(s)
    if (!text) return
    say(text, s === 'poked' ? { do: [...(unread ? [unread] : []), { id: 'brief', label: dayPart(Date.now()) === 'evening' ? 'How was my day?' : 'My day', run: () => void brief() }, { id: 'hush', label: 'Hush for an hour', run: () => { close(); hush() } }] } : {})
  }, [phrase, say, close, brief])

  /** For the first button of a line. */
  const first = useCallback((el: HTMLButtonElement | null) => { if (el && held.current) { held.current = false; el.focus({ preventScroll: true }) } }, [])

  return { words, say, relay, close, react, first, line }
}
