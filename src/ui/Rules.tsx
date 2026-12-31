import { canHear } from '../engine/player'
import { Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { allActions, findAction, needsDesktop } from '../core/actions'
import { BUDDIES } from '../buddies/list'
import { WIDGETS } from '../widgets'
import { validPanel } from '../core/workspaces'
import { forFrontApp, fromOutside, mayRun, thenText, whenText } from '../core/rules'
import type { Effect, Rule, Trigger } from '../core/types'
import { tryOut } from '../engine/rules'
import { caps } from '../platform'
import { useDeck } from '../store/deck'
import { useLayout, type Profile } from '../store/layout'
import { useSystem } from '../store/keys'
import { useNotifs } from '../store/notifs'
import { useRules } from '../store/rules'
import { useSettings } from '../store/settings'
import { toast, ui, useUi } from '../store/ui'
import { findTheme, THEMES } from '../theme/themes'
import { ago, Button, Dialog, Empty, IconButton, Switch, useNow } from './kit'
import { MODES } from './modes-list'

type Draft = Omit<Rule, 'id'> & { id?: string }
const WHEN: { type: Trigger['type']; name: string; make: () => Trigger }[] = [
  { type: 'time', name: 'It is a certain time', make: () => ({ type: 'time', at: 540, days: [1, 2, 3, 4, 5] }) },
  { type: 'deadline', name: 'Something is due soon', make: () => ({ type: 'deadline', hours: 3 }) },
  { type: 'signal', name: 'A signal arrives', make: () => ({ type: 'signal' }) },
  { type: 'song', name: 'The song changes', make: () => ({ type: 'song' }) },
  { type: 'focus', name: 'A focus block starts or ends', make: () => ({ type: 'focus', what: 'end' }) },
  { type: 'task', name: 'I finish a task', make: () => ({ type: 'task' }) },
  { type: 'app', name: 'An app opens or closes', make: () => ({ type: 'app', what: 'front', app: '' }) },
  { type: 'open', name: 'Pharos opens', make: () => ({ type: 'open' }) },
]
const THEN: { type: Effect['type']; name: string }[] = [
  { type: 'notify', name: 'Send me a signal' }, { type: 'say', name: 'Have the buddy say something' }, { type: 'profile', name: 'Switch layout' }, { type: 'theme', name: 'Change the look' },
  { type: 'buddy', name: 'Choose the main buddy' }, { type: 'widget', name: 'Pop out a widget' }, { type: 'hideCrew', name: 'Hide the crew while in front' },
  { type: 'mode', name: 'Switch mode' }, { type: 'dnd', name: 'Do not disturb' }, { type: 'button', name: 'Press one of my buttons' },
]
const frontApp = (t: Trigger) => t.type === 'app' && t.what === 'front'
const appWidgets = (profiles: Profile[]) => profiles.flatMap(profile => profile.pages.flatMap(page =>
  page.items.flatMap((item, i) => item.widgets.map((w, k) => ({
    id: `${w.id}@${page.id}`,
    label: `${profile.name} / ${page.name} / ${WIDGETS[w.type]?.name ?? w.type} (card ${i + 1}${item.widgets.length > 1 ? ', tab ' + (k + 1) : ''})`,
  }))))).filter(w => validPanel.test('w:' + w.id))

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** Rules to start from. Nothing here is on until it has been picked and saved. */
const useIdeas = (): Draft[] => {
  const profiles = useLayout((s) => s.profiles)
  const work = profiles.find((p) => /work/i.test(p.name)) ?? profiles[0]!
  return [
    ...(caps.system ? [{ name: 'Layout for an app', on: true, when: { type: 'app' as const, what: 'front' as const, app: '' }, then: [{ type: 'profile' as const, profile: work.id }] }] : []),
    { name: 'Work hours', on: true, when: { type: 'time', at: 540, days: [1, 2, 3, 4, 5] }, then: [{ type: 'profile', profile: work.id }] },
    { name: 'Three hours left', on: true, when: { type: 'deadline', hours: 3 }, then: [{ type: 'say', text: '{title} {left}. Shall we start?' }, { type: 'notify', title: '{title} {left}', priority: 'high' }] },
    { name: 'Build failed', on: true, when: { type: 'signal', words: 'failed' }, then: [{ type: 'notify', title: 'Look at this: {title}', priority: 'urgent' }] },
    { name: 'After focus', on: true, when: { type: 'focus', what: 'end' }, then: [{ type: 'say', text: 'Stand up, drink some water.' }] },
    { name: 'Evening look', on: true, when: { type: 'time', at: 19 * 60, days: [] }, then: [{ type: 'theme', theme: THEMES.find((t) => t.dark)!.id }] },
  ]
}

const Pickbox = ({ label, value, set, children }: { label: string; value: string; set: (v: string) => void; children: ReactNode }) => <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>{children}</select>

/** Apps show up in the list as they come to the front while this is open. */
function AppEdit({ t, set }: { t: Extract<Trigger, { type: 'app' }>; set: (t: Trigger) => void }) {
  const seen = useSystem((s) => s.apps)
  useEffect(() => { useSystem.setState({ choosing: true }); return () => useSystem.setState({ choosing: false }) }, [])
  return (
    <>
      <label className="rule-line">The app<input list="rule-apps" value={t.app} maxLength={80} placeholder="Like Code or Spotify" onChange={(e) => set({ ...t, app: e.target.value })} /></label>
      <datalist id="rule-apps">{seen.map((a) => <option key={a} value={a} />)}</datalist>
      <label className="rule-line">When it<Pickbox label="Comes to the front or closes" value={t.what} set={(v) => set({ ...t, what: v as 'front' | 'end' })}><option value="front">comes to the front</option><option value="end">is closed</option></Pickbox></label>
      <p className="fine">{caps.system ? 'Turn on Window info in Desktop settings. Switch to the app once and it shows up in the list. Pharos only looks at the name of the app in front, and forgets it again.' : 'This works in the desktop app for Windows and Mac.'}</p>
    </>
  )
}

function WhenEdit({ t, set }: { t: Trigger; set: (t: Trigger) => void }) {
  const list = useNotifs((s) => s.list)
  const sources = [...new Set(['Calendar', 'GitHub', 'Inbox', 'Webhook', 'Tokens', 'Tasks', 'Deadlines', ...list.map((n) => n.source)])].filter((s) => s !== 'Rules')
  const words = (v: { words?: string }, hint: string) => <label className="rule-line">{hint}<input value={v.words ?? ''} maxLength={80} placeholder="Any" onChange={(e) => set({ ...t, words: e.target.value || undefined } as Trigger)} /></label>
  switch (t.type) {
    case 'time': return (
      <><label className="rule-line">At<input type="time" value={clock(t.at)} onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); if (e.target.value) set({ ...t, at: h! * 60 + m! }) }} /></label>
        <div className="day-picks" role="group" aria-label="Days">{DAYS.map((d, i) => { const n = (i + 1) % 7; const on = !t.days.length || t.days.includes(n); return <button key={d} type="button" aria-pressed={on} onClick={() => { const now = t.days.length ? t.days : [0, 1, 2, 3, 4, 5, 6]; const next = on ? now.filter((x) => x !== n) : [...now, n]; if (next.length) set({ ...t, days: next.length === 7 ? [] : next }) }}>{d}</button> })}</div></>
    )
    case 'deadline': return <><label className="rule-line">Hours before<input type="number" min={0.25} max={720} step="any" value={t.hours} onChange={(e) => { const h = +e.target.value; if (h > 0 && h <= 720) set({ ...t, hours: h }) }} /></label>{words(t, 'Only when the title has')}</>
    case 'signal': return <><label className="rule-line">From<Pickbox label="From" value={t.source ?? ''} set={(v) => set({ ...t, source: v || undefined })}><option value="">Anywhere</option>{sources.map((s) => <option key={s}>{s}</option>)}</Pickbox></label>{words(t, 'Only when it says')}</>
    case 'song': return <>{words(t, 'Only when the title or artist has')}{!canHear() && <p className="fine">This needs a player Pharos can hear. In a browser that is Spotify, under Connections. The desktop app also follows the other players on your computer.</p>}</>
    case 'focus': return <label className="rule-line">When it<Pickbox label="Starts or ends" value={t.what} set={(v) => set({ ...t, what: v as 'start' | 'end' })}><option value="start">starts</option><option value="end">ends</option></Pickbox></label>
    case 'app': return <AppEdit t={t} set={set} />
    default: return null
  }
}

