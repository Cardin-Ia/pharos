import { copyTextToClipboard } from '../platform/copy'
import { ModelSettings } from '../ask-model/ModelSettings'
import { GITHUB } from '../connect/clients'
import { Copy, ExternalLink, MapPin, RefreshCw, Search } from 'lucide-react'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import qr from 'qrcode'
import { SOUNDS, playSound } from '../core/sound'
import { SoundRows } from '../sound/SoundRows'
import { pageLink } from '../core/callink'
import { quietNow } from '../core/notify'
import { findPlaces, type PlaceHit } from '../core/weather'
import { dueText } from '../core/when'
import { refresh, reload } from '../engine/feeds'
import { MAY } from '../link/words'
import { caps, platform } from '../platform'
import { isDemo, setDemo } from '../platform/storage'
import type { Account, DesktopSettings, PhoneInfo } from '../platform/types'
import { useData } from '../store/data'
import type { FeedName } from '../store/live'
import { settled } from '../store/persist'
import { useNotifs } from '../store/notifs'
import { useSettings } from '../store/settings'
import { confirmBox, toast, ui, useUi } from '../store/ui'
import { KEYS, keyFor, keyFrom, keyText, pressed, taken, type KeyId } from '../core/keys'
import { repeatAt } from '../core/repeat'
import { leadText } from './remind'
import { HotkeyInput } from './DeckEditor'
import { eraseAll, exportFile, importFile } from './io'
import { install, useInstall } from '../platform/install'
import { Links } from './Connect'
import { LIMITS } from '../popout/Offer'
import { popKind } from '../popout/pops'
import { Backups } from './Backups'
import { IcsFile } from './IcsFile'
import { BUDDIES } from '../buddies/list'
import { BuddySettings } from './BuddySettings'
import { Button, DesktopBadge, Dialog, IconButton, Row, Segmented, Slider, Switch } from './kit'
import { SystemAlerts } from './SystemAlerts'
import { toCalendar } from './toCalendar'
import { testSignal } from './Palette'
import { WhoBrings } from './WhoBrings'
import { PhoneRows } from '../phone/PhoneRows'
import { setSource } from './Signals'
import { DepthRow } from './Depth'
import { ClockPeek, DeckPeek, DetailPeek, FreePeek, VisitsPeek, KeeperPeek, MiniPeek, MovePeek, OverviewPeek, SpacePeek, TextPeek, TiltPeek, WarmPeek } from './Peek'

const CrewSettings = lazy(() => Promise.all([import('../crew/CrewSettings'), import('../crew/crew.css')]).then(([m]) => ({ default: m.CrewSettings })))
const RoamSettings = lazy(() => import('./RoamSettings').then((m) => ({ default: m.RoamSettings })))
const SyncSettings = lazy(() => import('../sync/SyncSettings').then((m) => ({ default: m.SyncSettings })))
const LinkSettings = lazy(() => import('../phone/Linked').then((m) => ({ default: m.LinkSettings })))
const TABS = [['general', 'General'], ['alerts', 'Alerts'], ['buddy', 'Buddy'], ['crew', 'Crew'], ['keys', 'Keys'], ['connections', 'Connections'], ['desktop', 'Desktop'], ['phone', 'Phone'], ['data', 'Your data'], ['about', 'About']] as const

export function SettingsSheet() {
  const open = useUi((s) => s.sheet === 'settings')
  const tab = useUi((s) => s.settingsTab)
  if (!open) return null
  const V = VIEWS[tab] ?? General
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title="Settings" className="wide settings">
      <nav className="tabs" aria-label="Settings sections">{TABS.map(([id, name]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => ui({ settingsTab: id })}>{name}</button>)}</nav>
      <div className="tab-body"><V /></div>
    </Dialog>
  )
}

const mins = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const fromTime = (s: string) => { const [h, m] = s.split(':').map(Number); return h! * 60 + m! }

/** Finds a town by name, or uses where this device is. */
export function PlacePicker() {
  const s = useSettings()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<PlaceHit[] | null>(null)
  const search = async () => { if (isDemo) { toast('Demo mode does not search for places.'); return } try { setHits(await findPlaces(q)) } catch (e) { toast((e as Error).message, 'bad') } }
  return (
    <>
        <form className="btn-line" onSubmit={(e) => { e.preventDefault(); void search() }}><input placeholder="Town or city" aria-label="Town or city" data-first={s.place ? undefined : true} value={q} onChange={(e) => setQ(e.target.value)} /><IconButton label="Search" type="submit" disabled={q.trim().length < 2}><Search size={15} /></IconButton>
          <IconButton label="Use where I am" disabled={s.allow?.location === false} onClick={() => (isDemo ? toast('Demo mode does not ask where you are.') : navigator.geolocation.getCurrentPosition((p) => { s.set({ place: { name: 'Here', lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) } }); void reload('weather') }, () => toast('Location is not available.', 'bad')))}><MapPin size={15} /></IconButton></form>
        {hits && <ul className="hits">{hits.map((h) => <li key={`${h.lat}${h.lon}`}><button type="button" onClick={() => { s.set({ place: { name: h.name, lat: h.lat, lon: h.lon } }); setHits(null); setQ(''); void reload('weather') }}><b>{h.name}</b> <small>{h.detail}</small></button></li>)}{!hits.length && <li className="quiet">No place by that name.</li>}</ul>}
    </>
  )
}

