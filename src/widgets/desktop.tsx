import './desktop.css'
import { ArrowDown, ArrowUp, ArrowUpRight, Copy, FolderInput, HardDrive, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFeed } from '../engine/feeds'
import { platform } from '../platform'
import { isDemo } from '../platform/storage'
import type { AppDay, BlueThing, Clip, DesktopSettings, Download, Drive, Gpu, Local, LocalServer, Result } from '../platform/types'
import { confirmBox, toast } from '../store/ui'
import { ago, Button, bytes, cx, DesktopBadge, Empty, IconButton, useNow } from '../ui/kit'
import { servers as options } from './desktop-list'
import { useMine } from './options'

const NO = 'This computer did not answer.'
const accessNames = { clipboardAccess: 'Clipboard', fileWatching: 'File watching', windowInfo: 'Window info' }

/** Stop polling when permission is withdrawn. Ignore answers from before the change. */
function useAsk<T>(ask: ((l: Local) => Promise<Result<T>>) | undefined, every: number, requires?: keyof typeof accessNames) {
  const [is, set] = useState<Result<T> | null>(null)
  const revision = useRef(0)
  const allowed = useRef(!requires)
  const job = useRef(ask)
  job.current = ask
  const look = useCallback(async () => {
    const l = platform.local
    if (!l || isDemo || !job.current || !allowed.current) return
    const turn = ++revision.current
    const result = await job.current(l).catch((): Result<T> => ({ ok: false, error: NO }))
    if (turn === revision.current) set(result)
  }, [])
  useEffect(() => {
    if (!platform.local || isDemo || (requires && platform.role !== 'main')) return
    let timer = 0, generation = 0
    const start = (access?: DesktopSettings) => {
      const turn = ++generation
      clearTimeout(timer)
      revision.current++
      if (requires) set(null)
      allowed.current = !requires || !!access?.[requires]
      if (requires && !allowed.current) {
        set({ ok: false, error: `${accessNames[requires]} is off. Turn it on in Settings under Desktop.` })
        return
      }
      const go = async () => {
        if (!document.hidden) await look()
        if (turn === generation) timer = window.setTimeout(go, every)
      }
      void go()
    }
    const off = requires ? platform.on('permissions', start) : undefined
    if (requires) void platform.settings.get().then(s => { if (!generation && s) start(s) })
    else start()
    return () => { generation++; revision.current++; clearTimeout(timer); off?.() }
  }, [every, look, requires])
  return [is, look] as const
}

/** The same words everywhere for a browser, the demo, a small window and a computer that does not answer. */
function Gate<T>({ title, why, own, is, children }: { title: string; why: string; own?: boolean; is?: Result<T> | null; children: (data: T) => ReactNode }) {
  if (isDemo) return <Empty title={title} action={<DesktopBadge />}>The demo has nothing to show here, since these are figures of a real computer.</Empty>
  if (!platform.local) return <Empty title={title} action={<DesktopBadge />}>{why}</Empty>
  if (own && platform.role !== 'main') return <Empty title={title} action={<Button small onClick={() => platform.win('show')}>Open Pharos</Button>}>This one works in the main window.</Empty>
  if (is === undefined) return <>{children(null as T)}</>
  if (!is) return <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>
  return is.ok ? <>{children(is.data)}</> : <Empty title="No data right now">{is.error}</Empty>
}

/** Something that is off until the person says so, here and nowhere else. */
function useOwn(key: 'clips' | 'appTime') {
  const set = async (on: boolean) => {
    const r = await platform.settings.set({ [key]: on } as Partial<DesktopSettings>)
    if (!r.ok) toast(r.error, 'bad')
  }
  return set
}

