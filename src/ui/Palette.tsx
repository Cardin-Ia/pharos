import { AskModel } from '../ask-model/AskModel'
import { Command } from 'cmdk'
import { AlarmClock, Flag, ListChecks, PictureInPicture2, StickyNote, Timer } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { allActions, needsDesktop } from '../core/actions'
import { answerAgenda, answerDone, answerDue, answerFocus, answerStreak, answerWeather, isQuestion, maybes, parseAsk, type Ask, type Reply } from '../core/ask'
import { parseCapture, unclear } from '../core/capture'
import { parseOpen, search, snippet } from '../core/find'
import { copyText, reckon } from '../core/sums'
import { findTransforms } from '../core/transforms'
import { playNow } from '../crew/live'
import { useCrew } from '../crew/state'
import { runTransform, shotTask } from '../engine/clipboard'
import type { Mode } from '../core/types'
import { useFeed } from '../engine/feeds'
import { alsoDated, classEvents } from '../engine/everyday'
import { eventsElsewhere } from '../engine/links'
import { canHear, command } from '../engine/player'
import { runAction, setMode, toggleDnd } from '../engine/run'
import { caps, platform } from '../platform'
import { useData } from '../store/data'
import { backupNow } from '../store/backup'
import { askBuddy, hush, unhush } from '../store/buddy'
import { hushed } from '../buddies/habits'
import { useDeck } from '../store/deck'
import { PLACE_INFO } from '../modes/blocks'
import { MINI, popKind, popOut } from '../popout/pops'
import { PLACES } from '../store/contents'
import { activePage, activeProfile, useLayout } from '../store/layout'
import { notify, useNotifs } from '../store/notifs'
import { useSettings } from '../store/settings'
import { openSettings, toast, ui, useUi } from '../store/ui'
import { toCalendar } from './toCalendar'
import { THEMES } from '../theme/themes'
import { Icon } from './Icon'
import { DesktopBadge, Dialog } from './kit'
import { MODES } from './modes-list'
import { leadText, remindBefore } from './remind'
import { reveal } from './reveal'
import { datedLike, describe, saveCapture, when } from './save'
import { WIDGETS } from '../widgets'
import { SETTINGS_INDEX } from './settings-index'
import { STALE } from '../world/sky'

/** An answer in the command bar itself. Pressing Enter on it goes to the widget it came from. */
function Answer({ ask, go }: { ask: Ask; go: (fn: () => void) => () => void }) {
  const weather = ask.kind === 'weather'
  const feed = useFeed(weather ? 'weather' : 'calendar')
  const kept = useData()
  const { tasks, deadlines, focusLog } = kept
  const { place, celsius, clock24 } = useSettings()
  const now = Date.now()
  let r: Reply | null = null
  if (ask.kind === 'weather') {
    if (feed.data && now - feed.okAt <= STALE) r = answerWeather(ask, feed.data as Parameters<typeof answerWeather>[1], { place: place?.name ?? '', celsius, h24: clock24 })
    else if (!place) return <Command.Item value="answer place" onSelect={go(() => openSettings('general'))}><Icon name="cloud-sun" size={18} /><span className="answer"><b>Which town?</b><small>Pick your town in Settings and this answers right here.</small></span></Command.Item>
  } else {
    const mine = (feed.data as { events: Parameters<typeof answerAgenda>[1]['events'] } | null)?.events ?? null
    const others = eventsElsewhere(mine ?? [])
    const theirs = [...others, ...classEvents(now, [...(mine ?? []), ...others], 15)]
    const f = { tasks, deadlines: [...deadlines, ...alsoDated()], focusLog, h24: clock24, events: mine || theirs.length ? [...(mine ?? []), ...theirs].sort((a, b) => a.start - b.start) : null }
    r = ask.kind === 'due' ? answerDue(ask, f, now) : ask.kind === 'agenda' ? answerAgenda(ask, f, now, feed) : ask.kind === 'done' ? answerDone(ask, kept) : ask.kind === 'streak' ? answerStreak(kept, now) : answerFocus(ask, f)
  }
  const icon = { weather: 'cloud-sun', due: 'flag', agenda: 'calendar', focus: 'timer', done: 'list-checks', streak: 'flame' }[ask.kind]
  return (
    <Command.Item value="answer" onSelect={go(() => { if (r) reveal(r.widget) })}><Icon name={icon} size={18} />
      <span className="answer" aria-live="polite"><b>{r?.title ?? (feed.error || 'Looking')}</b>{r?.lines.map((l, i) => <small key={i}>{l}</small>)}</span></Command.Item>
  )
}

