import { copyTextToClipboard } from '../platform/copy'
import { AskModel } from '../ask-model/AskModel'
import { Command } from 'cmdk'
import { AlarmClock, Flag, ListChecks, PictureInPicture2, StickyNote, Timer } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { allActions, needsDesktop } from '../core/actions'
import { answerAgenda, answerDone, answerDue, answerFocus, answerStreak, answerWeather, isQuestion, maybes, parseAsk, type Ask, type Reply } from '../core/ask'
import { parseCapture, unclear } from '../core/capture'
import { parseOpen, search, snippet } from '../core/find'
import { copyText, reckon } from '../core/sums'
import { picked, pin, useCommands } from '../store/commands'
import { runRoutine, useRoutines } from '../engine/routines'
import { Star } from 'lucide-react'
import { extract } from '../core/extract'
import { TRANSFORMS } from '../core/transforms'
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
import { addPage, layoutItems, pageItems } from '../app/bar-items'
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
  const [selection] = useState(() => window.getSelection()?.toString().trim().slice(0, 50000) ?? '')
  const [q, setQ] = useState('')
  const { recent, pinned } = useCommands()
  const { routines } = useRoutines()
  const deck = useDeck()
  const layout = useLayout()
  const custom = useSettings((s) => s.customThemes)
  const depth = useSettings((s) => s.depth)
  const miniOn = useSettings((s) => s.mini)
  const buddyOn = useSettings((s) => s.buddy.on), hushUntil = useSettings((s) => s.hushUntil)
  const crewOn = useCrew((s) => s.ways.on !== false && s.mates.length > 0)
  useEffect(() => { if (open) { setQ(''); setAt('') } }, [open])
  /** The full name of a command or a button is what it says, never something to write down. */
  const named = useMemo(() => /^\s*add (a |another )?widget\s*$/i.test(q) || routines.some((r) => r.name.toLowerCase() === q.trim().toLowerCase()) || allActions(deck).some((a) => a.label.toLowerCase() === q.trim().toLowerCase()), [q, deck, routines])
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
  const item = (id: string, words: string, run: () => void, label: React.ReactNode, off = false) => ({ id, words, run, label, off })
  type Row = ReturnType<typeof item>
  const groups: [string, (Row | false)[]][] = [
    ['Deck', buttons.map((a) => item('deck/' + a.id, a.label + ' deck', () => void runAction(a.id, 'palette'), <><Icon name={a.icon} size={16} />{a.label}</>, needsDesktop(a) && !caps.commands))],
    ['Go to', [
      ...layout.profiles.map((p) => item('layout/' + p.id, 'layout ' + p.name, () => layout.setProfile(p.id), <><Icon name={p.icon} size={16} />Layout: {p.name}</>)),
      ...activeProfile(layout).pages.map((p) => item('page/' + p.id, 'page ' + p.name, () => layout.setPage(p.id), <><Icon name="app-window" size={16} />Page: {p.name}</>)),
      ...MODES.map((m) => item('mode/' + m.id, 'mode ' + m.name, () => setMode(m.id as Mode), <><Icon name={m.icon} size={16} />{m.name}</>, m.id === 'tray' && !caps.tray)),
    ]],
    ['Do', [
      item('tutorial', 'Buddy tutorial tour', () => ui({ sheet: 'none', tour: 1 }), <><Icon name="sparkles" size={16} />Buddy tutorial</>),
      item('day', "your day today timeline agenda schedule plan tomorrow week", () => ui({ sheet: 'today' }), <><Icon name="sunrise" size={16} />Your day</>),
      item('mini', "show the mini player hide put the mini player away music bar", () => useSettings.setState((s) => ({ mini: !s.mini })), <><Icon name="music" size={16} />{miniOn ? 'Put the mini player away' : 'Show the mini player'}</>),
      item('contents', "what is in each mode island dock deck taskbar contents customize", () => ui({ sheet: 'modes', settingsTab: 'island' }), <><Icon name="layout-grid" size={16} />What is in each mode</>),
      !!selection && item('extract', 'Summarize selected text selection', () => ui({ output: { title: 'Key sentences', text: extract(selection) } }), <><Icon name="book-open" size={16} />Summarize selected text</>),
      item('signals', 'Open signals', () => ui({ sheet: 'signals' }), <><Icon name="bell" size={16} />Open signals</>),
      item('briefing', "give me the briefing my day wrap-up buddy", () => askBuddy('brief'), <><Icon name="book-open" size={16} />Give me the briefing</>),
      item('talk', "talk to me buddy", () => askBuddy('talk'), <><Icon name="sparkles" size={16} />Talk to me</>),
      buddyOn && (hushed({ hushUntil }, Date.now()) ? item('unhush', "let the buddy talk again unhush", unhush, <><Icon name="bell" size={16} />Let the buddy talk again</>) : item('hush', "hush the buddy for an hour quiet", () => hush(60), <><Icon name="moon" size={16} />Hush the buddy for an hour</>)),
      item('harbor', "the harbor world town village ships lighthouse visit", () => ui({ sheet: 'harbor' }), <><Icon name="ship" size={16} />Visit the harbor</>),
      buddyOn && crewOn && item('crew', 'everybody aboard crew buddies ask jobs drawer', () => ui({ sheet: 'crew' }), <><Icon name="users" size={16} />Everybody aboard</>),
      ...buddyOn && crewOn ? ([['dance', 'Crew: dance'], ['race', 'Crew: race'], ['party', 'Crew: throw a party'], ['nap', 'Crew: take a nap']] as const).map(([t, name]) => item('crew/' + t, `${name} buddies crew play`, () => playNow(t), <><Icon name="users" size={16} />{name}</>)) : [],
      !!platform.local && item('screenshot', "picture of the screen to task screenshot", () => void shotTask(), <><Icon name="image" size={16} />Picture of the screen to a task</>),
      item('edit', 'Edit this layout', () => ui({ editing: true }), <><Icon name="layout-grid" size={16} />Edit this layout</>),
      item('looks', 'looks themes colors background buddy appearance', () => ui({ sheet: 'themes' }), <><Icon name="palette" size={16} />Looks</>),
      item('add', 'Add a widget', () => ui({ sheet: 'widgets', editing: true }), <><Icon name="sparkles" size={16} />Add a widget</>),
      item('dnd', 'Toggle do not disturb', () => toggleDnd('toggle'), <><Icon name="bell-off" size={16} />Toggle do not disturb</>),
      item('depth', depth === '2d' ? 'switch to 3d look' : 'switch to 2d look pixel sprites flat', () => useSettings.getState().set({ depth: depth === '2d' ? '3d' : '2d' }), <><Icon name="sparkles" size={16} />Switch to {depth === '2d' ? '3D' : '2D'}</>),
      item('numbers', "statistics numbers review streak", () => ui({ sheet: 'numbers' }), <><Icon name="chart-column" size={16} />Statistics and weekly review</>),
      item('activity', "activity history rules imports automations", () => ui({ sheet: 'activity' }), <><Icon name="clock" size={16} />Activity history</>),
      item('shortcuts', "all keys keyboard shortcuts hotkeys help", () => ui({ sheet: 'shortcuts' }), <><Icon name="key" size={16} />All keys</>),
      item('shareTheme', "share this theme code link qr", () => ui({ sheet: 'share', settingsTab: 'theme', shared: '' }), <><Icon name="share-2" size={16} />Share this theme</>),
      item('shareLayout', "share this layout code link qr", () => ui({ sheet: 'share', settingsTab: 'layout', shared: '' }), <><Icon name="share-2" size={16} />Share this layout</>),
      item('code', "use a code for a theme or layout paste shared", () => ui({ sheet: 'share', settingsTab: 'code', shared: '' }), <><Icon name="share-2" size={16} />Use a code for a theme or layout</>),
      item('rules', "rules automation when then", () => ui({ sheet: 'rules' }), <><Icon name="zap" size={16} />Rules</>),
      item('tokens', 'Token log and costs', () => ui({ sheet: 'tokens' }), <><Icon name="chart-column" size={16} />Token log and costs</>),
      item('calendar', "make a calendar file export ics reminders deadlines", () => void toCalendar(), <><Icon name="calendar" size={16} />Make a file for my calendar</>),
      item('backup', "back up now backup", () => void backupNow('hand').then((b) => toast(b ? 'Backup made. It is in Settings, Your data.' : 'Nothing has been saved yet.', 'good'), () => toast('There is no room for a backup here.', 'bad')), <><Icon name="archive" size={16} />Back up now</>),
      item('test', 'Send a test signal', () => testSignal(), <><Icon name="send" size={16} />Send a test signal</>),
      item('settings', 'Settings', () => openSettings('general'), <><Icon name="settings" size={16} />Settings</>),
    ]],
    ['This layout and page', [
      item('page/add', 'add a page new page', () => void addPage(), <><Icon name="sparkles" size={16} />Add a page</>),
      ...[...layoutItems(), ...pageItems(activePage(layout).id)].flatMap((x) => (x === 'line' || x.disabled ? [] : [item(`layout/do/${x.key}`, `${String(x.label)} layout page`, () => x.run?.(), <>{x.icon}{x.label}</>)])),
    ]],
    ['Pop out', [
      ...activePage(layout).items.flatMap((i) => i.widgets).flatMap((w) => {
        const def = WIDGETS[w.type]
        return def ? [pop(`w:${w.id}`, typeof w.set?.title === 'string' && w.set.title.trim() ? w.set.title : def.name)] : []
      }),
      popKind() !== 'page' && pop(MINI, 'mini player'),
      pop(`p:${activePage(layout).id}`, 'this page'),
      ...PLACES.map((p) => pop(`m:${p}`, PLACE_INFO[p].name)),
      buddyOn && pop('buddy', 'your buddy'),
    ]],
    ['Music', canHear() ? ([['toggle', 'Play or pause', 'play'], ['next', 'Next song', 'skip-forward'], ['previous', 'Previous song', 'skip-back']] as const).map(([c, name, icon]) => item('music/' + c, name + ' music song pause', () => void command(c).then((why) => { if (why) toast(why, 'bad') }), <><Icon name={icon} size={16} />{name}</>)) : []],
    ['Clipboard', TRANSFORMS.map((t) => item('clip/' + t.id, t.name + ' ' + t.also, () => void runTransform(t.id), <><Icon name="clipboard" size={16} />{t.name}</>))],
    ['Routines', [
      ...routines.map((r) => item('routine/' + r.id, r.name + ' routine', () => platform.role === 'main' ? void runRoutine(r.id) : ui({ sheet: 'routines' }), <><Icon name={r.icon} size={16} />{r.name}</>)),
      item('routines', 'Routines', () => ui({ sheet: 'routines' }), <><Icon name="list-checks" size={16} />Routines</>),
    ]],
    ['Themes', [...THEMES, ...custom].map((t) => item('theme/' + t.id, 'theme ' + t.name, () => useSettings.getState().set({ theme: t.id, background: null }), <><span className="theme-dot" style={{ background: `linear-gradient(135deg, ${t.colors.bg} 50%, ${t.colors.accent} 50%)` }} />{t.name}</>))],
  ]
  function pop(id: Parameters<typeof popOut>[0], name: string) {
    return item('pop/' + id, 'pop out: ' + name + ' float window', () => void popOut(id), <><PictureInPicture2 size={16} />Pop out: {name}</>)
  }
  const byId = new Map(groups.flatMap(([, rows]) => rows.flatMap((r) => r ? [[r.id, r] as const] : [])))
  const savedRows = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
  const group = (name: string, rows: (Row | false)[]) => rows.some(Boolean) && <Command.Group key={name} heading={name}>
    {rows.map((r) => r && <Command.Item key={r.id} aria-labelledby={`cmd-${name.replace(/ /g, '-')}-${encodeURIComponent(r.id)}`} value={name + '/' + r.id} keywords={[r.words]} disabled={r.off} onSelect={go(() => { picked(r.id); r.run() })}>
      <span className="what" id={`cmd-${name.replace(/ /g, '-')}-${encodeURIComponent(r.id)}`}>{r.label}{r.off && <DesktopBadge />}</span>
      <button type="button" className="pin" aria-label={pinned.includes(r.id) ? 'Unpin' : 'Pin'} aria-pressed={pinned.includes(r.id)} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); pin(r.id) }}><Star size={15} fill={pinned.includes(r.id) ? 'currentColor' : 'none'} /></button>
    </Command.Item>)}
  </Command.Group>
  return (
    <Dialog open onClose={close} title="Commands" className="palette">
      <Command loop label="Commands" value={at} onValueChange={(v) => setAt(v.startsWith('maybe') && !chose.current ? `none ${++none.current}` : v)} onKeyDownCapture={(e) => { if (/^(Arrow|Home|End|Tab)/.test(e.key)) chose.current = true }} onPointerMoveCapture={() => { chose.current = true }} filter={(v, s, keys) => { if (/^(answer|capture|sum|place|before)\b/.test(v)) return 2; if (v.startsWith('found ')) return 0.2; if (v.startsWith('maybe')) return 0.001; const a = (keys?.[0] ?? v).toLowerCase(); const b = s.toLowerCase().trim(); return a.includes(b) ? 1 - a.indexOf(b) / 200 : b.split(/\s+/).every((w) => a.includes(w)) ? 0.4 : 0 }}>
        <Command.Input data-first value={q} onValueChange={(v) => { chose.current = false; setQ(v) }} placeholder='Ask, add or find: "what is due", "12% of 80", "remind me to stretch every 2 hours"' />
        {maybe.length > 0 && !huh && <AskModel q={q} close={close} />}
        <Command.List>
          <Command.Empty>{q ? 'Nothing matches. Try "task", "note", "remind me", "deadline" or "timer 10".' : ''}</Command.Empty>
          {!q.trim() && group('Recent', savedRows(recent))}
          {!q.trim() && group('Pinned', savedRows(pinned))}
          {/* The list moves loose rows below every group, so the direct answer has a group of its own, and it is the first. */}
          <Command.Group>
            {asked && <Answer ask={asked} go={go} />}
            {sum && <Command.Item value="sum" onSelect={go(() => { const all = copyText(q) ?? sum.text; void copyTextToClipboard(all).then(() => toast(`Copied ${all}`, 'good'), () => toast('This browser does not allow copying here.', 'bad')) })}><Icon name="calculator" size={18} /><span className="answer"><b>{sum.text}</b><small>{sum.about}. Press Enter to copy.</small></span></Command.Item>}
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
          {groups.map(([name, rows]) => group(name, rows))}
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
