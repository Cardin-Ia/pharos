import { ArrowUpRight, Check, ChevronDown, CircleAlert, Copy, Loader, Plus, RefreshCw, Search, TriangleAlert, Wrench, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Build, BuildData } from '../../../connect/sources/builds'
import type { Snippet } from '../../../core/life'
import { useFeed } from '../../../engine/feeds'
import { useLinked } from '../../../engine/links'
import { platform } from '../../../platform'
import { fresh, put, take, useLife } from '../../../store/life'
import { openSettings, ui } from '../../../store/ui'
import { ago, Button, cx, Empty, IconButton, Segmented, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options as deployOptions } from '../deploys'
import { options as statusOptions } from '../status'
import { copy, Edit, F, Tints } from './bits'
import './life-bits'

/** They all speak the same public format and let any page read it. */
export const SERVICES: Record<string, { name: string; host: string }> = {
  github: { name: 'GitHub', host: 'www.githubstatus.com' }, openai: { name: 'OpenAI', host: 'status.openai.com' }, claude: { name: 'Claude', host: 'status.claude.com' }, vercel: { name: 'Vercel', host: 'www.vercel-status.com' },
  cloudflare: { name: 'Cloudflare', host: 'www.cloudflarestatus.com' }, npm: { name: 'npm', host: 'status.npmjs.org' }, netlify: { name: 'Netlify', host: 'www.netlifystatus.com' }, supabase: { name: 'Supabase', host: 'status.supabase.com' },
  docker: { name: 'Docker', host: 'www.dockerstatus.com' }, discord: { name: 'Discord', host: 'discordstatus.com' }, notion: { name: 'Notion', host: 'www.notion-status.com' }, linear: { name: 'Linear', host: 'linearstatus.com' },
}
type How = 'none' | 'minor' | 'major' | 'critical' | 'maintenance'
export interface Health { how: How; text: string; bad: { name: string; status: string }[]; news: { title: string; url: string; at: number; last: string }[] }
/** Reads the summary of a Statuspage site. Anything else is no answer. */
export function readStatus(j: any): Health {
  if (!j?.status || typeof j.status.indicator !== 'string') throw new Error('It answered with something else.')
  const how = (['none', 'minor', 'major', 'critical', 'maintenance'] as const).find((x) => x === j.status.indicator) ?? 'minor'
  const list = (x: unknown): any[] => (Array.isArray(x) ? x : [])
  const safe = (u: unknown) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : '')
  return {
    how, text: String(j.status.description ?? '').slice(0, 200),
    bad: list(j.components).filter((c) => !c.group && c.status !== 'operational' && c.status !== 'under_maintenance').slice(0, 20).map((c) => ({ name: String(c.name).slice(0, 100), status: String(c.status).replaceAll('_', ' ') })),
    news: list(j.incidents).slice(0, 5).map((i) => ({ title: String(i.name).slice(0, 200), url: safe(i.shortlink), at: Date.parse(i.updated_at) || 0, last: String(i.incident_updates?.[0]?.body ?? '').slice(0, 400) })),
  }
}
interface Asked { at: number; ok?: Health; error?: string }
const asked = new Map<string, Asked>()
const HOW: Record<How, [string, typeof Check]> = { none: ['Up', Check], minor: ['Some trouble', TriangleAlert], major: ['Big trouble', CircleAlert], critical: ['Down', X], maintenance: ['Maintenance', Wrench] }
export function Status() {
  const o = useMine(statusOptions) as Record<string, boolean>
  const now = useNow(30e3)
  const ids = Object.keys(SERVICES).filter((k) => o[k]).join()
  const [, draw] = useState(0)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(async (force: boolean) => {
    if (import.meta.env.MODE === 'mirror') return
    const due = ids.split(',').filter((k) => k && (force || Date.now() - (asked.get(k)?.at ?? 0) > 3 * 60e3))
    if (!due.length) return
    setBusy(true)
    await Promise.all(due.map(async (k) => {
      const at = Date.now()
      try {
        const r = await fetch(`https://${SERVICES[k]!.host}/api/v2/summary.json`, { signal: AbortSignal.timeout(12_000), credentials: 'omit', referrerPolicy: 'no-referrer' })
        if (!r.ok) throw new Error(`It answered ${r.status}.`)
        asked.set(k, { at, ok: readStatus(await r.json()) })
      } catch (e) { asked.set(k, { at, ok: asked.get(k)?.ok, error: e instanceof TypeError || (e as Error).name === 'TimeoutError' ? 'Its status page could not be reached.' : (e as Error).message }) }
      draw((n) => n + 1)
    }))
    setBusy(false)
  }, [ids])
  useEffect(() => { const go = () => { if (!document.hidden) void load(false) }; go(); const t = setInterval(go, 60e3); document.addEventListener('visibilitychange', go); return () => { clearInterval(t); document.removeEventListener('visibilitychange', go) } }, [load])
  const rows = ids.split(',').filter(Boolean).map((k) => ({ k, ...SERVICES[k]!, is: asked.get(k) }))
  const bad = rows.filter((r) => r.is?.ok && r.is.ok.how !== 'none' && !r.is.error)
  const lost = rows.filter((r) => r.is?.error)
  const waiting = rows.some((r) => !r.is)
  if (!rows.length) return <Empty title="Nothing to watch">Switch some services on in the settings of this widget.</Empty>
  return (
    <div className="life stat">
      <header className="l-head"><div className="grow"><h3 aria-live="polite">{waiting ? 'Asking around' : bad.length ? `Trouble at ${bad.map((b) => b.name).join(', ')}` : lost.length === rows.length ? 'No answers' : 'All clear'}</h3>{lost.length > 0 && <small className="quiet">No answer from {lost.map((l) => l.name).join(', ')}.</small>}</div><IconButton label="Ask again" disabled={busy} className={cx(busy && 'spin')} onClick={() => void load(true)}><RefreshCw size={15} /></IconButton></header>
      <ul className="stat-list">{rows.map(({ k, name, host, is }) => { const how = is?.error ? null : is?.ok?.how; const [word, I] = how ? HOW[how] : is ? ['No answer', CircleAlert] as const : ['Asking', Loader] as const; return (
        <li key={k} className={how ?? (is ? 'lost' : 'wait')}><button type="button" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}><i><I size={13} strokeWidth={3} aria-hidden /></i><b className="grow">{name}</b><span>{word}</span><ChevronDown size={14} aria-hidden /></button>
          {open === k && <div className="stat-more"><p>{is?.error ?? is?.ok?.text}</p>{is?.ok?.bad.map((c) => <p key={c.name}><b>{c.name}</b> {c.status}</p>)}{is?.ok?.news.map((n) => <p key={n.title}><b>{n.title}</b> {n.at > 0 && `${ago(n.at, now)} ago. `}{n.last}</p>)}<button type="button" className="link" onClick={() => platform.openUrl(`https://${host}`)}>Open the status page</button></div>}</li>) })}</ul>
    </div>
  )
}