export function Clips() {
  const [is, look] = useAsk(async (l) => ({ ok: true as const, data: await l.clips() }), 1500, 'clipboardAccess')
  const turn = useOwn('clips')
  const now = useNow(30e3)
  const act = async (what: 'copy' | 'drop' | 'clear', c?: Clip) => { await platform.local!.clip(what, c?.id); if (what === 'copy') toast('Copied', 'good'); await look() }
  return (
    <Gate title="Clipboard history" why="A browser cannot see what you copy in other apps." own is={is}>
      {(d) => !d.on ? <Empty title="Off" action={<Button small tone="main" onClick={() => void turn(true).then(look)}>Switch it on</Button>}>Keeps the last 30 texts you copy, in memory until Pharos closes. What password managers mark as secret and what looks like a password stays out.</Empty> : (
        <div className="desk">
          {d.list.length ? <ul className="desk-list">{d.list.map((c) => <li key={c.id}><button type="button" className="desk-text" title="Copy it again" onClick={() => void act('copy', c)}><span>{c.text.trim().slice(0, 300)}</span><small>{ago(c.at, now)}</small></button><IconButton label="Copy it again" onClick={() => void act('copy', c)}><Copy size={14} /></IconButton><IconButton label="Forget it" onClick={() => void act('drop', c)}><X size={14} /></IconButton></li>)}</ul> : <p className="quiet">Nothing copied since it was switched on.</p>}
          <footer className="desk-foot"><small>{d.skipped > 0 ? `${d.skipped} left out as private` : 'In memory only'}</small><span className="grow" />{d.list.length > 0 && <Button small onClick={() => void act('clear')}>Clear</Button>}<Button small onClick={() => void turn(false).then(look)}>Switch off</Button></footer>
        </div>
      )}
    </Gate>
  )
}

