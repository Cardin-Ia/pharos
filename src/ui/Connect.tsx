import { ArrowUpRight, Plus, RefreshCw, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SOURCES } from '../connect'
import type { Link, Source } from '../connect/types'
import { fit, valuesOf } from '../core/options'
import { trial } from '../connect/gate'
import { connect, disconnect, dropKeys, keepKeys, loadLink, tryLink } from '../engine/links'
import { caps, platform } from '../platform'
import { isDemo } from '../platform/storage'
import { linkSet, nameOf, NOTHING, useBrought, useLinks } from '../store/links'
import { uid } from '../store/persist'
import { confirmBox, toast, ui, useUi } from '../store/ui'
import { Icon } from './Icon'
import { Button, cx, DesktopBadge, Dialog, Row, Switch, useNow } from './kit'
import { Field } from './WidgetOptions'

const inBrowser = (s: Source) => s.web === true || caps.desktop
const ago = (t: number, now: number) => { const m = Math.floor((now - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : new Date(t).toLocaleDateString() }

/** What is connected, each with how it is doing. */
function Mine({ l, now }: { l: Link; now: number }) {
  const s = SOURCES[l.source]
  const f = useBrought((x) => x[l.id] ?? NOTHING)
  const put = useLinks((x) => x.put)
  useEffect(() => { if (l.on) void loadLink(l.id) }, [l.id, l.on])
  if (!s) return null
  const state = !l.on ? (l.keys.length || !Object.values(s.keys ?? {}).some((k) => !k.optional) ? 'Switched off' : 'Came from a file. Open it to finish connecting.') : f.error ? f.error : f.okAt ? `${s.found(f.data)}, ${ago(f.okAt, now)}${f.note ? `. ${f.note}` : ''}` : f.busy ? 'Loading' : 'Not loaded yet'
  return (
    <li className={cx('link-row', l.on && f.error && 'bad')}>
      <button type="button" className="link-open" aria-label={`Open ${nameOf(l)}`} onClick={() => ui({ connect: { source: l.source, link: l.id } })}><span className="glyph" aria-hidden><Icon name={s.icon} size={18} /></span><span><b>{nameOf(l)}</b><small aria-live="polite">{state}</small></span></button>
      <Switch label={`${nameOf(l)} on`} on={l.on} set={(on) => { if (on && !l.on && Object.entries(s.keys ?? {}).some(([k, x]) => !x.optional && !l.keys.includes(k))) ui({ connect: { source: l.source, link: l.id } }); else put({ ...l, on }) }} />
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
            return <li key={s.id}><button type="button" onClick={() => ui({ connect: { source: s.id } })}><Icon name={s.icon} size={18} /><span><b>{s.name}{!inBrowser(s) && <DesktopBadge />}</b><small>{s.about}</small></span>{has && !s.many ? <small className="ok">Connected</small> : <Plus size={15} aria-hidden />}</button></li>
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
  const [set, setSet] = useState(() => (old ? linkSet(old) : valuesOf(s.fields)))
  const [name, setName] = useState(old?.name ?? '')
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const now = useNow(30e3)
  const f = useBrought((x) => x[id] ?? NOTHING)
  const kept = useRef<string[]>(old?.keys ?? [])
  const works = inBrowser(s)
  const close = () => ui({ connect: null })
  /** Closed or disconnected while a test was still running. Its answer changes nothing then. */
  const gone = useRef(false)
  useEffect(() => { gone.current = false; return () => { gone.current = true } }, [])
  const typed = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.trim()] as const).filter(([, v]) => v))
  const missing = [...(s.needs ?? []).filter((k) => !String(set[k] ?? '').trim()).map((k) => s.fields[k]!.name), ...Object.entries(s.keys ?? {}).filter(([k, x]) => !x.optional && !typed[k] && !kept.current.includes(k)).map(([, x]) => x.name)]
  const make = (): Link => ({ id, source: s.id, set, keys: [...new Set([...kept.current, ...Object.keys(typed)])], on: true, added: old?.added ?? Date.now(), ...(name.trim() && { name: name.trim() }) })
  /** Tries it for real. Only what worked is kept, unless the person wants it anyway. */
  const go = async (anyway = false) => {
    setBusy(true); setSaid(null)
    const l = make()
    const names = Object.keys(typed)
    const stop = (text: string) => { setSaid({ ok: false, text }); setBusy(false) }
    // The new key is tried under another name. The one that works stays until the new one does too.
    const wrong = names.length ? await keepKeys(l, typed, false, trial(id)) : null
    const r = wrong ? null : await tryLink(l)
    if (names.length) await dropKeys(trial(id), names)
    if (gone.current) return
    if (!r) return stop(wrong!)
    if (!r.ok && !anyway) return stop(r.error)
    const unsaved = names.length ? await keepKeys(l, typed, keep) : null
    if (gone.current) { if (!useLinks.getState().links.some((x) => x.id === id)) void dropKeys(id, names); return }
    if (unsaved) return stop(unsaved)
    setBusy(false)
    kept.current = l.keys
    connect(l, r.ok ? r.data : undefined)
    toast(r.ok ? `${nameOf(l)} is connected. ${r.found}.` : `${nameOf(l)} is saved. Pharos keeps trying.`, r.ok ? 'good' : 'info')
    close()
  }
  const leave = close
  const cut = async () => {
    if (!(await confirmBox({ title: `Disconnect ${name || s.name}?`, body: 'Its key is deleted from this device, and its widgets are empty until you connect it again.', yes: 'Disconnect', danger: true }))) return
    gone.current = true
    await disconnect(id); toast(`${name || s.name} is disconnected.`); close()
  }
  return (
    <Dialog open onClose={leave} title={old ? nameOf(old) : `Connect ${s.name}`} className="drawer connect" footer={works && !isDemo ? <>{old && <Button tone="danger" onClick={() => void cut()}>Disconnect</Button>}<span className="grow" />
      {said && !said.ok && <Button disabled={busy} onClick={() => void go(true)}>Save anyway</Button>}<Button tone="main" disabled={busy || missing.length > 0} onClick={() => void go()}>{busy ? 'Testing' : old ? 'Test and save' : 'Test and connect'}</Button></> : undefined}>
      <p>{s.about}</p>
      {old && <p className={cx('link-state', f.error && 'bad')}>{f.error ? <>{f.error} {f.okAt > 0 && `Last worked ${ago(f.okAt, now)}.`}</> : f.okAt ? <>{s.found(f.data)}. Last checked {ago(f.okAt, now)}. {f.note}</> : 'Not loaded yet.'} <button type="button" className="link" disabled={f.busy} onClick={() => void loadLink(id, true)}><RefreshCw size={12} aria-hidden /> Check now</button></p>}
      {isDemo && <p className="demo-note">The demo shows made-up data. Leave it to connect your own.</p>}
      {s.web !== true && !caps.desktop && <div className="cannot"><b>Not in a browser</b><p>{s.web}</p></div>}
      {works && !isDemo && <form onSubmit={(e) => { e.preventDefault(); if (!busy && !missing.length) void go() }}>
        {s.steps.length > 0 && <ol className="guide">{s.steps.map((x, i) => <li key={i}>{x.text}{x.url && <> <button type="button" className="link" onClick={() => platform.openUrl(x.url!)}>Open <ArrowUpRight size={12} aria-hidden /></button></>}</li>)}</ol>}
        {Object.entries(s.fields).map(([k, o]) => <Field key={k} o={o} v={set[k]!} set={(v) => { setSaid(null); setSet((x) => ({ ...x, [k]: v === undefined ? o.first : fit(o, v) })) }} />)}
        {Object.entries(s.keys ?? {}).map(([k, x]) => <Row key={k} title={<>{x.name}{x.optional && <small className="quiet"> optional</small>}</>} hint={x.hint} wide><input type="password" autoComplete="off" spellCheck={false} aria-label={x.name} placeholder={kept.current.includes(k) ? 'Saved. Type here to replace it.' : x.placeholder} value={keys[k] ?? ''} onChange={(e) => { setSaid(null); setKeys((y) => ({ ...y, [k]: e.target.value })) }} /></Row>)}
        {s.keys && !caps.secureSecrets && <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Remember in this browser. It is stored without encryption, so skip this on a shared computer.</label>}
        {s.many && <Row title="Name" hint="Shown on widgets and signals."><input aria-label="Name" maxLength={40} placeholder={s.name} value={name} onChange={(e) => setName(e.target.value)} /></Row>}
        <button type="submit" hidden />
      </form>}
      {works && s.note && <p className="fine">{s.note}</p>}
      <div aria-live="assertive">{said && <p className={cx('link-state', !said.ok && 'bad')}>{said.text}</p>}</div>
      {works && !isDemo && missing.length > 0 && <p className="fine">Still needed: {missing.join(', ')}.</p>}
    </Dialog>
  )
}