export function Snippets() {
  const list = useLife((s) => s.snippets)
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Snippet | null>(null)
  const [did, setDid] = useState<string | null>(null)
  useEffect(() => { if (!did) return; const t = setTimeout(() => setDid(null), 1400); return () => clearTimeout(t) }, [did])
  const add = () => setForm(fresh({ title: '', text: '', tint: list.length % 6 }))
  const w = q.trim().toLowerCase()
  const shown = list.filter((s) => !w || `${s.title} ${s.text}`.toLowerCase().includes(w))
  const sheet = form && <SnippetForm first={form} old={list.some((x) => x.id === form.id)} close={() => setForm(null)} />
  if (!list.length) return <div className="life"><Empty title="Things you type again and again" action={<Button small onClick={add}><Plus size={14} /> Add a snippet</Button>}>Commands, addresses, a polite answer. One click copies it.</Empty>{sheet}</div>
  return (
    <div className="life snip">
      <div className="l-tools"><label className="l-find"><Search size={14} aria-hidden /><input type="search" aria-label="Find a snippet" placeholder="Find" value={q} onChange={(e) => setQ(e.target.value)} /></label><IconButton label="Add a snippet" onClick={add}><Plus size={16} /></IconButton></div>
      <ul>{shown.map((s) => <li key={s.id} data-tint={s.tint}><button type="button" className="snip-open" onClick={() => setForm(s)} title="Change it"><b>{s.title}</b><code>{s.text}</code></button><button type="button" className={cx('snip-copy', did === s.id && 'did')} aria-label={`Copy ${s.title}`} onClick={() => { void copy(s.text, `Copied ${s.title}`); setDid(s.id) }}>{did === s.id ? <Check size={15} /> : <Copy size={15} />}</button></li>)}{!shown.length && <li className="quiet none">Nothing with that in it.</li>}</ul>
      {sheet}
    </div>
  )
}
function SnippetForm({ first, old, close }: { first: Snippet; old: boolean; close: () => void }) {
  const [s, set] = useState(first)
  return (
    <Edit title={old ? 'Snippet' : 'New snippet'} onClose={close} can={!!s.text.trim()} onSave={() => put('snippets', { ...s, title: s.title.trim() || s.text.trim().split('\n')[0]!.slice(0, 40) })} onDelete={old ? () => take('snippets', s.id) : undefined}>
      <F name="Name" wide><input data-first value={s.title} maxLength={80} placeholder="Undo the last commit" onChange={(e) => set({ ...s, title: e.target.value })} /></F>
      <F name="Text" wide hint="Do not keep passwords here. They would not be locked away."><textarea className="mono" rows={7} maxLength={100_000} value={s.text} onChange={(e) => set({ ...s, text: e.target.value })} /></F>
      <div className="f all"><span>Color</span><Tints value={s.tint} set={(tint) => set({ ...s, tint })} /></div>
    </Edit>
  )
}