/** Ten seconds each, for an hour. It lasts until Pharos closes, and there is a gap where nobody looked. */
const STEP = 10e3
const SPAN = 3600e3
const speeds: { at: number; down: number; up: number; n: number }[] = []
function note(net: { down: number; up: number }, now: number) {
  const at = now - (now % STEP)
  const last = speeds.at(-1)
  if (last?.at === at) { last.down += net.down; last.up += net.up; last.n++ } else speeds.push({ at, ...net, n: 1 })
  while (speeds.length && speeds[0]!.at < now - SPAN) speeds.shift()
}
const speed = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} MB/s` : `${Math.round(n / 1e3)} KB/s`)
/** A line that stops where nothing was measured. */
export const trace = (all: { at: number; v: number }[], from: number, span: number, top: number, step = STEP) =>
  all.map((p, i) => `${i && p.at - all[i - 1]!.at <= step * 2.5 ? 'L' : 'M'}${(Math.max(0, (p.at - from) / span) * 100).toFixed(2)},${(39 - Math.min(1, p.v / top) * 38).toFixed(2)}`).join('')

export function NetSpeed() {
  const feed = useFeed('stats')
  const net = feed.data?.net
  const seen = useRef(0)
  if (net && feed.okAt !== seen.current) { seen.current = feed.okAt; note(net, feed.okAt) }
  const now = feed.okAt || Date.now()
  const span = Math.min(SPAN, Math.max(120e3, now - (speeds[0]?.at ?? now)))
  const [down, up] = (['down', 'up'] as const).map((k) => speeds.map((s) => ({ at: s.at, v: s[k] / s.n })))
  const top = Math.max(1e5, ...down!.map((x) => x.v), ...up!.map((x) => x.v))
  return (
    <Gate title="Network speed" why="A browser cannot see your computer's traffic.">
      {() => !net ? <Empty title="No data yet">{feed.error ?? 'The first figures take a few seconds.'}</Empty> : (
        <div className="desk net">
          <div className="desk-pair"><span data-n="0"><ArrowDown size={15} aria-hidden /><b>{speed(net.down)}</b><small>down</small></span><span data-n="1"><ArrowUp size={15} aria-hidden /><b>{speed(net.up)}</b><small>up</small></span></div>
          <svg className="desk-chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`Network over the last ${Math.max(1, Math.round(span / 60e3))} minutes, at most ${speed(top)}`}>
            {[down!, up!].map((v, i) => <path key={i} data-n={i} d={trace(v, now - span, span, top)} vectorEffect="non-scaling-stroke" />)}
          </svg>
          <footer className="desk-foot"><small>Last {Math.max(1, Math.round(span / 60e3))} min, top {speed(top)}</small></footer>
        </div>
      )}
    </Gate>
  )
}

export function Drives() {
  const [is] = useAsk((l) => l.drives(), 60e3)
  return (
    <Gate<Drive[]> title="Storage" why="A browser cannot see your drives." is={is}>
      {(all) => !all.length ? <Empty title="No drives found" /> : (
        <ul className="desk-meters">{all.map((d) => {
          const full = d.used / d.total
          return <li key={d.id}><p><HardDrive size={15} aria-hidden /><b>{d.name}</b>{d.name !== d.id && <small>{d.id}</small>}<span>{bytes(d.total - d.used)} free</span></p><span className={cx('meter', full > 0.94 && 'bad')} role="img" aria-label={`${Math.round(full * 100)}% of ${bytes(d.total)} is used`}><i style={{ width: `${full * 100}%` }} /></span></li>
        })}</ul>
      )}
    </Gate>
  )
}

export function Graphics() {
  const [is] = useAsk((l) => l.gpu(), 4000)
  return (
    <Gate<Gpu[]> title="Graphics card" why="A browser cannot see how busy your graphics card is." is={is}>
      {(all) => !all.length ? <Empty title="No figures">Your graphics card or its driver does not tell other programs how busy it is.</Empty> : (
        <ul className="desk-meters">{all.map((g, i) => (
          <li key={i}><p><b className="desk-big">{g.busy === null ? 'No figure' : `${Math.round(g.busy * 100)}%`}</b><span>{g.heat !== undefined && `${g.heat} °C`}</span></p>
            {g.busy !== null && <span className="meter" role="img" aria-label={`${Math.round(g.busy * 100)}% busy`}><i style={{ width: `${g.busy * 100}%` }} /></span>}
            <small>{g.name}{g.memTotal ? `, ${bytes(g.memUsed ?? 0)} of ${bytes(g.memTotal)} memory` : ''}</small></li>
        ))}</ul>
      )}
    </Gate>
  )
}

const length = (ms: number) => { const m = Math.round(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : 'under a minute' }
/** How long each app was in front that day, the longest first. */
export const byApp = (d: AppDay | undefined) => {
  const sum = new Map<string, number>()
  for (const s of d?.spans ?? []) sum.set(s.app, (sum.get(s.app) ?? 0) + s.to - s.from)
  return [...sum].map(([app, ms]) => ({ app, ms })).sort((a, b) => b.ms - a.ms)
}
export function AppTime() {
  const [is, look] = useAsk(async (l) => ({ ok: true as const, data: await l.appTime() }), 20e3, 'windowInfo')
  const turn = useOwn('appTime')
  const [back, setBack] = useState(0)
  const days = is?.ok ? is.data.days : []
  const day = days.at(-1 - back)
  const rows = useMemo(() => byApp(day), [day])
  const total = rows.reduce((a, r) => a + r.ms, 0)
  const [from, to] = [day?.spans[0]?.from ?? 0, day?.spans.at(-1)?.to ?? 1]
  const color = (app: string) => { const i = rows.findIndex((r) => r.app === app); return i < 6 ? `var(--viz-${i + 1})` : 'var(--dim)' }
  const wipe = async () => { if (await confirmBox({ title: 'Forget all app time?', body: 'The file with it is deleted from this computer.', yes: 'Forget it', danger: true })) { await platform.local!.clearAppTime(); setBack(0); await look() } }
  if (platform.os === 'linux') return <Empty title="App time">Linux has no common way to ask which app is in front, so this works on Windows and Mac.</Empty>
  return (
    <Gate title="App time" why="A browser cannot see which other apps you use." own is={is}>
      {(d) => !d.on && !days.length ? <Empty title="Off" action={<Button small tone="main" onClick={() => void turn(true).then(look)}>Switch it on</Button>}>Counts how long each app is in front. Only the names of apps, only in a file on this computer, and gone after two weeks. Never titles or addresses.</Empty> : (
        <div className="desk">
          <div className="desk-pair"><span><b>{length(total)}</b><small>{back ? day?.day : 'today, while you were here'}</small></span>{days.length > 1 && <span className="btn-line"><Button small disabled={back >= days.length - 1} onClick={() => setBack(back + 1)}>Earlier</Button><Button small disabled={!back} onClick={() => setBack(back - 1)}>Later</Button></span>}</div>
          {day && <div className="desk-line" role="img" aria-label={`Your day, mostly ${rows.slice(0, 3).map((r) => r.app).join(', ')}`}>{day.spans.map((s, i) => <i key={i} title={`${s.app}, ${length(s.to - s.from)}`} style={{ left: `${((s.from - from) / (to - from || 1)) * 100}%`, width: `${Math.max(0.3, ((s.to - s.from) / (to - from || 1)) * 100)}%`, background: color(s.app) }} />)}</div>}
          {rows.length ? <ul className="desk-rows">{rows.slice(0, 10).map((r) => <li key={r.app}><i style={{ background: color(r.app) }} aria-hidden /><span>{r.app}</span><b>{length(r.ms)}</b></li>)}</ul> : <p className="quiet">The first figures come in about a minute.</p>}
          <footer className="desk-foot"><small>{d.on ? 'Only on this computer' : 'Switched off'}</small><span className="grow" />{days.length > 0 && <Button small onClick={() => void wipe()}>Forget</Button>}<Button small onClick={() => void turn(!d.on).then(look)}>{d.on ? 'Switch off' : 'Switch on'}</Button></footer>
        </div>
      )}
    </Gate>
  )
}

export function Suggestions() {
  const [is, look] = useAsk(platform.role === 'main' ? l => l.suggestions() : undefined, 15e3, 'fileWatching')
  const [busy, setBusy] = useState(false)
  const open = async (id: string) => {
    setBusy(true)
    const result = await platform.local!.useSuggestion(id).catch(() => ({ ok: false as const, error: NO }))
    if (!result.ok) toast(result.error, 'bad')
    await look()
    setBusy(false)
  }
  return <Gate title="File suggestions" why="The desktop app can suggest files on this computer." own is={is}>
    {rows => <div className="desk">
      {rows.length ? <ul className="desk-list">{rows.map(row => <li key={row.id}>
        <div className="desk-text"><span title={row.name}>{row.name}</span><small>{row.reason}</small></div>
        <Button small disabled={busy} onClick={() => void open(row.id)}>{row.action}</Button>
      </li>)}</ul> : <p className="quiet">Download a file or open a file or folder through Pharos to see suggestions here.</p>}
      <footer className="desk-foot"><small>Only on this computer. Open counts reset when Pharos closes. Copied paths need Clipboard history.</small>
        <Button small disabled={busy} onClick={() => void look()}>Refresh</Button>
      </footer>
    </div>}
  </Gate>
}

export function Downloads() {
  const [is, look] = useAsk((l) => l.downloads(), 15e3, 'fileWatching')
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const files: Download[] = is?.ok ? is.data.files : []
  const known = files.filter((f) => f.to)
  const chosen = known.filter((f) => !skip.has(f.to!))
  const kinds = [...new Set(known.map((f) => f.to!))].map((to) => ({ to, all: known.filter((f) => f.to === to) })).sort((a, b) => b.all.length - a.all.length)
  const run = async (job: () => Promise<Result<number>>, done: (n: number) => string) => {
    setBusy(true)
    const r = await job().catch((): Result<number> => ({ ok: false, error: NO }))
    setBusy(false)
    if (r.ok) toast(`${done(r.data)}${r.note ? ` ${r.note}` : ''}`, 'good'); else if (r.error) toast(r.error, 'bad')
    await look()
  }
  const files_ = (n: number) => `${n} file${n === 1 ? '' : 's'}`
  return (
    <Gate title="Downloads" why="A browser cannot see your Downloads folder." own is={is}>
      {(d) => (
        <div className="desk">
          <div className="desk-pair"><span><b>{files.length}</b><small>loose file{files.length === 1 ? '' : 's'}, {bytes(files.reduce((a, f) => a + f.size, 0))}</small></span></div>
          {kinds.length > 0 ? <ul className="desk-kinds">{kinds.map(({ to, all }) => <li key={to}><label className="check"><input type="checkbox" checked={!skip.has(to)} onChange={() => setSkip((s) => { const n = new Set(s); if (!n.delete(to)) n.add(to); return n })} /><span><b>{to}</b><small title={all.map((f) => f.name).join('\n')}>{all.slice(0, 3).map((f) => f.name).join(', ')}{all.length > 3 && ` and ${all.length - 3} more`}</small></span></label><b>{all.length}</b></li>)}</ul> : <p className="quiet">{files.length ? 'Pharos does not know where these belong.' : 'All tidy.'}</p>}
          <footer className="desk-foot">{d.undo > 0 && <Button small disabled={busy} onClick={() => void run(() => platform.local!.undoDownloads(), (n) => `${files_(n)} back where they were.`)}><Undo2 size={14} /> Undo</Button>}<span className="grow" />{chosen.length > 0 && <Button small tone="main" disabled={busy} onClick={() => void run(() => platform.local!.tidyDownloads(chosen.map((f) => f.name)), (n) => `${files_(n)} moved.`)}><FolderInput size={14} /> Sort {files_(chosen.length)}</Button>}</footer>
        </div>
      )}
    </Gate>
  )
}

const BUILDING = /^(node|deno|bun|python[\d.]*|ruby|java|javaw|php|php-fpm|go|dotnet|cargo|beam\.smp|erl|nginx|httpd|apache2?|caddy|vite|next|webpack|docker|com\.docker.*|dockerd|wslrelay|postgres|mysqld|redis-server|mongod|ollama|uvicorn|gunicorn|jupyter.*|hugo|rails|puma)/i
/** Linux does not say which program it is, so there the ports people use for this count. */
export const building = (s: LocalServer) => (s.app ? BUILDING.test(s.app) : /^(3\d{3}|4[02]00|4321|5000|5173|5174|5500|6006|7860|8\d{3}|9000|11434)$/.test(String(s.port)))
/** Those speak their own language, and a browser shows nothing there. */
const DATA = new Set([5432, 3306, 6379, 27017, 33060])
export function Servers() {
  const { all } = useMine(options)
  const [is] = useAsk((l) => l.servers(), 6000)
  return (
    <Gate<LocalServer[]> title="Local servers" why="A browser cannot see what is listening on your computer." is={is}>
      {(list) => { const rows = list.filter((s) => all || building(s)); return rows.length ? (
        <ul className="desk-list">{rows.map((s) => <li key={s.port}><span className="desk-port">{s.port}</span><span className="desk-text"><span>{s.app || 'A program'}</span><small>{s.open ? 'Others on your network can reach it' : 'Only this computer'}</small></span>{!DATA.has(s.port) && <Button small onClick={() => platform.openUrl(`http://localhost:${s.port}/`)}>Open <ArrowUpRight size={13} aria-hidden /></Button>}</li>)}</ul>
      ) : <Empty title="Nothing is running">{list.length ? `${list.length} other program${list.length === 1 ? ' is' : 's are'} listening. The settings of this widget show them.` : 'Start a dev server and it shows up here.'}</Empty> }}
    </Gate>
  )
}

const PART = { '': '', left: 'Left', right: 'Right', case: 'Case' }
export function Batteries() {
  const [is] = useAsk((l) => l.blue(), 180e3)
  return (
    <Gate<BlueThing[]> title="Batteries" why="A browser cannot see the batteries of your other devices." is={is}>
      {(all) => !all.length ? <Empty title="No batteries">Nothing connected tells this computer how full it is. Many devices do not.</Empty> : (
        <ul className="desk-meters">{all.map((t) => <li key={t.name}><p><b>{t.name}</b></p>{t.parts.map((p) => <span key={p.part} className="desk-cell">{p.part && <small>{PART[p.part]}</small>}<span className={cx('meter', p.level < 0.15 && 'bad')} role="img" aria-label={`${PART[p.part]} ${Math.round(p.level * 100)}%`}><i style={{ width: `${p.level * 100}%` }} /></span><small>{Math.round(p.level * 100)}%</small></span>)}</li>)}</ul>
      )}
    </Gate>
  )
}