/** Only there when this browser can do it and has not done it yet. */
function InstallRow() {
  const { canInstall, installed, how } = useInstall()
  if (installed || (!canInstall && !how)) return null
  return <Row title="Install Pharos" hint={canInstall ? 'It gets its own window and icon, and works without a connection.' : `It gets its own icon and works without a connection. ${how}`}>{canInstall && <Button small tone="main" onClick={() => void install()}>Install</Button>}</Row>
}

function General() {
  const s = useSettings()
  return (
    <>
      <Row title="Your name" hint="Only used to say hello."><input value={s.name} aria-label="Your name" maxLength={30} onChange={(e) => s.set({ name: e.target.value })} /></Row>
      <Row title="Buddy visits" peek={<VisitsPeek />} hint="Let your main buddy visit the bedroom, reef and other scenes. The lighthouse has its own keeper switch."><Switch label="Buddy visits" on={!!s.sceneBuddy} set={(sceneBuddy) => s.set({ sceneBuddy })} /></Row>
      <Row title="Lighthouse keeper" peek={<KeeperPeek />} hint="Let your main buddy patrol the lighthouse balcony in this background."><Switch label="Lighthouse keeper" on={!!s.lighthouseKeeper} set={(lighthouseKeeper) => s.set({ lighthouseKeeper })} /></Row>
      <Row title="Day overview" peek={<OverviewPeek />} hint="Show a greeting, due items and shortcuts above your dashboard."><Switch label="Day overview" on={!!s.overview} set={(overview) => s.set({ overview })} /></Row>
      <Row title="Free placement" peek={<FreePeek />} hint="Move and resize widgets between grid lines on wider screens. Turn this off to return to your grid. Phones always use the grid."><Switch label="Free placement" on={!!s.freePlacement} set={(freePlacement) => s.set({ freePlacement })} /></Row>
      <Row title="Leave space between widgets" peek={<SpacePeek />} hint="Keep empty rows when moving widgets on the grid on wider screens."><Switch label="Leave space between widgets" on={!!s.looseGrid} set={(looseGrid) => s.set({ looseGrid })} /></Row>
      <Row title="Place for weather" hint={s.place ? s.place.name : 'Not set'} wide>
        <PlacePicker />
      </Row>
      <Row title="Text size" peek={<TextPeek />}><select aria-label="Text size" value={s.textSize} onChange={(e) => s.set({ textSize: e.target.value as typeof s.textSize })}><option value="normal">Normal</option><option value="large">Large</option><option value="larger">Larger</option></select></Row>
      <Row title="Setup"  hint="Town, GitHub, calendar, buddy, look and layout, one after the other. It changes nothing until you do."><Button small disabled={isDemo} onClick={() => { ui({ sheet: 'none', again: true }); s.set({ welcomed: false }) }}>Go through it again</Button></Row>
      <Row title="24 hour time"><ClockPeek /><Switch label="24 hour time" on={s.clock24} set={(clock24) => s.set({ clock24 })} /></Row>
      <Row title="Celsius"><WarmPeek /><Switch label="Celsius" on={s.celsius} set={(celsius) => s.set({ celsius })} /></Row>
      <details className="widget-presets"><summary>Permissions</summary>
        {platform.local && <Row title="Jobs from paired phones" hint="Let paired phones request a review of tasks, deadlines or signals. Review suggestions on this computer."><Switch label="Jobs from paired phones" on={!!s.phoneJobs} set={(phoneJobs) => s.set({ phoneJobs })} /></Row>}
        <p className="fine">Choose which tools you can use in Pharos. This does not change system permissions or erase saved data.</p>
        {([['speech', 'Voice questions'], ['location', 'Find my location'], ['clipboardTools', 'Clipboard text tools'], ['taskPictures', 'Screenshots for tasks']] as const).map(([key, label]) =>
          <Row key={key} title={label}><Switch label={label} on={s.allow?.[key] !== false} set={(on) => s.set({ allow: { ...s.allow, [key]: on } })} /></Row>)}
      </details>
      <Row title="Battery saver" peek={<MovePeek of="saver" />} hint="Pauses moving backgrounds, uses pixel buddies that move less, and draws less often. Turn it off to get your choices back."><Switch label="Battery saver" on={!!s.batterySaver} set={(batterySaver) => s.set({ batterySaver })} /></Row>
      {(['sceneDetail', 'buddyDetail'] as const).map((key) => {
        const label = key === 'sceneDetail' ? 'Background detail' : 'Buddy detail'
        return <Row key={key} title={label} peek={<DetailPeek of={key} />} hint="Low power can still turn down 3D."><select aria-label={label} value={s[key] ?? 'default'} onChange={(e) => s.set({ [key]: e.target.value })}><option value="default">Match look</option><option value="2d">2D</option><option value="3d">3D</option></select></Row>
      })}
      <Row title="Performance" peek={<MovePeek of="performance" />} hint="Auto turns effects down when frames drop. Low keeps things still and light."><Segmented label="Performance" value={s.performance} set={(performance) => s.set({ performance })} options={[{ id: 'auto', name: 'Auto' }, { id: 'high', name: 'High' }, { id: 'low', name: 'Low' }]} /></Row>
      <Row title="Movement" peek={<MovePeek of="motion" />} hint="System follows your computer's reduced motion setting."><Segmented label="Movement" value={s.motion} set={(motion) => s.set({ motion })} options={[{ id: 'system', name: 'System' }, { id: 'full', name: 'Full' }, { id: 'reduced', name: 'Reduced' }]} /></Row>
      <DepthRow />
      {s.depth === '3d' && <Row title="Tilting cards" peek={<TiltPeek />}><Switch label="Tilting cards" on={s.tilt} set={(tilt) => s.set({ tilt })} /></Row>}
      <Row title="Mini player" peek={<MiniPeek />} hint={`A small bar with what is playing, its buttons and its place in the song. ${popKind() === 'page' ? 'On a phone it stays on the page, because a phone browser cannot float things over other apps.' : `It can pop out. ${LIMITS[popKind()]}`}`}><Switch label="Mini player" on={s.mini} set={(mini) => s.set({ mini })} /></Row>
      <InstallRow />
      <Row title="Focus lengths" hint="Work and break, in minutes."><span className="btn-line"><input type="number" min={1} max={240} aria-label="Work minutes" value={s.focus.work} onChange={(e) => s.set({ focus: { ...s.focus, work: Math.max(1, +e.target.value) } })} /><input type="number" min={1} max={120} aria-label="Break minutes" value={s.focus.short} onChange={(e) => s.set({ focus: { ...s.focus, short: Math.max(1, +e.target.value) } })} /></span></Row>
      <Row title="Deck buttons across" peek={<DeckPeek />}><Slider label="Deck buttons across" min={2} max={8} step={1} value={s.deckColumns} set={(deckColumns) => s.set({ deckColumns })} /></Row>
    </>
  )
}