function ThenEdit({ e, when, set, drop }: { e: Effect; when: Trigger; set: (e: Effect) => void; drop?: () => void }) {
  const profiles = useLayout((s) => s.profiles)
  const custom = useSettings((s) => s.customThemes)
  const deck = useDeck()
  const widgets = frontApp(when) || e.type === 'widget' ? appWidgets(profiles) : []
  const buttons = allActions(deck).filter((a) => caps.commands || !needsDesktop(a))
  const make = (type: Effect['type']): Effect => ({
    buddy: { type: 'buddy', id: BUDDIES[0]!.id }, widget: { type: 'widget', id: widgets[0]?.id ?? '' }, hideCrew: { type: 'hideCrew' },
    notify: { type: 'notify', title: '', priority: 'normal' }, say: { type: 'say', text: '' }, profile: { type: 'profile', profile: profiles[0]!.id }, theme: { type: 'theme', theme: THEMES[0]!.id },
    mode: { type: 'mode', mode: 'minimal' }, dnd: { type: 'dnd', value: 'on' }, button: { type: 'button', id: buttons[0]?.id ?? '' },
  } as Record<Effect['type'], Effect>)[type]
  const picked = e.type === 'button' ? findAction(deck, e.id) : undefined
  return (
    <li className="rule-then">
      <div className="step-head"><Pickbox label="Do" value={e.type} set={(v) => set(make(v as Effect['type']))}>{THEN.filter(x => frontApp(when) || x.type === e.type || !['buddy', 'widget', 'hideCrew'].includes(x.type)).map((x) => <option key={x.type} value={x.type} disabled={(x.type === 'button' && !buttons.length) || (x.type === 'widget' && !widgets.length)}>{x.name}</option>)}</Pickbox><span className="grow" />{drop && <IconButton label="Take this away" onClick={drop}><X size={14} /></IconButton>}</div>
      {e.type === 'notify' && <><input aria-label="What it says" placeholder="What it says" maxLength={140} value={e.title} onChange={(x) => set({ ...e, title: x.target.value })} /><div className="btn-line"><Pickbox label="How important" value={e.priority} set={(v) => set({ ...e, priority: v as typeof e.priority })}><option value="low">Quiet</option><option value="normal">Normal</option><option value="high">Important</option><option value="urgent">Urgent</option></Pickbox>
        {buttons.length > 0 && <Pickbox label="Button on it" value={e.button ?? ''} set={(v) => set({ ...e, button: v || undefined })}><option value="">No button on it</option>{buttons.map((a) => <option key={a.id} value={a.id}>With "{a.label}"</option>)}</Pickbox>}</div></>}
      {e.type === 'say' && <input aria-label="What the buddy says" placeholder="What the buddy says" maxLength={200} value={e.text} onChange={(x) => set({ ...e, text: x.target.value })} />}
      {(e.type === 'say' || e.type === 'notify') && fromOutside(when) && <p className="fine">{'{title}'} becomes {when.type === 'song' ? 'the song, {artist} who it is by' : when.type === 'deadline' ? 'what is due, {left} how long is left' : when.type === 'signal' ? 'the title of the signal, {source} where it came from' : when.type === 'task' ? 'the name of the task' : when.type === 'app' ? 'the name of the app' : 'what the focus block was for'}.</p>}
      {forFrontApp(e) && !frontApp(when) && <p className="fine">Choose an app coming to the front or change this action.</p>}
      {e.type === 'buddy' && <><Pickbox label="Main buddy" value={e.id} set={id => set({ ...e, id: id as typeof e.id })}>{BUDDIES.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</Pickbox>
        <p className="fine">Turns this buddy on and keeps them as your main buddy. Hide all buddies still takes priority.</p></>}
      {e.type === 'widget' && <><Pickbox label="Widget to pop out" value={e.id} set={id => set({ ...e, id })}>
        {!widgets.some(w => w.id === e.id) && <option value={e.id}>(missing widget)</option>}
        {widgets.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}</Pickbox>
        <p className="fine">Opens a desktop window until you close it. Choose And also to add another widget or your Shortcuts deck.</p></>}
      {e.type === 'hideCrew' && <p className="fine">For a game in a window. Switch apps to bring the crew back. Full screen games already hide roaming buddies when Make way for full screen is on.</p>}
      {e.type === 'profile' && <Pickbox label="Layout" value={e.profile} set={(v) => set({ ...e, profile: v })}>{!profiles.some((p) => p.id === e.profile) && <option value={e.profile}>(gone)</option>}{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Pickbox>}
      {e.type === 'theme' && <Pickbox label="Look" value={e.theme} set={(v) => set({ ...e, theme: v })}>{![...THEMES, ...custom].some((t) => t.id === e.theme) && <option value={e.theme}>(gone)</option>}{[...THEMES, ...custom].map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Pickbox>}
      {e.type === 'mode' && <Pickbox label="Mode" value={e.mode} set={(v) => set({ ...e, mode: v as typeof e.mode })}>{MODES.filter((m) => m.id !== 'tray' || caps.tray).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Pickbox>}
      {e.type === 'dnd' && <Pickbox label="Do not disturb" value={e.value} set={(v) => set({ ...e, value: v as 'on' | 'off' })}><option value="on">Turn it on</option><option value="off">Turn it off</option></Pickbox>}
      {e.type === 'button' && <><Pickbox label="Button" value={e.id} set={(v) => set({ ...e, id: v })}>{!picked && <option value={e.id}>Pick a button</option>}{buttons.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</Pickbox>
        {picked && !mayRun(when, picked) && <p className="fine">What sets this rule off can come from outside Pharos, and this button opens or starts something. So it comes to you as a signal with the button on it, and runs when you press it.</p>}</>}
    </li>
  )
}

const ready = (d: Draft) => (d.when.type !== 'app' || !!d.when.app.trim()) && d.then.length > 0 && d.then.every(e => !forFrontApp(e) || frontApp(d.when)) && d.then.every((e) => (e.type === 'notify' ? e.title.trim() : e.type === 'say' ? e.text.trim() : e.type === 'button' ? e.id : true))

function Edit({ start, done }: { start: Draft; done: () => void }) {
  const [d, setD] = useState(start)
  const { put, remove } = useRules()
  const names = useNames()
  const save = () => {
    const id = put({ ...d, name: d.name.trim() || whenText(d.when) })
    // A time that has only just passed today counts from tomorrow.
    if (d.when.type === 'time') useRules.setState((s) => ({ ran: { ...s.ran, [`${id}:set`]: Date.now() } }))
    toast('Rule saved.', 'good'); done()
  }
  return (
    <form className="rule-edit" onSubmit={(e) => { e.preventDefault(); if (ready(d)) save() }}>
      <input aria-label="Name of the rule" placeholder="Name" maxLength={60} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
      <h3>When</h3>
      <Pickbox label="When" value={d.when.type} set={(v) => setD({ ...d, when: WHEN.find((x) => x.type === v)!.make() })}>{WHEN.map((x) => <option key={x.type} value={x.type}>{x.name}</option>)}</Pickbox>
      <WhenEdit t={d.when} set={(when) => setD({ ...d, when })} />
      <h3>Then</h3>
      <ol className="steps">{d.then.map((e, i) => <ThenEdit key={i} e={e} when={d.when} set={(x) => setD({ ...d, then: d.then.map((o, k) => (k === i ? x : o)) })} drop={d.then.length > 1 ? () => setD({ ...d, then: d.then.filter((_, k) => k !== i) }) : undefined} />)}</ol>
      {d.then.length < 6 && <Button small onClick={() => setD({ ...d, then: [...d.then, { type: 'say', text: '' }] })}><Plus size={14} /> And also</Button>}
      <p className="fine">{whenText(d.when)}, {d.then.map((e) => thenText(e, names)).join(', then ')}.</p>
      <div className="btn-line">
        <Button tone="main" type="submit" disabled={!ready(d)}>Save the rule</Button><Button onClick={done}>Cancel</Button>
        <span className="grow" />{d.id && <IconButton label="Delete this rule" onClick={() => { const was = useRules.getState().rules.find((r) => r.id === d.id); remove(d.id!); done(); toast(`"${was?.name ?? d.name}" is gone.`, 'info', was && { label: 'Undo', run: () => { put(was) } }) }}><Trash2 size={16} /></IconButton>}
      </div>
    </form>
  )
}

const useNames = () => {
  const profiles = useLayout((s) => s.profiles)
  const custom = useSettings((s) => s.customThemes)
  const deck = useDeck()
  const widgets = appWidgets(profiles)
  return { widget: (id: string) => widgets.find(w => w.id === id)?.label, profile: (id: string) => profiles.find((p) => p.id === id)?.name, theme: (id: string) => { const t = findTheme(id, custom); return t.id === id ? t.name : undefined }, button: (id: string) => { const a = findAction(deck, id); return a ? `"${a.label}"` : undefined } }
}

/** "When this happens, do that." All of it stays and runs on this device. */
export function RulesSheet() {
  const open = useUi((s) => s.sheet === 'rules')
  const { rules, ran, turn } = useRules()
  const { clock24 } = useSettings()
  const [edit, setEdit] = useState<Draft | null>(null)
  const names = useNames()
  const ideas = useIdeas()
  const now = useNow(30e3)
  if (!open) return null
  return (
    <Dialog open onClose={() => { setEdit(null); ui({ sheet: 'none' }) }} title={edit ? (edit.id ? 'Change a rule' : 'New rule') : 'Rules'} className="drawer">
      {edit ? <Edit start={edit} done={() => setEdit(null)} /> : (
        <>
          {rules.length ? <ul className="rules">{rules.map((r) => (
            <li key={r.id}>
              <button type="button" className="rule-words" onClick={() => setEdit(r)}><b>{r.name}</b><small>{whenText(r.when, clock24)}, {r.then.map((e) => thenText(e, names)).join(', then ')}.</small><small>{ran[r.id] && ran[r.id]! > 0 ? `Last ran ${ago(ran[r.id]!, now)}` : 'Has not run yet'}{r.on && r.away && '. Switched on from a paired device'}</small></button>
              <Button small onClick={() => void tryOut(r, { title: 'Example', source: 'Test', artist: 'Someone', left: 'is in 3 hours' })}>Try it</Button>
              <Switch label={`${r.name} on`} on={r.on} set={(on) => { turn(r.id, on) }} />
            </li>
          ))}</ul> : <Empty title="No rules yet">When something happens, have Pharos do something about it: switch the layout at nine, warn you when a build fails, let the buddy speak up.</Empty>}
          <Button tone="main" onClick={() => setEdit({ name: '', on: true, when: WHEN[0]!.make(), then: [{ type: 'notify', title: '', priority: 'normal' }] })}><Plus size={16} /> New rule</Button>
          <h3>Ideas to start from</h3>
          <ul className="picker ideas">{ideas.map((r) => <li key={r.name}><button type="button" onClick={() => setEdit(r)}><b>{r.name}</b><small>{whenText(r.when, clock24)}, {r.then.map((e) => thenText(e, names)).join(', then ')}.</small></button></li>)}</ul>
          <p className="fine">Rules run while Pharos is open. Only the clock and opening Pharos can start an app, a file, a website or a command by themselves. Anything else might come from outside, so then you get the button to press.</p>
        </>
      )}
    </Dialog>
  )
}