const LOOK: Record<Build['state'], [typeof Check, string]> = { ok: [Check, 'worked'], failed: [X, 'failed'], running: [Loader, 'running'], stopped: [CircleAlert, 'stopped'], skipped: [ChevronDown, 'skipped'] }
const took = (ms: number) => (ms < 60e3 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60e3)} min`)
const Runs = ({ list, now }: { list: Build[]; now: number }) => <ul className="runs">{list.map((b) => { const [I, word] = LOOK[b.state]; return <li key={b.id} className={b.state}><button type="button" disabled={!b.url} onClick={() => b.url && platform.openUrl(b.url)}><i><I size={13} strokeWidth={3} aria-hidden /></i><span className="grow"><b>{b.name} {word}</b><small>{[b.repo, b.branch, b.took && took(b.took)].filter(Boolean).join(' · ')}</small>{b.title && <small>{b.title}</small>}</span><time>{ago(b.at, now)}</time></button></li> })}</ul>
const Missing = ({ what, why, go }: { what: string; why: string; go: () => void }) => <div className="gh-miss"><span className="grow"><b>{what}</b><small>{why}</small></span><Button small onClick={go}>Connect</Button></div>
const connect = (source: string) => ui({ connect: { source } })

export function Center() {
  const gh = useFeed('github')
  const builds = useLinked<BuildData>('builds')
  const inbox = useLinked<{ notices: { id: string; title: string; repo: string; reason: string; url: string; at?: number }[] }>('ghnotices')
  const now = useNow(60e3)
  const [tab, setTab] = useState<'you' | 'did' | 'runs'>('you')
  const g = gh.data
  const runs = builds.flatMap((b) => b.feed.data?.builds ?? []).sort((a, b) => b.at - a.at)
  const failed = runs.filter((r) => r.state === 'failed')
  const notes = [...new Map([...inbox.flatMap((x) => x.feed.data?.notices ?? []), ...(g?.notices ?? [])].map((n) => [n.url, n])).values()]
  const knows = inbox.length > 0 || (g && g.unread !== null)
  if (!g && !builds.length && !inbox.length && !gh.busy) return <Empty title="Your GitHub in one place" action={<span className="btn-line"><Button small onClick={() => openSettings('connections')}>Connect GitHub</Button><Button small onClick={() => connect('builds')}>Watch builds</Button></span>}>{gh.error ?? 'What needs you, what you did, and whether the builds are green.'}</Empty>
  const week = g?.days.slice(-7).reduce((a, d) => a + d.count, 0) ?? 0
  const max = Math.max(1, ...(g?.days ?? []).map((d) => d.count))
  const broken = [gh.error, ...builds.map((b) => b.feed.error), ...inbox.map((b) => b.feed.error)].filter(Boolean)
  return (
    <div className="life ghc">
      <div className="ghc-top">
        <button type="button" aria-pressed={tab === 'you'} onClick={() => setTab('you')}><b>{knows ? `${notes.length}${g?.unreadMore ? '+' : ''}` : '?'}</b><small>need you</small></button>
        <button type="button" aria-pressed={tab === 'did'} onClick={() => setTab('did')}><b>{g ? week : '?'}</b><small>this week</small>{g && <span className="ghc-days" aria-hidden>{g.days.slice(-14).map((d) => <i key={d.day} style={{ height: `${8 + (d.count / max) * 92}%` }} />)}</span>}</button>
        <button type="button" aria-pressed={tab === 'runs'} className={cx(failed.length > 0 && 'bad')} onClick={() => setTab('runs')}><b>{builds.length ? failed.length : '?'}</b><small>failing</small></button>
      </div>
      {broken.length > 0 && <p className="stale">{broken[0]}</p>}
      <div className="ghc-body">
        {tab === 'you' && <>{failed.length > 0 && <Runs list={failed} now={now} />}{notes.length > 0 && <ul className="runs">{notes.slice(0, 40).map((n) => <li key={n.id}><button type="button" onClick={() => platform.openUrl(n.url)}><span className="grow"><b>{n.title}</b><small>{n.repo} · {n.reason}</small></span><ArrowUpRight size={14} aria-hidden /></button></li>)}</ul>}
          {knows && !notes.length && !failed.length && <p className="quiet none">Nothing is waiting for you.</p>}
          {!knows && <Missing what="Notifications are not connected" why="Then reviews and mentions show up here." go={() => connect('ghnotices')} />}</>}
        {tab === 'did' && (g ? <ul className="runs">{g.items.slice(0, 40).map((i) => <li key={i.id}><button type="button" onClick={() => platform.openUrl(i.url)}><span className="grow"><b>{i.title}</b><small>{i.repo}</small></span><time>{ago(i.at, now)}</time></button></li>)}{!g.items.length && <li className="quiet none">No recent activity.</li>}</ul> : <Missing what="Your activity is not connected" why="A username is enough for what is public." go={() => openSettings('connections')} />)}
        {tab === 'runs' && (builds.length ? (runs.length ? <Runs list={runs} now={now} /> : <p className="quiet none">No workflow has run yet.</p>) : <Missing what="Builds are not connected" why="Name the repositories to watch." go={() => connect('builds')} />)}
      </div>
    </div>
  )
}

const SHIPS = /deploy|release|publish|pages|production|staging|ship|vercel|netlify/i
export function Deploys() {
  const o = useMine(deployOptions)
  const links = useLinked<BuildData>('builds')
  const now = useNow(15e3)
  const [show, setShow] = useState<'ship' | 'all'>('ship')
  const words = o.only.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean)
  const all = links.flatMap((l) => l.feed.data?.builds ?? []).sort((a, b) => b.at - a.at)
  const ships = all.filter((b) => (words.length ? words.some((w) => b.name.toLowerCase().includes(w)) : SHIPS.test(b.name)))
  if (!links.length) return <Empty title="Watch things go out" action={<Button small onClick={() => connect('builds')}>Connect GitHub builds</Button>}>It follows the deploy and release workflows of the repositories you name. Vercel, Netlify and Cloudflare are not connected themselves.</Empty>
  if (!all.length && links.some((l) => l.feed.busy || !l.feed.at)) return <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>
  const list = show === 'ship' ? ships : all
  const last = ships[0]
  const error = links.find((l) => l.feed.error)?.feed.error
  return (
    <div className="life depl">
      {error && <p className="stale">{error}</p>}
      {last ? <div className={cx('depl-top', last.state)}><span className="depl-lamp" aria-hidden /><div className="grow"><small>{last.repo}, {last.branch}</small><b>{last.state === 'running' ? 'Going out now' : last.state === 'ok' ? 'It is live' : last.state === 'failed' ? 'It did not go out' : `It was ${LOOK[last.state][1]}`}</b><small>{last.title || last.name}, {ago(last.at, now)}{last.at < now - 50e3 && ' ago'}</small></div>{last.url && <IconButton label="Open the run" onClick={() => platform.openUrl(last.url!)}><ArrowUpRight size={16} /></IconButton>}</div>
        : <p className="quiet none">No run looks like a deployment{words.length > 0 && ` named ${words.join(' or ')}`}. The settings of this widget say which names count.</p>}
      <Segmented label="Show" value={show} set={setShow} options={[{ id: 'ship', name: `Deployments ${ships.length}` }, { id: 'all', name: `All runs ${all.length}` }]} />
      <Runs list={list} now={now} />
    </div>
  )
}