/** The keys inside Pharos, each one free to change. */
function Keys() {
  const s = useSettings()
  const [rec, setRec] = useState<KeyId | null>(null)
  const mac = platform.os === 'darwin' || /Mac|iPhone|iPad/.test(navigator.platform)
  const ids = Object.keys(KEYS) as KeyId[]
  useEffect(() => {
    if (!rec) return
    const on = (e: KeyboardEvent) => {
      const k = pressed(e)
      if (!k) return
      e.preventDefault(); e.stopPropagation()
      if (k === 'escape') { setRec(null); return }
      if (k === 'backspace' || k === 'delete') { s.set({ keys: { ...s.keys, [rec]: '' } }); setRec(null); return }
      const other = keyFrom(k, s.keys)
      if (taken(k)) { toast(`${keyText(k, mac)} already means something here or in the browser. Pick another one.`, 'bad'); return }
      if (other && other !== rec) { toast(`${keyText(k, mac)} is already for "${KEYS[other].name}".`, 'bad'); return }
      s.set({ keys: { ...s.keys, [rec]: k } }); setRec(null)
    }
    addEventListener('keydown', on, true)
    return () => removeEventListener('keydown', on, true)
  }, [rec, s, mac])
  return (
    <>
      <p className="fine">These work while Pharos is in front. Press one to change it, then the new key. Backspace switches it off. Numbers go to a page, and Escape closes things.</p>
      {ids.map((id) => { const k = keyFor(id, s.keys); return <Row key={id} title={KEYS[id].name}><Button small aria-pressed={rec === id} onClick={() => setRec(rec === id ? null : id)}>{rec === id ? 'Press a key' : k ? keyText(k, mac) : 'Off'}</Button></Row> })}
      {Object.keys(s.keys).length > 0 && <Button small onClick={() => s.set({ keys: {} })}>Put them all back</Button>}
      <Row title="Keys that work everywhere" hint="Global hotkeys work while other apps are in front. They are in Desktop, and on each deck button." />
    </>
  )
}