const GLYPH = { task: ListChecks, note: StickyNote, reminder: AlarmClock, deadline: Flag, timer: Timer, before: AlarmClock }

/** Everything on this device that has the words in it. Picking one goes to where it is. */
function Found({ q, go }: { q: string; go: (fn: () => void) => () => void }) {
  const { tasks, deadlines, notes, reminders } = useData()
  const signals = useNotifs((s) => s.list)
  if (q.trim().length < 2) return null
  const group = (name: string, icon: string, rows: { key: string; title: string; small?: string; run: () => void }[]) => rows.length > 0 && (
    <Command.Group heading={name}>{rows.map((r) => <Command.Item key={r.key} value={`found ${name} ${r.key}`} onSelect={go(r.run)}><Icon name={icon} size={16} /><span className="answer"><span>{r.title}</span>{r.small && <small>{r.small}</small>}</span></Command.Item>)}</Command.Group>
  )
  return (
    <>
      {group('Tasks', 'list-checks', search(q, tasks, (t) => t.title).map((t) => ({ key: t.id, title: t.title, small: t.done ? 'Done' : t.due ? `Due ${when(t.due, t.dueDay)}` : undefined, run: () => reveal('tasks') })))}
      {group('Deadlines', 'flag', search(q, deadlines, (d) => d.title).map((d) => ({ key: d.id, title: d.title, small: d.doneAt ? 'Handed in' : when(d.at), run: () => reveal('deadlines') })))}
      {group('Reminders', 'alarm-clock', search(q, reminders.filter((r) => !r.firedAt), (r) => r.title).map((r) => ({ key: r.id, title: r.title, small: when(r.at), run: () => openSettings('alerts') })))}
      {group('Notes', 'sticky-note', search(q, notes, (n) => n.text).map((n) => ({ key: n.id, title: snippet(n.text, q), run: () => reveal('notes') })))}
      {group('Signals', 'bell', search(q, signals, (n) => `${n.title} ${n.body ?? ''} ${n.source}`, 4).map((n) => ({ key: n.id, title: n.title, small: `${n.source}${n.dismissedAt ? ', in history' : ''}`, run: () => ui({ sheet: 'signals' }) })))}
      {group('Widgets', 'sparkles', search(q, Object.entries(WIDGETS), ([, w]) => `${w.name} ${w.about}`, 4).map(([k, w]) => ({ key: k, title: w.name, small: w.about, run: () => reveal(k) })))}
      {group('Settings', 'settings', search(q, SETTINGS_INDEX, (x) => `${x.name} ${x.also ?? ''}`, 4).map((x) => ({ key: x.name, title: x.name, run: x.sheet ? () => ui({ sheet: x.sheet! }) : () => openSettings(x.tab!) })))}
    </>
  )
}

