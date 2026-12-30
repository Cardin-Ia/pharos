import { copyTextToClipboard } from '../platform/copy'
import { SCHOOL } from '../connect/school'
import { GITHUB } from '../connect/clients'
import { FINDERS } from '../connect/finders'
import { guideFor } from '../connect/guides'
import { useLayout } from '../store/layout'
import { Finder } from './Finder'
import { Guide, Wrong } from './Guide'
import { base as canvasAt } from '../connect/sources/canvas'
import './signin.css'
import { ArrowUpRight, Plus, RefreshCw, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { calendars, type Choice } from '../connect/sources/gcal'
import { SOURCES } from '../connect'
import { builtIn } from '../connect/clients'
import { Trouble, type Link, type Source } from '../connect/types'
import { fit, valuesOf } from '../core/options'
import { trial } from '../connect/gate'
import { connect, disconnect, dropKeys, ioFor, keepKeys, loadLink, tryLink } from '../engine/links'
import { caps, platform } from '../platform'
import { lockedSignIn, redirectFor } from '../platform/popup'
import { isDemo } from '../platform/storage'
import { linkSet, nameOf, NOTHING, useBrought, useLinks } from '../store/links'
import { uid } from '../store/persist'
import { confirmBox, toast, ui, useUi } from '../store/ui'
import { pageLink } from '../core/callink'
import { Icon } from './Icon'
import { IcsFile } from './IcsFile'
import { Button, cx, DesktopBadge, Dialog, Row, Switch, useNow } from './kit'
import { Field } from './WidgetOptions'

const inBrowser = (s: Source) => s.web === true || caps.desktop
const ago = (t: number, now: number) => { const m = Math.floor((now - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : new Date(t).toLocaleDateString() }

/** What it takes to connect something: one press, one sign-in, a key, or an app registration nobody has made yet. */
export type Takes = 'press' | 'signin' | 'key' | 'soon' | 'some'
export function takes(s: Source, desktop: boolean): Takes {
  if (s.signIn) return builtIn(s.id, desktop) ? 'signin' : 'soon'
  if (s.id === 'canvas' && desktop) return 'signin'
  if (s.id === 'ghnotices' && desktop && GITHUB) return 'signin'
  if (Object.values(s.keys ?? {}).some((k) => !k.optional)) return 'key'
  const first = valuesOf(s.fields)
  return (s.needs ?? []).some((k) => !String(first[k] ?? '').trim()) ? 'some' : 'press'
}
/** Connects something that needs neither an account nor an answer. What it shows can be chosen afterwards. */
async function atOnce(s: Source) {
  const l: Link = { id: uid(), source: s.id, set: valuesOf(s.fields), keys: [], on: true, added: Date.now() }
  const r = await tryLink(l)
  if (!r.ok) { toast(r.error, 'bad'); return }
  connect(l, r.data)
  toast(`${s.name} is connected. ${r.found}.`, 'good', { label: 'Choose what it shows', run: () => ui({ connect: { source: s.id, link: l.id } }) })
}
function Now({ s }: { s: Source }) {
  const [busy, setBusy] = useState(false)
  return <Button small className="now" disabled={busy} aria-label={`Connect ${s.name} now`} onClick={() => { setBusy(true); void atOnce(s).finally(() => setBusy(false)) }}>{busy ? 'Connecting' : 'Connect'}</Button>
}

/** How a connection is doing, at a glance and in words. */
export type Health = 'good' | 'late' | 'bad' | 'off' | 'wait'
export function healthOf(on: boolean, f: { error?: string | null; okAt: number }, every: number, now: number): Health {
  if (!on) return 'off'
  if (f.error) return f.okAt && now - f.okAt < 3600e3 ? 'late' : 'bad'
  if (!f.okAt) return 'wait'
  // A computer that slept or a page that was closed has old data without anything being wrong yet.
  return now - f.okAt > Math.max(every * 4, 30 * 60e3) ? 'late' : 'good'
}
const HEALTH: Record<Health, string> = { good: 'Works', late: 'Has not answered for a while', bad: 'Does not work', off: 'Off', wait: 'Not loaded yet' }

/** What is connected, each with how it is doing. */
function Mine({ l, now }: { l: Link; now: number }) {
  const s = SOURCES[l.source]
  const f = useBrought((x) => x[l.id] ?? NOTHING)
  const put = useLinks((x) => x.put)
  useEffect(() => { if (l.on) void loadLink(l.id) }, [l.id, l.on])
  if (!s) return null
  const state = !l.on ? (l.keys.length || (!s.signIn && !Object.values(s.keys ?? {}).some((k) => !k.optional)) ? 'Switched off' : 'Came from a file. Open it to finish connecting.') : f.error ? f.error : f.okAt ? `${s.found(f.data)}, ${ago(f.okAt, now)}${f.note ? `. ${f.note}` : ''}` : f.busy ? 'Loading' : 'Not loaded yet'
  const health = healthOf(l.on, f, s.every, now)
  return (
    <li className={cx('link-row', l.on && f.error && 'bad')}>
      <button type="button" className="link-open" aria-label={`Open ${nameOf(l)}`} onClick={() => ui({ connect: { source: l.source, link: l.id } })}><span className="glyph" aria-hidden><Icon name={s.icon} size={18} /></span><span><b>{nameOf(l)} <i className="health" data-is={health} role="img" aria-label={HEALTH[health]} title={HEALTH[health]} /></b><small aria-live="polite">{state}</small></span></button>
      <Switch label={`${nameOf(l)} on`} on={l.on} set={(on) => { if (on && !l.on && ((s.signIn && !l.keys.includes('signin')) || Object.entries(s.keys ?? {}).some(([k, x]) => !x.optional && !l.keys.includes(k)))) ui({ connect: { source: l.source, link: l.id } }); else put({ ...l, on }) }} />
    </li>
  )
}

/** The part of Settings that lists what is connected and what could be. */
export function Links() {
  const links = useLinks((s) => s.links)
  const now = useNow(30e3)
  const [q, setQ] = useState('')
  const all = Object.values(SOURCES).filter((s) => !q.trim() || `${s.name} ${s.about} ${s.group}`.toLowerCase().includes(q.trim().toLowerCase()))
  const groups = [...new Set(all.map((s) => s.group))]
  return (
    <section className="links">
      {links.length > 0 && <><h3>Connected</h3><ul className="link-list">{links.map((l) => <Mine key={l.id} l={l} now={now} />)}</ul></>}
      <div className="links-head"><h3>{links.length ? 'Connect more' : 'Connect something'}</h3><label className="find"><Search size={14} aria-hidden /><input aria-label="Find something to connect" placeholder="Find" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
      {!all.length && <p className="quiet">Nothing with that name. "Any web service" under Your own can read most things that have an API.</p>}
      {groups.map((g) => (
        <div key={g} className="source-group"><h4>{g}</h4>
          <ul className="sources">{all.filter((s) => s.group === g).map((s) => {
            const has = links.some((l) => l.source === s.id)
            const how = inBrowser(s) ? takes(s, caps.desktop) : 'some'
            return <li key={s.id} className={cx(how === 'press' && (!has || s.many) && 'at-once')}><button type="button" onClick={() => ui({ connect: { source: s.id } })}><Icon name={s.icon} size={18} /><span><b>{s.name}{!inBrowser(s) && <DesktopBadge />}</b><small>{s.about}</small></span>{has && !s.many ? <small className="ok">Connected</small> : how === 'press' ? null : how === 'soon' ? <small className="soon">With a guide</small> : how === 'key' ? <small>With a guide</small> : how === 'signin' ? <small className="ok">Sign in</small> : <Plus size={15} aria-hidden />}</button>{how === 'press' && (!has || s.many) && <Now s={s} />}</li>
          })}</ul>
        </div>
      ))}
    </section>
  )
}

export function ConnectSheet() {
  const at = useUi((s) => s.connect)
  const links = useLinks((s) => s.links)
  if (!at) return null
  const s = SOURCES[at.source]
  // Something that can only be there once opens as it is.
  const l = links.find((x) => (at.link ? x.id === at.link : !s?.many && x.source === at.source))
  return s ? <Setup key={l?.id ?? s.id} s={s} old={l} /> : null
}

function Setup({ s, old }: { s: Source; old?: Link }) {
  const id = useRef(old?.id ?? uid()).current
  const app = builtIn(s.id, caps.desktop)
  /** Signing in with Pharos's own registration takes no setup. Somebody with their own keeps it. */
  const [mine, setMine] = useState(() => !app || (!!old && linkSet(old).client !== app.client))
  const easy = app && !mine
  /** Nobody has registered Pharos there, so everybody does it once for themselves. */
  const soon = !!s.signIn && !app
  const [set, setSet] = useState(() => {
    if (old) return linkSet(old)
    if (app) return { ...valuesOf(s.fields), client: app.client }
    // One Google client signs in every account, so a second one starts with what the first one uses.
    const client = s.id === 'gmailweb' || s.id === 'gcal' ? useLinks.getState().links.find((l) => (l.source === 'gmailweb' || l.source === 'gcal') && l.set.client)?.set.client : undefined
    return { ...valuesOf(s.fields), ...(client !== undefined && { client }) }
  })
  const [name, setName] = useState(old?.name ?? '')
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [keep, setKeep] = useState(!s.signIn && s.id !== 'ics' && s.id !== 'ghnotices')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const now = useNow(30e3)
  const login = s.signIn
  const feedback = useRef<HTMLDivElement>(null)
  useEffect(() => { if (said && login) feedback.current?.scrollIntoView({ block: 'nearest' }) }, [said])
  const f = useBrought((x) => x[id] ?? NOTHING)
  const wait = s.id === 'ghnotices' && f.data?.interval ? Math.ceil((f.okAt + f.data.interval - now) / 60e3) : 0
  const kept = useRef<string[]>(old?.keys ?? [])
  const works = inBrowser(s)
  const redirect = login && redirectFor(s.id, caps.desktop)
  const copy = async () => {
    if (!redirect) return
    try { await copyTextToClipboard(redirect); toast('Redirect address copied.', 'good') }
    catch { toast('Select the redirect address and copy it by hand.', 'info') }
  }
  const steps = [...s.steps]
  const google = s.id === 'gmailweb' || s.id === 'gcal'
  if (google) {
    steps.push({ text: caps.desktop
      ? 'In Clients, click Create client. Choose Desktop app under Application type and enter a Name. Google accepts the local redirect automatically.'
      : 'In Clients, click Create Client. Choose Web application under Application type and enter a Name.', url: 'https://console.cloud.google.com/auth/clients' })
    if (redirect) steps.push({ text: `Under Authorized JavaScript origins, click Add URI and enter ${new URL(redirect).origin}. Under Authorized redirect URIs, click Add URI and paste the redirect address below.` })
    steps.push({ text: caps.desktop ? 'Click Create. Copy the Client ID and the Client secret if shown. Paste them here.' : 'Click Create. Copy the Client ID and paste it here.' })
  }
  const close = () => ui({ connect: null })
  /** Closed or disconnected while a test was still running. Its answer changes nothing then. */
  const gone = useRef(false)
  const signing = useRef(false)
  const [picker, pick] = useState<{ choices: Choice[]; limited: boolean; ids: string[] } | null>(null)
  const choose = useRef<((ids: string[]) => void) | null>(null)
  const listBox = useRef<HTMLFieldSetElement>(null)
  useEffect(() => { if (picker) listBox.current?.scrollIntoView({ block: 'start' }) }, [!!picker])
  /** A school's sign-in that is on trial. It is dropped with this sheet unless it was kept. */
  const trying = useRef(false)
  const forget = () => { if (trying.current) { trying.current = false; void platform.school?.(false) } }
  const cancel = () => {
    forget()
    if (s.id === 'ghnotices') platform.githubSignIn?.cancel()
    if (!signing.current) return
    signing.current = false
    choose.current?.([])
    void platform.signOut?.(trial(id))
  }
  useEffect(() => { gone.current = false; return () => { gone.current = true; cancel() } }, [])
  /** On the desktop Canvas opens the school's own sign-in. A token is the other way, for schools where that does not work. */
  const [token, setToken] = useState(false)
  const way = FINDERS[s.id]
  const hub = s.id === 'ghnotices' && !!GITHUB && !!platform.githubSignIn
  /** Where there is a plain way in, the one with something to paste is folded away. */
  const folds = !!app || !!way || hub
  const [more, setMore] = useState(!!old && !!login && mine)
  const guide = s.id === 'gmailweb' && !easy ? undefined : guideFor(s.id, caps.desktop, redirect)
  const [code, setCode] = useState('')
  const school = s.id === 'canvas' && caps.desktop && !!platform.school && !token
  const typed: Record<string, string> = school ? { token: SCHOOL } : Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.trim()] as const).filter(([, v]) => v))
  const missing = [...(s.needs ?? []).filter((k) => !String(set[k] ?? '').trim()).map((k) => s.fields[k]!.name), ...Object.entries(s.keys ?? {}).filter(([k, x]) => !x.optional && !typed[k] && !kept.current.includes(k)).map(([, x]) => x.name)]
  const make = (): Link => ({ id, source: s.id, set, keys: [...new Set([...kept.current, ...Object.keys(typed)])], on: true, added: old?.added ?? Date.now(), ...(name.trim() && { name: name.trim() }) })
  /** Tries it for real. Only what worked is kept, unless the person wants it anyway. */
  const go = async (anyway = false) => {
    const page = s.id === 'ics' && typed.url && pageLink(typed.url)
    if (page) return setSaid({ ok: false, text: page })
    setBusy(true); setSaid(null)
    const l = make()
    const stopAt = (text: string) => { setSaid({ ok: false, text }); setBusy(false) }
    const names = Object.keys(typed)
    if (school) {
      let at: string
      try { at = canvasAt(set.host) } catch (e) { return stopAt((e as Error).message) }
      trying.current = true
      const r = await platform.school!(at)
      if (gone.current) return
      if (!r.ok) return stopAt(r.error)
    }
    const stop = stopAt
    if (login) {
      if (!platform.signIn || !platform.finishSignIn) return stop('Sign-in is not available here.')
      signing.current = true
      try {
        const start = await platform.signIn(trial(id), s.id, String(set[login.client]).trim(), google && caps.desktop ? typed.secret : undefined)
        if (!start.ok) { signing.current = false; return stop(start.error) }
        if (gone.current || !signing.current) return stop('Sign-in was cancelled.')
        if (s.id === 'gcal') {
          const list = await calendars(ioFor(l, s, undefined, trial(id)))
          if (gone.current || !signing.current) return stop('Sign-in was cancelled.')
          if (!list.choices.length) return stop('This account has no readable calendars.')
          const before = String(set.calendars || '').split('\n')
          const ids = list.choices.filter((c) => set.calendars ? before.includes(c.id) : c.primary).map((c) => c.id)
          pick({ ...list, ids })
          const selected = await new Promise<string[]>((resolve) => { choose.current = resolve })
          choose.current = null
          pick(null)
          if (!selected.length || gone.current || !signing.current) return stop('Sign-in was cancelled.')
          l.set = { ...set, calendars: selected.join('\n') }
        }
        const test = await tryLink(l)
        if (gone.current || !signing.current) return stop('Sign-in was cancelled.')
        if (!test.ok) return stop(test.error)
        const saved = await platform.finishSignIn(id, keep)
        if (!saved.ok) return stop(saved.error)
        signing.current = false
        connect({ ...l, keys: ['signin'] }, test.data)
        toast(`${nameOf(l)} is connected. ${test.found}.`, 'good')
        close()
      } catch (e) { stop(e instanceof Trouble ? e.message : 'Sign-in could not be completed. Try again.') }
      finally { cancel() }
      return
    }
    // The new key is tried under another name. The one that works stays until the new one does too.
    const wrong = names.length ? await keepKeys(l, typed, false, trial(id)) : null
    const r = wrong ? null : await tryLink(l)
    if (names.length) await dropKeys(trial(id), names)
    if (gone.current) return
    if (!r) return stop(wrong!)
    if (!r.ok && !anyway) return stop(r.error)
    if (school) {
      const kept = await platform.school!(true)
      trying.current = false
      if (!kept.ok) return stop(kept.error)
    }
    const unsaved = names.length ? await keepKeys(l, typed, keep) : null
    if (gone.current) { if (!useLinks.getState().links.some((x) => x.id === id)) void dropKeys(id, names); return }
    if (unsaved) return stop(unsaved)
    setBusy(false)
    kept.current = l.keys
    connect(l, r.ok ? r.data : undefined)
    toast(r.ok ? `${nameOf(l)} is connected. ${r.found}.` : `${nameOf(l)} is saved. Pharos keeps trying.`, r.ok ? 'good' : 'info')
    close()
  }
  /** GitHub shows a page that asks for a short code. The key it gives goes from there to where keys are kept, and never through here. */
  const viaHub = async () => {
    const g = platform.githubSignIn!
    setBusy(true); setSaid(null)
    const stop = (text: string) => { if (!gone.current) { setCode(''); setSaid({ ok: false, text }); setBusy(false) } }
    const start = await g.start()
    if (!start.ok) return stop(start.error)
    if (gone.current) return g.cancel()
    setCode(start.data.code)
    void copyTextToClipboard(start.data.code).catch(() => {})
    const done = await g.finish(id)
    if (!done.ok) return stop(done.error)
    const l: Link = { ...make(), keys: ['token'] }
    const t = await tryLink(l)
    await dropKeys(trial(id), ['token'])
    if (gone.current || !t.ok) { if (!old) await dropKeys(id, ['token']); return stop(t.ok ? 'Sign-in was cancelled.' : t.error) }
    connect(l, t.data)
    toast(`${nameOf(l)} is connected. ${t.found}.`, 'good')
    close()
  }
  const submit = () => {
    if (busy || missing.length) return
    if (!login || caps.desktop || !navigator.locks) return void go()
    setBusy(true)
    void lockedSignIn(id, async () => { if (!gone.current) await go() }).catch((e) => {
      setBusy(false)
      setSaid({ ok: false, text: e instanceof Trouble ? e.message : 'The browser did not allow sign-in. Check your site settings.' })
    })
  }
  const action = login ? (busy ? 'Signing in' : old ? 'Sign in again' : easy ? `Sign in with ${app.name}` : 'Sign in') : school ? (busy ? 'Signing in' : old ? 'Sign in again' : 'Sign in to Canvas') : (busy ? 'Testing' : old ? 'Test and save' : 'Test and connect')
  const leave = close
  const keyBoxes = Object.entries(s.keys ?? {}).map(([k, x]) => <Row key={k} title={<>{x.name}{x.optional && <small className="quiet"> optional</small>}</>} hint={x.hint} wide><input type="password" autoComplete="off" spellCheck={false} aria-label={x.name} placeholder={kept.current.includes(k) ? 'Saved. Type here to replace it.' : x.placeholder} value={keys[k] ?? ''} onChange={(e) => { setSaid(null); setKeys((y) => ({ ...y, [k]: e.target.value })) }} /></Row>)
  const clientBox = login && <Field o={s.fields.client!} v={set.client!} set={(v) => { if (busy) return; setSaid(null); setSet((x) => ({ ...x, client: fit(s.fields.client!, v ?? '') })) }} />
  const cut = async () => {
    if (!(await confirmBox({ title: `Disconnect ${name || s.name}?`, body: login ? 'Pharos will forget this sign-in on this device.' : 'Its key is deleted from this device, and its widgets are empty until you connect it again.', yes: 'Disconnect', danger: true }))) return
    gone.current = true
    try { await disconnect(id) } catch { gone.current = false; setSaid({ ok: false, text: 'The sign-in could not be removed. Try disconnecting again.' }); return }
    toast(`${name || s.name} is disconnected.`); close()
  }
  return (
    <Dialog open onClose={leave} title={old ? nameOf(old) : `Connect ${s.name}`} className={cx('drawer connect', login && 'signin')} footer={works && !isDemo ? <>{old && !(login && busy) && <Button tone="danger" onClick={() => void cut()}>Disconnect</Button>}<span className="grow" />
      {picker && <Button tone="main" disabled={!picker.ids.length || picker.ids.length > 10 || picker.ids.join('\n').length > 2000} onClick={() => choose.current?.(picker.ids)}>Show selected</Button>}
      {login && busy && <Button onClick={cancel}>Cancel</Button>}
      {!login && !school && said && !said.ok && <Button disabled={busy} onClick={() => void go(true)}>Save anyway</Button>}{hub && !more && <Button tone="main" disabled={busy} onClick={() => void viaHub()}>{busy ? 'Signing in' : old ? 'Sign in again' : 'Sign in with GitHub'}</Button>}{!picker && (!hub || more) && <Button tone="main" disabled={busy || missing.length > 0} onClick={submit}>{action}</Button>}</> : undefined}>
      <p>{s.about}</p>
      {old && <p className={cx('link-state', f.error && 'bad')}>{f.error ? <>{f.error} {f.okAt > 0 && `Last worked ${ago(f.okAt, now)}.`}</> : f.okAt ? <>{s.found(f.data)}. Last checked {ago(f.okAt, now)}. {f.note}</> : 'Not loaded yet.'} <button type="button" className="link" disabled={f.busy || wait > 0} onClick={() => void loadLink(id, true)}><RefreshCw size={12} aria-hidden /> {wait > 0 ? `Check again in ${wait} min` : 'Check now'}</button></p>}
      {isDemo && <p className="demo-note">The demo shows made-up data. Leave it to connect your own.</p>}
      {s.web !== true && !caps.desktop && <div className="cannot"><b>Not in a browser</b><p>{s.web}</p></div>}
      {!works && s.id === 'canvas' && !isDemo && guide && <><Guide guide={guide} /><IcsFile added={close} /></>}
      {works && soon && s.id === 'spotify' && !old && !isDemo && (caps.nowPlaying ? <div className="cannot"><b>Only want what plays on this computer?</b><p>Pharos can show and control that without any of this, Spotify included.</p><span className="btn-line"><Button small onClick={() => { useLayout.getState().addWidget('media', { w: 4, h: 3 }); toast('Now playing is on your page.', 'good'); close() }}>Show what is playing</Button></span></div> : null)}
      {code && <div className="cannot" role="status"><b>Enter this code at GitHub</b><p className="device-code">{code}</p><p>Copy the code if you need it. Pharos continues once GitHub accepts it.</p></div>}
      {s.id === 'ics' && !old && !isDemo && <Row title="Have a file instead?" hint={caps.desktop ? 'Works with any calendar. It does not update by itself.' : 'Use this for Google Calendar, which does not let a website read its link. It does not update by itself.'} wide><IcsFile added={close} /></Row>}
      {works && !isDemo && <form onSubmit={(e) => { e.preventDefault(); submit() }}>
        {easy && s.id === 'gmailweb' && guide && <Guide brief guide={guide} />}
        {way && <Finder way={way} as={trial(id)} value={String(set[way.field] ?? '')} disabled={busy} set={(v) => { setSaid(null); setSet((x) => ({ ...x, [way.field]: fit(s.fields[way.field]!, v) })) }} />}
        {!folds && <>{guide && <Guide guide={guide} />}{login && clientBox}</>}
        {Object.entries(s.fields).filter(([k]) => (s.id !== 'gcal' || k !== 'calendars') && !(login && k === 'client') && k !== way?.field).map(([k, o]) => <Field key={k} o={o} v={set[k]!} set={(v) => { if (login && busy) return; setSaid(null); setSet((x) => ({ ...x, [k]: v === undefined ? o.first : fit(o, v) })) }} />)}
        {!folds && keyBoxes}
        {!folds && guide && <Wrong guide={guide} />}
        {(login || (s.keys && (!folds || more))) && !caps.secureSecrets && <label className="check"><input type="checkbox" disabled={busy} checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Remember in this browser. It is stored without encryption, so skip this on a shared computer.</label>}
        {s.many && <Row title="Name" hint="Shown on widgets and signals."><input aria-label="Name" disabled={busy} maxLength={40} placeholder={s.name} value={name} onChange={(e) => setName(e.target.value)} /></Row>}
        {school && <p className="fine">Your school's own sign-in page opens in a window. Pharos never sees your password.</p>}
        {folds && <details className="advanced" open={more} onToggle={(e) => setMore(e.currentTarget.open)}><summary>Other ways to connect</summary>
          {app && <p className="fine"><button type="button" className="link" disabled={busy} onClick={() => { setMine(!mine); setSaid(null); setKeys({}); setSet((x) => ({ ...x, client: mine ? app.client : '' })) }}>{mine ? `Use the simple sign-in with ${app.name}` : 'Use an app registration of my own'}</button></p>}
          {login && !easy && <>{google ? <><ol className="guide">{steps.map((x, i) => <li key={i}>{x.text}{x.url && <> <button type="button" className="link" onClick={() => platform.openUrl(x.url!)}>Open <ArrowUpRight size={12} aria-hidden /></button></>}</li>)}</ol>{redirect && <Row title="Redirect URI" wide><input readOnly aria-label="Redirect URI" value={redirect} onFocus={(e) => e.currentTarget.select()} /><Button onClick={copy}>Copy</Button></Row>}</> : guide && <Guide guide={guide} />}{clientBox}{google && caps.desktop && <Row title="Client secret" hint="Optional. If Google requires it, Pharos keeps it with this sign-in." wide><input type="password" aria-label="Client secret" autoComplete="off" spellCheck={false} disabled={busy} value={keys.secret ?? ''} onChange={(e) => { setSaid(null); setKeys({ secret: e.target.value }) }} /></Row>}</>}
          {s.id === 'canvas' && caps.desktop && <p className="fine"><button type="button" className="link" disabled={busy} onClick={() => { setToken(!token); setSaid(null); setKeys({}) }}>{token ? 'Sign in at your school instead' : 'Use an access token instead'}</button></p>}
          {!login && !school && guide && <Guide guide={guide} />}
          {way && <Field o={s.fields[way.field]!} v={set[way.field]!} set={(v) => { setSaid(null); setSet((x) => ({ ...x, [way.field]: v === undefined ? s.fields[way.field]!.first : fit(s.fields[way.field]!, v) })) }} />}
          {!login && !school && keyBoxes}
          {!easy && !school && guide && <Wrong guide={guide} />}
        </details>}
        <button type="submit" hidden />
      </form>}
      {works && login?.web === 'token' && (!caps.desktop || easy) && <p className="fine">Google signs you out after about an hour{caps.desktop ? '. To stay signed in, use an app registration of your own.' : ', even if you choose to remember this sign-in.'}</p>}
      {works && s.note && <p className="fine">{s.note}</p>}
      {picker && <fieldset className="calendar-list" ref={listBox}><legend>Choose up to 10 calendars</legend>
        {picker.limited && <p>Only the first 10 pages of calendars are shown.</p>}
        {picker.choices.map((c) => <label className="check" key={c.id}><input type="checkbox" checked={picker.ids.includes(c.id)} onChange={(e) => pick({ ...picker, ids: e.target.checked ? [...picker.ids, c.id] : picker.ids.filter((id) => id !== c.id) })} />{c.name}</label>)}
        {picker.ids.join('\n').length > 2000 && <p>These calendar addresses are too long to save together. Choose fewer.</p>}
      </fieldset>}
      <div ref={feedback} aria-live="assertive">{said && <p className={cx('link-state', !said.ok && 'bad')}>{said.text}</p>}</div>
      {works && !isDemo && missing.length > 0 && (!hub || more) && <p className="fine">Still needed: {missing.map((m) => (way && m === s.fields[way.field]?.name ? way.label : m)).join(', ')}.</p>}
    </Dialog>
  )
}