/** One line for each place signals come from: mute it, or give it a sound you know it by. */
function Sources() {
  const s = useSettings()
  const list = useNotifs((x) => x.list)
  const own = new Set(['Reminders', 'Focus'])
  const names = [...new Set(['Reminders', 'Focus', 'Tasks', 'Deadlines', 'Calendar', 'GitHub', 'Inbox', 'Webhook', 'Tokens', 'Rules', ...list.map((n) => n.source), ...Object.keys(s.sources)])].slice(0, 40)
  return (
    <details className="sources"><summary>Sound, mute or another buddy for a single source</summary>
      <ul className="plain">{names.map((n) => {
        const mine = Object.hasOwn(s.sources, n) ? s.sources[n]! : {}
        return (
          <li key={n}><span><b>{n}</b>{mine.mute && <small>Muted. Still on the list</small>}{own.has(n) && <small>You set these yourself, so they always come through</small>}</span>
            <span className="source-choices"><select aria-label={`Buddy for ${n}`} value={mine.buddy ?? ''} onChange={(e) => setSource(n, { buddy: BUDDIES.find((b) => b.id === e.target.value)?.id })}><option value="">As picked above</option>{BUDDIES.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            <select aria-label={`Sound for ${n}`} value={mine.sound ?? ''} onChange={(e) => { const v = e.target.value; setSource(n, { sound: v || undefined }); if (v && v !== 'none') playSound(v, s.sound.volume) }}><option value="">Usual sound</option><option value="none">No sound</option>{Object.entries(SOUNDS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></span>
            {!own.has(n) && <Switch label={`Mute ${n}`} on={!!mine.mute} set={(mute) => setSource(n, { mute })} />}</li>
        )
      })}</ul></details>
  )
}

function Alerts() {
  const s = useSettings()
  const { reminders, removeReminder } = useData()
  const waiting = reminders.filter((r) => !r.firedAt)
  return (
    <>
      <Row title="Do not disturb" hint="Signals still land in the list, just without movement or sound. Your own reminders and timers always ring."><Switch label="Do not disturb" on={s.dnd} set={(dnd) => s.set({ dnd, dndUntil: undefined })} /></Row>
      <Row title="Quiet hours" hint="The same, on a schedule. When they end you get one summary of what was held."><span className="btn-line"><input type="time" aria-label="Quiet hours start" value={mins(s.quiet.from)} onChange={(e) => e.target.value && s.set({ quiet: { ...s.quiet, from: fromTime(e.target.value) } })} /><span>to</span><input type="time" aria-label="Quiet hours end" value={mins(s.quiet.to)} onChange={(e) => e.target.value && s.set({ quiet: { ...s.quiet, to: fromTime(e.target.value) } })} /><Switch label="Quiet hours" on={s.quiet.enabled} set={(enabled) => s.set({ quiet: { ...s.quiet, enabled } })} /></span></Row>
      <Row title="Repeat urgent signals" hint="While unread, remind me after 5 minutes, then 10, then 20. Stop after three."><Switch label="Repeat urgent signals" on={!!s.repeatUrgent} set={(repeatUrgent) => s.set({ repeatUrgent })} /></Row>
      <Row title="Let urgent signals through" hint="Even during quiet hours and do not disturb."><Switch label="Let urgent signals through" on={s.urgentBreaksThrough} set={(urgentBreaksThrough) => s.set({ urgentBreaksThrough })} /></Row>
      <Row title="Sounds"><span className="btn-line"><Slider label="Volume" min={0} max={1} step={0.05} value={s.sound.volume} show={(v) => `${Math.round(v * 100)}%`} set={(volume) => s.set({ sound: { ...s.sound, volume } })} /><Switch label="Sounds" on={s.sound.on} set={(on) => { s.set({ sound: { ...s.sound, on } }); if (on) playSound('lamp', s.sound.volume) }} /></span></Row>
      <SoundRows />
      <Row title="Sound for reminders and timers" hint="Rings even when other sounds are off. A browser only allows sound after you have clicked on the page once."><Switch label="Sound for reminders and timers" on={s.ring} set={(ring) => { s.set({ ring }); if (ring) playSound('bell', s.sound.volume) }} /></Row>
      <WhoBrings />
      <Sources />
      <SystemAlerts />
      <Row title="Warn me before events" hint="Minutes ahead of each calendar event."><Slider label="Minutes before events" min={0} max={60} step={5} value={s.eventLead} show={(v) => `${v} min`} set={(eventLead) => s.set({ eventLead })} /></Row>
      <Row title="First light" hint="One quiet summary of your day each morning. When a buddy reads you the day, this one stays away."><Switch label="First light" on={s.brief} set={(brief) => s.set({ brief })} /></Row>
      <Row title="Try it" wide><span className="chips">{(['low', 'normal', 'high', 'urgent'] as const).map((p) => <Button small key={p} onClick={() => { ui({ sheet: 'none' }); testSignal(p) }}>{p[0]!.toUpperCase() + p.slice(1)}</Button>)}</span></Row>
      <Row title="In your own calendar" hint="A file with your reminders, deadlines and dated tasks. Your calendar rings a day and an hour before each one, also when Pharos is closed. Bring in a new one after changes, it updates what is there."><Button small onClick={() => void toCalendar()}>Make a file</Button></Row>
      <Row title="Reminders waiting" hint={waiting.length ? undefined : 'None. Press Ctrl K and type "remind me to stretch in 20m".'} wide>{waiting.length > 0 && <ul className="plain">{waiting.map((r) => <li key={r.id}><span><b>{r.title}</b><small>{dueText(r.at, Date.now(), { h24: s.clock24 })}{r.repeat ? `, ${repeatAt(r.repeat, r.at, s.clock24)}` : r.before ? `, ${leadText(r.before.ms)}` : ''}{quietNow(s, new Date(r.at)) && '. During quiet hours, and it will still ring'}</small></span><Button small onClick={() => removeReminder(r.id)}>Cancel</Button></li>)}</ul>}</Row>
    </>
  )
}

function Secret({ name, title, hint, placeholder, feed, badge, children }: { name: Account; title: string; hint: ReactNode; placeholder: string; feed: FeedName; badge?: boolean; children?: ReactNode }) {
  const [has, setHas] = useState<boolean | null>(null)
  const [v, setV] = useState('')
  const [keep, setKeep] = useState(false)
  const [bad, setBad] = useState('')
  useEffect(() => { void platform.secrets.present().then((p) => setHas(p[name])) }, [name])
  const save = async () => {
    const wrong = name === 'ical' && pageLink(v)
    if (wrong) { setBad(wrong); return }
    const r = await platform.secrets.set(name, v.trim(), keep)
    if (!r.ok) { toast(r.error, 'bad'); return }
    setV(''); setHas(true); toast('Saved', 'good'); void reload(feed)
  }
  return (
    <Row title={title} hint={hint} badge={badge} wide>
      {!badge && (has ? <span className="btn-line"><span className="ok">Connected</span><Button small onClick={async () => { await platform.secrets.clear(name); setHas(false); void reload(feed) }}>Disconnect</Button></span> : (
        <form className="secret" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <input type="password" autoComplete="off" spellCheck={false} placeholder={placeholder} aria-label={title} value={v} onChange={(e) => { setBad(''); setV(e.target.value) }} /><Button small tone="main" type="submit" disabled={!v.trim()}>Save</Button>
          {!caps.secureSecrets && <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Remember in this browser. It is stored without encryption, so skip this on a shared computer.</label>}
        </form>
      ))}
      {bad && <p className="link-state bad" role="alert">{bad}</p>}
      {children}
    </Row>
  )
}

/** A calendar's private link, or a file when there is none. */
export function CalendarLink() {
  return (
    <Secret name="ical" feed="calendar" title="Calendar link" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" hint="Google Calendar: Settings, pick your calendar, Integrate calendar, copy the secret address in iCal format. Outlook and Apple have a similar link.">
      <p className="fine">{caps.desktop ? 'No link? Add an .ics file instead.' : 'Google and most others do not let a website read this link. Add the .ics file here instead.'} The file is used when there is no link, or when the link does not work. It does not update by itself.</p>
      <IcsFile />
    </Secret>
  )
}
export function GitHubName() {
  const s = useSettings()
  return (<Row title="GitHub username" hint="Enough for public activity."><input value={s.githubUser} aria-label="GitHub username" spellCheck={false} onChange={(e) => s.set({ githubUser: e.target.value.trim() })} onBlur={() => void reload('github')} /></Row>)
}

/** One button where there is a sign-in for it. What a key adds is the same, so that is only the other way. */
function GitHub() {
  const [has, setHas] = useState<boolean | null>(null)
  const [code, setCode] = useState('')
  const [said, setSaid] = useState('')
  const ways = platform.githubSignIn
  const ready = !!GITHUB && !!ways
  useEffect(() => { void platform.secrets.present().then((p) => setHas(p.github)); return () => ways?.cancel() }, [])
  const go = async () => {
    setSaid('')
    const r = await ways!.start()
    if (!r.ok) { setSaid(r.error); return }
    setCode(r.data.code)
    void copyTextToClipboard(r.data.code).catch(() => {})
    const done = await ways!.finish()
    setCode('')
    if (!done.ok) { setSaid(done.error); return }
    setHas(true); toast('GitHub is connected.', 'good'); void reload('github')
  }
  return (
    <>
      <Row title="GitHub" hint={ready ? 'Your activity and unread notifications. Pharos only reads them.' : caps.desktop ? 'Your username is enough for public activity.' : 'Your username is enough for public activity.'} wide>
        {has ? <span className="btn-line"><span className="ok">Connected</span>{ready && <Button small onClick={async () => { await platform.secrets.clear('github'); setHas(false); void reload('github') }}>Disconnect</Button>}</span>
          : ready && (code ? <div className="btn-line" role="status"><span>Enter this code at GitHub. Copy the code if you need it.</span><b className="device-code">{code}</b><Button small onClick={() => { ways!.cancel(); setCode('') }}>Cancel</Button></div> : <Button small tone="main" onClick={() => void go()}>Sign in with GitHub</Button>)}
        {said && <p className="link-state bad" role="alert">{said}</p>}
      </Row>
      {!ready && <GitHubName />}
    </>
  )
}

function Connections() {
  const s = useSettings()
  const page = (
    <>
      <p className="fine">{caps.secureSecrets ? "Links, tokens and keys are encrypted with your computer's own key store. Once saved, even this page cannot read them back." : 'In the browser, tokens last until you close this tab unless you choose to remember them.'}</p>
      <ModelSettings />
      <Links />
      <h3>Accounts Pharos had from the start</h3>
      <CalendarLink />
      <GitHub />
      <Gmail />
      <details className="advanced"><summary>Other ways to connect</summary>
      {!!GITHUB && !!platform.githubSignIn && <GitHubName />}
      <Secret name="github" feed="github" title="GitHub token" placeholder="ghp_… or github_pat_…" hint={<>Optional. Adds private activity and unread notifications. A classic token needs only the <code>notifications</code> and <code>read:user</code> scopes, plus <code>repo</code> if you want private activity.</>} />
      <Secret name="anthropicAdmin" feed="officialClaude" badge={!caps.usageApi} title="Anthropic admin key" placeholder="sk-ant-admin…" hint="Optional, for official usage and cost. Only organization admins can create one. Personal accounts cannot." />
      <Secret name="openaiAdmin" feed="officialCodex" title="OpenAI admin key" placeholder="sk-admin-…" hint="Optional, for official usage and cost. Only organization owners can create one." />
      <Secret name="xaiManagement" feed="officialGrok" badge={!caps.usageApi} title="xAI management key" placeholder="xai-token-…" hint="Optional, for the cost xAI reports. Made in the xAI console under management keys, not the key you use for requests.">
        {caps.usageApi && <input value={s.xaiTeam} placeholder="Team ID" aria-label="xAI team ID" maxLength={80} spellCheck={false} onChange={(e) => s.set({ xaiTeam: e.target.value.trim() })} onBlur={() => void reload('officialGrok')} />}
      </Secret>
      <p className="fine">Google has no such key for Gemini. What Gemini CLI logs on this computer is counted all the same.</p>
      </details>
    </>
  )
  if (!isDemo) return page
  return (
    <>
      <div className="demo-note"><p><b>This is the real page, switched off.</b> The demo runs on made-up data, so nothing here can be filled in. Leave it to connect your own.</p><Button small tone="main" onClick={() => setDemo(false, 'connections')}>Leave the demo and connect</Button></div>
      <fieldset className="demo-off" disabled>{page}</fieldset>
    </>
  )
}

function Gmail() {
  const s = useSettings()
  const [has, setHas] = useState(false)
  const [id, setId] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { void platform.secrets.present().then((p) => setHas(p.gmail)) }, [])
  const connect = async () => {
    setBusy(true)
    const r = await platform.mail.connect(id.trim(), secret.trim())
    setBusy(false)
    if (!r.ok) { toast(r.error, 'bad'); return }
    setHas(true); setId(''); setSecret(''); toast('Gmail connected, read only', 'good'); void reload('mail')
  }
  return (
    <Row title="Gmail inbox" hint="Read-only. Pharos can list matching messages and cannot send, change or delete anything." wide>
      {!caps.gmail && <><Button small onClick={() => ui({ connect: { source: 'gmailweb' } })}>Sign in with Google</Button><p className="fine">In a browser Google keeps the sign-in for about an hour, because a lasting one needs a server and Pharos has none.</p></>}
      {caps.gmail && (has ? <><span className="btn-line"><span className="ok">Connected, read only</span><Button small onClick={async () => { await platform.secrets.clear('gmail'); setHas(false); void reload('mail') }}>Disconnect</Button></span>
        <label className="f"><span>What to look for</span><input value={s.mailQuery} onChange={(e) => s.set({ mailQuery: e.target.value })} onBlur={() => void refresh('mail', true)} /></label></> : (
        <><Button small onClick={() => ui({ connect: { source: 'gmailweb' } })}>Sign in with Google</Button><p className="fine">Google keeps this sign-in for about an hour. The way below lasts.</p><details><summary>Stay signed in, about five minutes to set up</summary>
          <ol className="guide">
            <li>Open the <button type="button" className="link" onClick={() => platform.openUrl('https://console.cloud.google.com/projectcreate')}>Google Cloud console</button> and make a project. Any name works.</li>
            <li>Search for <b>Gmail API</b> and press <b>Enable</b>.</li>
            <li>Under <b>Google Auth Platform</b>, choose <b>External</b>, then add your own address under <b>Audience, Test users</b>.</li>
            <li>Under <b>Clients</b>, create one of type <b>Desktop app</b>. Copy its ID and secret here.</li>
          </ol>
          <div className="secret"><input placeholder="Client ID" aria-label="Client ID" spellCheck={false} value={id} onChange={(e) => setId(e.target.value)} /><input type="password" placeholder="Client secret" aria-label="Client secret" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} /><Button small tone="main" disabled={!id.trim() || !secret.trim() || busy} onClick={() => void connect()}>{busy ? 'Waiting for Google' : 'Connect'}</Button></div>
          <p className="fine">Google will warn that the app is not verified, because it is your own private one. While it is in testing, Google signs you out every 7 days. Publishing the app in the console stops that.</p>
        </details></>
      ))}
    </Row>
  )
}

const desktopPermissions = [
  ['nativeNotifications', 'Notifications', 'Show reminders and signals through your computer when Pharos is in the background.'],
  ['clipboardAccess', 'Clipboard', 'Allow copy, cut, paste and clipboard tools in Pharos. Clipboard history needs its own switch. Turning this off clears that history.'],
  ['fileWatching', 'File watching', 'Check Downloads, recent files, project folders and local usage logs for changes. Turning this off clears file suggestions.'],
  ['windowInfo', 'Window info', 'Let rules, buddies and the deck see which app is in front, when it closes and whether it fills the screen. Turning this off stops App time.'],
] as const

function Desktop() {
  const s = useSettings()
  const [d, setD] = useState<DesktopSettings | null>(null)
  const [token, setToken] = useState<string | null>(null)
  useEffect(() => { void platform.settings.get().then(setD); void platform.webhookToken().then(setToken) }, [])
  const put = async (patch: Partial<DesktopSettings>) => {
    const r = await platform.settings.set(patch)
    if (r.ok) {
      setD(r.data)
      if (patch.fileWatching !== undefined) void reload('tokens')
      if (patch.webhook) void platform.webhookToken().then(setToken)
    } else toast(r.error, 'bad')
  }
  const off = !caps.desktop
  useEffect(() => platform.on('permissions', setD), [])
  const url = `http://127.0.0.1:${d?.webhook.port ?? 4271}/notify`
  const curl = `curl -X POST ${url} -H "Authorization: Bearer ${token ?? 'YOUR_TOKEN'}" -H "Content-Type: application/json" -d "{\\"title\\":\\"Build finished\\",\\"priority\\":\\"high\\"}"`
  const copy = (t: string) => void copyTextToClipboard(t).then(() => toast('Copied', 'good'), () => toast('Clipboard access is off or unavailable.', 'bad'))
  return (
    <>
      {off && <p className="fine">These need the Pharos app for Windows or Mac. They are listed here so you can see what it adds.</p>}
      <h3>Desktop permissions</h3>
      {desktopPermissions.map(([key, title, hint]) => <Row key={key} title={title} hint={hint} badge={off}>
        <Switch label={title} disabled={!d || off} on={!!d?.[key]} set={on => void put({ [key]: on })} />
      </Row>)}
      <h3>Startup and shortcuts</h3>
      <Row title="Open when I sign in" badge={off}><Switch label="Open when I sign in" disabled={off} on={!!d?.launchAtLogin} set={(launchAtLogin) => void put({ launchAtLogin })} /></Row>
      <Row title="Start hidden in the tray" badge={off}><Switch label="Start hidden" disabled={off} on={!!d?.startHidden} set={(startHidden) => void put({ startHidden })} /></Row>
      <Row title="Command palette hotkey" badge={off}><HotkeyInput disabled={off} value={s.paletteKey} set={(paletteKey) => s.set({ paletteKey })} /></Row>
      <Row title="Picture to task hotkey" hint="Takes a picture of your screen and asks what the task is. It stays on this computer, and without a task it is thrown away." badge={off}><HotkeyInput disabled={off} value={s.shotKey} set={(shotKey) => s.set({ shotKey })} /></Row>
      <Row title="Show or hide hotkey" badge={off}><HotkeyInput disabled={off} value={s.showKey} set={(showKey) => s.set({ showKey })} /></Row>
      <Row title="Dock side" badge={off}><Segmented label="Dock side" value={s.dockSide} set={(dockSide) => s.set({ dockSide })} options={[{ id: 'left', name: 'Left' }, { id: 'right', name: 'Right' }]} /></Row>
      <Row title="Local webhook" badge={off} hint="Lets your own scripts send a signal. It only listens on this computer, needs the token, and can only show text. It can never add or run a button." wide>
        {!off && <><span className="btn-line"><Switch label="Local webhook" on={!!d?.webhook.enabled} set={(enabled) => void put({ webhook: { port: d!.webhook.port, enabled } })} /><label className="f inline"><span>Port</span><input type="number" min={1024} max={65535} defaultValue={d?.webhook.port} key={d?.webhook.port} onBlur={(e) => void put({ webhook: { enabled: !!d?.webhook.enabled, port: +e.target.value } })} /></label></span>
          {d?.webhook.enabled && <><pre className="code">{curl}</pre><span className="btn-line"><Button small onClick={() => copy(curl)}><Copy size={13} /> Copy</Button><Button small onClick={() => void platform.webhookToken(true).then(setToken)}><RefreshCw size={13} /> New token</Button></span></>}</>}
      </Row>
      <Suspense><RoamSettings /></Suspense>
    </>
  )
}

function Mirror() {
  const bridge = platform.mirror!
  const [info, show] = useState<PhoneInfo | null>(null)
  const [option, set] = useState<DesktopSettings['mirror']>()
  const [img, image] = useState('')
  const load = () => void bridge.info().then(show)
  useEffect(() => {
    void platform.settings.get().then(s => set(s?.mirror))
    load()
    const poll = setInterval(load, 3000)
    return () => clearInterval(poll)
  }, [])
  useEffect(() => { if (info?.scan) void qr.toDataURL(info.scan, { margin: 2, width: 400 }).then(image) }, [info?.scan])
  async function change(enabled: boolean) {
    const r = await platform.settings.set({ mirror: { enabled, port: option?.port ?? 4274 } })
    if (!r.ok) return toast(r.error, 'bad')
    set(r.data.mirror)
    load()
  }
  return <>
    <Row title="Mirror to another screen" hint="Read-only access to your dashboard pages including private notes, mail, notifications, finances, tasks, calendar and button labels. Custom photos and videos may show a placeholder. Use only on trusted Wi-Fi."><Switch label="Mirror to another screen" on={!!option?.enabled} set={change} /></Row>
    {option?.enabled && info && <>
      <div className="pair"><img src={img} alt="Pair a mirror" /><div>Scan or open <code>{info.url}</code> and enter <b className="pair-code">{info.code}</b></div></div>
      {!info.safe && <p className="warn">Pairing lasts only until Pharos quits because secure key storage is unavailable.</p>}
      <ul className="plain">{info.devices.map(x => <li key={x.id}><span>{x.name}<small>{x.here ? 'Connected now' : new Date(x.lastSeen).toLocaleString()}</small></span><Button small onClick={() => void bridge.revoke(x.id).then(load).catch(() => toast('Could not save removal', 'bad'))}>Remove</Button></li>)}</ul>
    </>}
  </>
}

function Phone() {
  const [d, setD] = useState<DesktopSettings | null>(null)
  const [p, setP] = useState<PhoneInfo | null>(null)
  const [img, setImg] = useState('')
  const load = (fresh = false) => void platform.phone.info(fresh).then(setP)
  useEffect(() => { if (!caps.phone) return; void platform.settings.get().then(setD); load(); const t = setInterval(load, 3000); return () => clearInterval(t) }, [])
  useEffect(() => { if (p?.scan) void qr.toDataURL(p.scan, { margin: 2, width: 400 }).then(setImg) }, [p?.scan])
  if (!caps.phone) return <Suspense fallback={null}><LinkSettings /></Suspense>
  const turn = async (what: 'phone' | 'site', enabled: boolean) => { const r = await platform.settings.set({ [what]: { port: d![what].port, enabled } }); if (r.ok) { setD(r.data); load(true) } else toast(r.error, 'bad') }
  const code = p && <b className="pair-code">{p.code.slice(0, 3)} {p.code.slice(3)}</b>
  const fresh = <p className="fine">The code changes every 5 minutes and locks after 5 wrong tries. <button type="button" className="link" onClick={() => load(true)}>New code</button></p>
  return (
    <>
      <Row title="Phone and second screen" hint="The buttons you share, your tasks, dates, notes, signals and music on a phone or tablet on the same Wi-Fi. Off unless you turn it on."><Switch label="Phone and second screen" on={!!d?.phone.enabled} set={(on) => void turn('phone', on)} /></Row>
      {d?.phone.enabled && p?.url && <div className="pair"><img src={img} alt={`QR code to pair a phone at ${p.url}`} /><div><p>Point the camera of your phone at this. Nothing has to be typed.</p><p>Or open <code>{p.url}</code> there and type:</p>{code}{fresh}</div></div>}
      <Row title="The website in a browser" hint="Lets the Pharos website pair with this app, from a browser on this computer, or over the Wi-Fi when the switch above is on too. Every browser needs a yes here first."><Switch label="The website in a browser" on={!!d?.site.enabled} set={(on) => void turn('site', on)} /></Row>
      {d?.site.enabled && p?.here && <div className="pair one"><div><p>In a browser on this computer, open Settings, Phone, press Pair next to "The desktop app on this computer", and type:</p>{code}{!d.phone.enabled && fresh}</div></div>}
      {!!p?.old && <p className="warn">{p.old === 1 ? 'One device was' : `${p.old} devices were`} paired before the connection was encrypted. {p.old === 1 ? 'It has' : 'They have'} to be paired again, once.</p>}
      {p && !p.safe && <p className="warn">This computer has no safe place for keys, so a pairing lasts until Pharos is closed.</p>}
      {p?.unsaved && <p className="warn" role="alert">A device was removed, but that could not be saved yet. It has no access now. If Pharos is closed before this message goes away, it gets its access back at the next start. Pharos keeps trying. Is the disk full?</p>}
      {!!p?.devices.length && <ul className="plain">{p.devices.map((x) => <li key={x.id}><span><b>{x.name}</b><small>{x.here ? 'Connected now' : `Last seen ${new Date(x.lastSeen).toLocaleString()}`}{x.kind === 'web' && ', the website in a browser'}</small></span><Button small onClick={() => void platform.phone.revoke(x.id).catch(() => {}).then(() => load())}>Remove</Button></li>)}</ul>}
      <p className="fine"><b>What a paired device gets.</b> {MAY.sees} {MAY.does}</p>
      <p className="fine">Shared buttons are the ones you saved and marked "Show on paired phones". A device cannot see what a button does, change it, or add one. Commands, scripts and files ask on this computer first, unless you turned that off for the button. Anything destructive always asks.</p>
      <p className="fine">What goes back and forth is encrypted with a key only that device has, so nobody else on the Wi-Fi can read it or send it again. The page itself comes from this computer without a certificate. Somebody who controls the network could change it on its way, so use this at home and not on a stranger's Wi-Fi.</p>
    </>
  )
}

function YourData() {
  const [content, setContent] = useState(true)
  return (
    <>
      <p className="fine">Everything is kept on this {caps.desktop ? 'computer' : 'browser'}. There is no account and no server.</p>
      <Row title="Save a copy" wide hint="Layouts, themes, prices, deck and settings. Connected accounts and private header values are never in it. Anything else in a button that looks like a key is blanked, but read through the file before you give it to someone."><span className="btn-line"><label className="check"><input type="checkbox" checked={content} onChange={(e) => setContent(e.target.checked)} /> Tasks, notes, deadlines, reminders and focus history too</label><Button small onClick={() => exportFile(content)}>Export</Button></span></Row>
      <Row title="Bring in a copy" hint="Shows what is in the file before anything changes. Buttons stay off until you review them."><Button small onClick={() => void importFile()}>Import</Button></Row>
      <Backups />
      {!isDemo && <Suspense><SyncSettings /></Suspense>}
      <Row title="Review buttons" hint="See any buttons that are waiting for your approval."><Button small onClick={() => ui({ sheet: 'review' })}>Open</Button></Row>
      <Row title="Demo mode" hint={isDemo ? 'On. Leaving removes the made-up data and brings yours back.' : 'Look around with made-up data. Yours is kept separately and comes back after.'}><Button small onClick={() => void settled().then(() => setDemo(!isDemo))}>{isDemo ? 'Leave demo' : 'Open demo'}</Button></Row>
      <Row title="Start over" hint="Erases every layout, note, task and setting here."><Button small tone="danger" onClick={async () => { if (await confirmBox({ title: 'Erase everything?', body: 'Layouts, notes, tasks and settings on this device will be gone for good.', yes: 'Erase', danger: true })) await eraseAll() }}>Erase</Button></Row>
    </>
  )
}

function About() {
  return (
    <div className="about">
      <p><b>Pharos {__APP_VERSION__}</b></p>
      <Button onClick={() => ui({ sheet: 'none', tour: 1 })}>Buddy tutorial</Button>
      <p>Named after the lighthouse of Alexandria: a lookout that sends signals.</p>
      <p>Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo <ExternalLink size={12} /></a>, CC BY 4.0. The buddies, the lighthouse, the icon and the sounds were all made in code for this app. Fonts are under the SIL Open Font License. The full list is in LICENSES.md.</p>
      <p>Pharos does not mirror notifications from other apps. Neither Windows nor Mac offers a dependable way for an ordinary app to read them.</p>
      {!caps.desktop && <p><DesktopBadge /> adds system stats, buttons that open any app or file and run commands, global hotkeys, the tray, starting at login, logs read by itself, the webhook and the phone deck. Its pop-outs can be as many as you like and open where you left them.</p>}
      <p className="fine">Keys: Ctrl or ⌘ K opens commands. E edits the layout. N opens signals. 1 to 9 switch pages.</p>
    </div>
  )
}

/** Kept outside, as a view that is made anew on every draw would forget what it was doing. */
const VIEWS: Record<string, () => React.ReactNode> = { general: General, alerts: Alerts, buddy: () => <BuddySettings whole />, crew: () => <Suspense><CrewSettings /></Suspense>, keys: Keys, connections: Connections, desktop: Desktop, phone: () => <><PhoneRows />{platform.mirror && <Mirror />}<Phone /></>, data: YourData, about: About }