export function Palette() {
  const open = useUi((s) => s.palette)
  const [q, setQ] = useState('')
  const deck = useDeck()
  const layout = useLayout()
  const custom = useSettings((s) => s.customThemes)
  const depth = useSettings((s) => s.depth)
  const miniOn = useSettings((s) => s.mini)
  const buddyOn = useSettings((s) => s.buddy.on), hushUntil = useSettings((s) => s.hushUntil)
  const crewOn = useCrew((s) => s.ways.on !== false && s.mates.length > 0)
  useEffect(() => { if (open) { setQ(''); setAt('') } }, [open])
  /** The full name of a command or a button is what it says, never something to write down. */
  const named = useMemo(() => /^\s*add (a |another )?widget\s*$/i.test(q) || allActions(deck).some((a) => a.label.toLowerCase() === q.trim().toLowerCase()), [q, deck])
  const asked = useMemo(() => parseAsk(q), [q])
  const sum = useMemo(() => (asked ? null : reckon(q)), [q, asked])
  const place = useMemo(() => (asked || named ? null : parseOpen(q)), [q, asked, named])
  const cap = useMemo(() => (asked || sum || named ? null : parseCapture(q)), [q, asked, sum, named])
  const huh = useMemo(() => (asked || named || cap || sum || place ? null : unclear(q)), [q, asked, named, cap, sum, place])
  const maybe = useMemo(() => (asked || named || cap || sum || place ? [] : maybes(q)), [q, asked, named, cap, sum, place])
  const [at, setAt] = useState('')
  /** True once the person moved the highlight themselves. Until then a guess is never the thing Enter would do. */
  const chose = useRef(false)
  /** A new name each time, or the list would not notice that its own pick was turned down. */
  const none = useRef(0)
  if (!open) return null
  const close = () => ui({ palette: false })
  const go = (fn: () => void) => () => { close(); fn() }
  const G = cap ? GLYPH[cap.kind] : null
  // What is on the deck's own pages comes before what is tucked away in its folders.
  const front = new Set(deck.pages.flatMap((id) => deck.boards[id]?.slots.map((s) => s.id) ?? []))
  const buttons = allActions(deck).sort((a, b) => +front.has(b.id) - +front.has(a.id))
  return (
    <Dialog open onClose={close} title="Commands" className="palette">
      <Command loop label="Commands" value={at} onValueChange={(v) => setAt(v.startsWith('maybe') && !chose.current ? `none ${++none.current}` : v)} onKeyDownCapture={(e) => { if (/^(Arrow|Home|End|Tab)/.test(e.key)) chose.current = true }} onPointerMoveCapture={() => { chose.current = true }} filter={(v, s) => { if (/^(answer|capture|sum|place|before)\b/.test(v)) return 2; if (v.startsWith('found ')) return 0.2; if (v.startsWith('maybe')) return 0.001; const a = v.toLowerCase(); const b = s.toLowerCase().trim(); return a.includes(b) ? 1 - a.indexOf(b) / 200 : b.split(/\s+/).every((w) => a.includes(w)) ? 0.4 : 0 }}>
        <Command.Input data-first value={q} onValueChange={(v) => { chose.current = false; setQ(v) }} placeholder='Ask, add or find: "what is due", "12% of 80", "remind me to stretch every 2 hours"' />
        {maybe.length > 0 && !huh && <AskModel q={q} close={close} />}
        <Command.List>
          <Command.Empty>{q ? 'Nothing matches. Try "task", "note", "remind me", "deadline" or "timer 10".' : ''}</Command.Empty>
          {/* The list moves loose rows below every group, so the direct answer has a group of its own, and it is the first. */}
          <Command.Group>
            {asked && <Answer ask={asked} go={go} />}
            {sum && <Command.Item value="sum" onSelect={go(() => { const all = copyText(q) ?? sum.text; void navigator.clipboard?.writeText(all).then(() => toast(`Copied ${all}`, 'good'), () => toast('This browser does not allow copying here.', 'bad')) })}><Icon name="calculator" size={18} /><span className="answer"><b>{sum.text}</b><small>{sum.about}. Press Enter to copy.</small></span></Command.Item>}
            {place && <Command.Item value="place" onSelect={go(() => platform.openUrl(place.url))}><Icon name="globe" size={18} /><span className="answer"><b>Open {place.name}</b><small>{place.url}</small></span></Command.Item>}
            {cap && cap.kind !== 'before' && G && <Command.Item value="capture" onSelect={go(() => saveCapture(cap))}><G size={16} />{describe(cap)}</Command.Item>}
            {huh && <Command.Item value="before unclear" disabled><AlarmClock size={16} />{huh.why}</Command.Item>}
          </Command.Group>
          {cap?.kind === 'before' && (() => {
            const all = datedLike(cap.words)
            if (!all.length) return <Command.Item value="before none" disabled><AlarmClock size={16} />{cap.words ? `Nothing with "${cap.words}" has a date ahead.` : 'Nothing with a date is ahead.'}</Command.Item>
            return <Command.Group heading={`Remind me ${leadText(cap.ms)}`}>{all.map((x) => <Command.Item key={x.id} value={`before ${x.id}`} onSelect={go(() => remindBefore(x, cap.ms))}><AlarmClock size={16} /><span className="answer"><span>{x.title}</span><small>Due {when(x.at)}</small></span></Command.Item>)}</Command.Group>
          })()}
          {huh && huh.offer.length > 0 && <Command.Group heading="Did you mean this? Nothing is set until you pick.">{huh.offer.map((o, i) => <Command.Item key={i} value={`maybe offer ${i}`} onSelect={go(() => saveCapture(o))}><AlarmClock size={16} />{describe(o)}</Command.Item>)}</Command.Group>}
          <Command.Group heading="Deck">{buttons.map((a) => {
            const off = needsDesktop(a) && !caps.commands
            return <Command.Item key={a.id} value={`${a.label} deck ${a.id}`} disabled={off} onSelect={go(() => void runAction(a.id, 'palette'))}><Icon name={a.icon} size={16} />{a.label}{off && <DesktopBadge />}</Command.Item>
          })}</Command.Group>
          <Command.Group heading="Go to">
            {layout.profiles.map((p) => <Command.Item key={p.id} value={`layout ${p.name}`} onSelect={go(() => layout.setProfile(p.id))}><Icon name={p.icon} size={16} />Layout: {p.name}</Command.Item>)}
            {activeProfile(layout).pages.map((p) => <Command.Item key={p.id} value={`page ${p.name}`} onSelect={go(() => layout.setPage(p.id))}><Icon name="app-window" size={16} />Page: {p.name}</Command.Item>)}
            {MODES.map((m) => <Command.Item key={m.id} value={`mode ${m.name}`} disabled={m.id === 'tray' && !caps.tray} onSelect={go(() => setMode(m.id as Mode))}><Icon name={m.icon} size={16} />{m.name}{m.id === 'tray' && !caps.tray && <DesktopBadge />}</Command.Item>)}
          </Command.Group>
          {(!q || /\b(pop|float|window|pin)/i.test(q)) && <Command.Group heading="Pop out">
            {activePage(layout).items.flatMap((i) => i.widgets).map((w) => WIDGETS[w.type] && <Command.Item key={w.id} value={`pop out: ${WIDGETS[w.type]!.name} float window ${w.id}`} onSelect={go(() => void popOut(`w:${w.id}`))}><PictureInPicture2 size={16} />Pop out: {typeof w.set?.title === 'string' && w.set.title.trim() ? w.set.title : WIDGETS[w.type]!.name}</Command.Item>)}
            {popKind() !== 'page' && <Command.Item value="pop out: mini player music float window" onSelect={go(() => void popOut(MINI))}><PictureInPicture2 size={16} />Pop out: mini player</Command.Item>}
            <Command.Item value="pop out: this page float window" onSelect={go(() => void popOut(`p:${activePage(layout).id}`))}><PictureInPicture2 size={16} />Pop out: this page</Command.Item>
            {PLACES.map((p) => <Command.Item key={p} value={`pop out: ${PLACE_INFO[p].name} float window`} onSelect={go(() => void popOut(`m:${p}`))}><PictureInPicture2 size={16} />Pop out: {PLACE_INFO[p].name}</Command.Item>)}
            {buddyOn && <Command.Item value="pop out: your buddy float window" onSelect={go(() => void popOut('buddy'))}><PictureInPicture2 size={16} />Pop out: your buddy</Command.Item>}
          </Command.Group>}
          {canHear() && <Command.Group heading="Music">
            {([['toggle', 'Play or pause', 'play'], ['next', 'Next song', 'skip-forward'], ['previous', 'Previous song', 'skip-back']] as const).map(([c, name, icon]) => <Command.Item key={c} value={`${name} music song pause`} onSelect={go(() => void command(c).then((why) => { if (why) toast(why, 'bad') }))}><Icon name={icon} size={16} />{name}</Command.Item>)}
          </Command.Group>}
          {/clip|case|json|line|trim|count|dedup|sort/i.test(q) && <Command.Group heading="Clipboard">{findTransforms(q).map((t) => <Command.Item key={t.id} value={`${t.name} ${t.also}`} onSelect={go(() => void runTransform(t.id))}><Icon name="clipboard" size={16} />{t.name}</Command.Item>)}</Command.Group>}
          <Command.Group heading="Do">
            <Command.Item value="your day today timeline agenda schedule plan tomorrow week" onSelect={go(() => ui({ sheet: 'today' }))}><Icon name="sunrise" size={16} />Your day</Command.Item>
            <Command.Item value="show the mini player hide put the mini player away music bar" onSelect={go(() => useSettings.setState((s) => ({ mini: !s.mini })))}><Icon name="music" size={16} />{miniOn ? 'Put the mini player away' : 'Show the mini player'}</Command.Item>
            <Command.Item value="what is in each mode island dock deck taskbar contents customize" onSelect={go(() => ui({ sheet: 'modes', settingsTab: 'island' }))}><Icon name="layout-grid" size={16} />What is in each mode</Command.Item>
            <Command.Item onSelect={go(() => ui({ sheet: 'signals' }))}><Icon name="bell" size={16} />Open signals</Command.Item>
            <Command.Item value="give me the briefing my day wrap-up buddy" onSelect={go(() => askBuddy('brief'))}><Icon name="book-open" size={16} />Give me the briefing</Command.Item>
            <Command.Item value="talk to me buddy" onSelect={go(() => askBuddy('talk'))}><Icon name="sparkles" size={16} />Talk to me</Command.Item>
            {buddyOn && (hushed({ hushUntil }, Date.now()) ? <Command.Item value="let the buddy talk again unhush" onSelect={go(unhush)}><Icon name="bell" size={16} />Let the buddy talk again</Command.Item> : <Command.Item value="hush the buddy for an hour quiet" onSelect={go(() => hush(60))}><Icon name="moon" size={16} />Hush the buddy for an hour</Command.Item>)}
            <Command.Item value="the harbor world town village ships lighthouse visit" onSelect={go(() => ui({ sheet: 'harbor' }))}><Icon name="ship" size={16} />Visit the harbor</Command.Item>
            {buddyOn && crewOn && <Command.Item value="everybody aboard crew buddies ask jobs drawer" onSelect={go(() => ui({ sheet: 'crew' }))}><Icon name="users" size={16} />Everybody aboard</Command.Item>}
            {buddyOn && crewOn && ([['dance', 'Crew: dance'], ['race', 'Crew: race'], ['party', 'Crew: throw a party'], ['nap', 'Crew: take a nap']] as const).map(([t, name]) => <Command.Item key={t} value={`${name} buddies crew play`} onSelect={go(() => playNow(t))}><Icon name="users" size={16} />{name}</Command.Item>)}
            {!!platform.local && <Command.Item value="picture of the screen to task screenshot" onSelect={go(() => void shotTask())}><Icon name="image" size={16} />Picture of the screen to a task</Command.Item>}
            <Command.Item onSelect={go(() => ui({ editing: true }))}><Icon name="layout-grid" size={16} />Edit this layout</Command.Item>
            <Command.Item onSelect={go(() => ui({ sheet: 'widgets', editing: true }))}><Icon name="sparkles" size={16} />Add a widget</Command.Item>
            <Command.Item onSelect={go(() => toggleDnd('toggle'))}><Icon name="bell-off" size={16} />Toggle do not disturb</Command.Item>
            <Command.Item value={depth === '2d' ? 'switch to 3d look' : 'switch to 2d look pixel sprites flat'} onSelect={go(() => useSettings.getState().set({ depth: depth === '2d' ? '3d' : '2d' }))}><Icon name="sparkles" size={16} />Switch to {depth === '2d' ? '3D' : '2D'}</Command.Item>
            <Command.Item value="statistics numbers review streak" onSelect={go(() => ui({ sheet: 'numbers' }))}><Icon name="chart-column" size={16} />Statistics and weekly review</Command.Item>
            <Command.Item value="activity history rules imports automations" onSelect={go(() => ui({ sheet: 'activity' }))}><Icon name="clock" size={16} />Activity history</Command.Item>
            <Command.Item value="all keys keyboard shortcuts hotkeys help" onSelect={go(() => ui({ sheet: 'shortcuts' }))}><Icon name="key" size={16} />All keys</Command.Item>
            <Command.Item value="share this theme code link qr" onSelect={go(() => ui({ sheet: 'share', settingsTab: 'theme', shared: '' }))}><Icon name="share-2" size={16} />Share this theme</Command.Item>
            <Command.Item value="share this layout code link qr" onSelect={go(() => ui({ sheet: 'share', settingsTab: 'layout', shared: '' }))}><Icon name="share-2" size={16} />Share this layout</Command.Item>
            <Command.Item value="use a code for a theme or layout paste shared" onSelect={go(() => ui({ sheet: 'share', settingsTab: 'code', shared: '' }))}><Icon name="share-2" size={16} />Use a code for a theme or layout</Command.Item>
            <Command.Item value="rules automation when then" onSelect={go(() => ui({ sheet: 'rules' }))}><Icon name="zap" size={16} />Rules</Command.Item>
            <Command.Item onSelect={go(() => ui({ sheet: 'tokens' }))}><Icon name="chart-column" size={16} />Token log and costs</Command.Item>
            <Command.Item value="make a calendar file export ics reminders deadlines" onSelect={go(() => void toCalendar())}><Icon name="calendar" size={16} />Make a file for my calendar</Command.Item>
            <Command.Item value="back up now backup" onSelect={go(() => void backupNow('hand').then((b) => toast(b ? 'Backup made. It is in Settings, Your data.' : 'Nothing has been saved yet.', 'good'), () => toast('There is no room for a backup here.', 'bad')))}><Icon name="archive" size={16} />Back up now</Command.Item>
            <Command.Item onSelect={go(() => testSignal())}><Icon name="send" size={16} />Send a test signal</Command.Item>
            <Command.Item onSelect={go(() => openSettings('general'))}><Icon name="settings" size={16} />Settings</Command.Item>
          </Command.Group>
          <Command.Group heading="Themes">{[...THEMES, ...custom].map((t) => <Command.Item key={t.id} value={`theme ${t.name}`} onSelect={go(() => useSettings.getState().set({ theme: t.id, background: null }))}><span className="theme-dot" style={{ background: `linear-gradient(135deg, ${t.colors.bg} 50%, ${t.colors.accent} 50%)` }} />{t.name}</Command.Item>)}</Command.Group>
          <Found q={q} go={go} />
          {maybe.length > 0 && <Command.Group heading={isQuestion(q) ? 'No local answer. Keep this question?' : 'Did you mean one of these? Nothing is saved until you pick.'}>{maybe.map((c) => { const M = GLYPH[c.kind]; return <Command.Item key={c.kind} value={`maybe ${c.kind}`} onSelect={go(() => { if (c.kind !== 'before') saveCapture(c) })}><M size={16} />{describe(c)}</Command.Item> })}</Command.Group>}
        </Command.List>
      </Command>
    </Dialog>
  )
}

export function testSignal(priority: 'low' | 'normal' | 'high' | 'urgent' = 'high') {
  const words = { low: 'A quiet one', normal: 'Test signal', high: 'Ship on the horizon', urgent: 'All hands on deck' }
  // Asked for just now, so it shows even while other things are held.
  notify({ title: words[priority], body: 'This is a test. Real signals look just like it.', source: 'Test', kind: priority === 'urgent' ? 'warning' : 'info', priority, own: true })
}
