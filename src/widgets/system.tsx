import { ArrowDown, ArrowUp, BatteryCharging, BatteryMedium, Cpu, HardDrive, MemoryStick, Network } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFeed } from '../engine/feeds'
import { caps, platform } from '../platform'
import type { Result, Running, Stats } from '../platform/types'
import { isDemo } from '../platform/storage'
import { useLive } from '../store/live'
import { Button, bytes, cx, Radios } from '../ui/kit'
import { useOptions } from './options'
import { FeedView } from './parts'

type Id = 'cpu' | 'mem' | 'net' | 'disk' | 'battery'
interface Power { level: number; charging: boolean; left: number | null }
type Manager = EventTarget & { level: number; charging: boolean; chargingTime: number; dischargingTime: number }

/** Asked of the browser engine, which knows it on every system. A computer without a battery says it is full and charging for good. */
function useBattery(): Power | null {
  const [is, set] = useState<Power | null>(null)
  useEffect(() => {
    let b: Manager | null = null
    let gone = false
    const names = ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange']
    const look = () => {
      if (!b) return
      const left = b.charging ? b.chargingTime : b.dischargingTime
      set(b.charging && b.level === 1 && b.chargingTime === 0 ? null : { level: b.level, charging: b.charging, left: Number.isFinite(left) && left > 0 ? left : null })
    }
    void (navigator as { getBattery?: () => Promise<Manager> }).getBattery?.().then((m) => { if (gone) return; b = m; look(); names.forEach((n) => m.addEventListener(n, look)) }).catch(() => {})
    return () => { gone = true; names.forEach((n) => b?.removeEventListener(n, look)) }
  }, [])
  return isDemo ? { level: 0.72, charging: false, left: 3.4 * 3600 } : is
}

const percent = (v: number) => `${Math.round(v * 100)}%`
const speed = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} MB/s` : `${Math.round(n / 1e3)} KB/s`)
const span = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`)
const lately = (v: number[]) => (v.length > 45 ? 'two minutes' : v.length > 22 ? 'minute' : 'few seconds')
const up = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : s >= 3600 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 60)} min`)
/** Two minutes across, or what there is of them once there are 30 seconds. */
const across = (v: number[], i: number) => { const n = Math.max(15, v.length) - 1; return ((n + 1 - v.length + i) / n) * 100 }
const path = (v: number[], top: number) => v.map((y, i) => `${i ? 'L' : 'M'}${across(v, i)},${29 - Math.min(1, y / top) * 28}`).join('')

function Chart({ lines, top = 1, label }: { lines: number[][]; top?: number; label: string }) {
  return (
    <svg className="sys-chart" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={label}>
      {lines.map((v, i) => v.length > 1 && <g key={i} data-n={i}>{!i && <path className="area" d={`${path(v, top)}L100,30L${across(v, 0)},30Z`} />}<path className="line" d={path(v, top)} vectorEffect="non-scaling-stroke" /></g>)}
    </svg>
  )
}

const DEMO: Running[] = [{ name: 'Browser', cpu: 0.11, mem: 2.9e9, count: 14 }, { name: 'Editor', cpu: 0.06, mem: 1.4e9, count: 6 }, { name: 'Compiler', cpu: 0.19, mem: 0.6e9, count: 1 }, { name: 'Music', cpu: 0.01, mem: 0.3e9, count: 3 }]
/** Only looked up while it is open and seen, since asking costs something too. */
function Programs({ by }: { by: 'cpu' | 'mem' }) {
  const [is, set] = useState<Result<Running[]> | null>(null)
  const [turn, again] = useState(0)
  useEffect(() => {
    let timer = 0
    let gone = false
    const look = async () => {
      if (!document.hidden) { const r: Result<Running[]> = isDemo ? { ok: true, data: DEMO } : ((await platform.running?.().catch(() => null)) ?? { ok: false, error: 'This computer did not say what is running.' }); if (gone) return; set(r) }
      timer = window.setTimeout(look, 6000)
    }
    void look()
    return () => { gone = true; clearTimeout(timer) }
  }, [turn])
  if (!is) return <p className="fine" role="status">Looking at what is running</p>
  if (!is.ok) return <p className="fine">{is.error} <button type="button" className="link" onClick={() => again(turn + 1)}>Try again</button></p>
  const rows = is.data.toSorted((a, b) => b[by] - a[by]).slice(0, 8)
  const top = Math.max(rows[0]?.[by] ?? 0, by === 'cpu' ? 0.05 : 1)
  return (
    <ul className="sys-list" aria-label={by === 'cpu' ? 'Programs by processor' : 'Programs by memory'}>
      {rows.map((r) => <li key={r.name}><span title={r.count > 1 ? `${r.name}, ${r.count} processes` : r.name}>{r.name}</span><i style={{ '--v': r[by] / top } as React.CSSProperties} /><b>{by === 'cpu' ? `${(r.cpu * 100).toFixed(r.cpu < 0.1 ? 1 : 0)}%` : bytes(r.mem)}</b></li>)}
    </ul>
  )
}

function Figures({ s }: { s: Stats }) {
  const o = useOptions('stats')
  const h = useLive((x) => x.history)
  const battery = useBattery()
  const [on, setOn] = useState<Id>(o.first as Id)
  const [open, setOpen] = useState(o.programs)
  useEffect(() => setOn(o.first as Id), [o.first])
  useEffect(() => setOpen(o.programs), [o.programs])
  const free = s.diskTotal - s.diskUsed
  const full = s.diskTotal > 0 && free / s.diskTotal < 0.06
  const top = Math.max(1e5, ...h.down, ...h.up)
  const all = [
    { id: 'cpu', name: 'Processor', icon: Cpu, short: percent(s.cpu), big: percent(s.cpu), more: s.cores?.length ? `${s.cores.length} cores` : '' },
    { id: 'mem', name: 'Memory', icon: MemoryStick, short: percent(s.memUsed / s.memTotal), big: bytes(s.memUsed), more: `of ${bytes(s.memTotal)}` },
    ...(s.net !== undefined ? [{ id: 'net', name: 'Network', icon: Network, short: s.net ? speed(s.net.down) : 'No data', big: s.net ? speed(s.net.down) : 'No data', more: s.net ? `down, ${speed(s.net.up)} up` : 'yet' }] : []),
    { id: 'disk', name: 'Disk', icon: HardDrive, short: bytes(free), big: bytes(free), more: `free of ${bytes(s.diskTotal)}` },
    ...(battery ? [{ id: 'battery', name: 'Battery', icon: battery.charging ? BatteryCharging : BatteryMedium, short: percent(battery.level), big: percent(battery.level), more: battery.charging ? (battery.left ? `charging, full in ${span(battery.left)}` : 'charging') : battery.left ? `about ${span(battery.left)} left` : 'on battery' }] : []),
  ] as { id: Id; name: string; icon: typeof Cpu; short: string; big: string; more: string }[]
  const now = all.find((x) => x.id === on) ?? all[0]!
  const measured = now.id === 'cpu' || now.id === 'mem'
  return (
    <div className={cx('system', open && measured && 'with-list')} data-on={now.id}>
      <div className="sys-head"><b>{now.big}</b><span><strong>{now.name}</strong><small className={cx(now.id === 'disk' && full && 'bad')}>{now.id === 'disk' && full ? `almost full, ${percent(free / s.diskTotal)} free` : now.more}</small></span></div>
      <div className="sys-main">
        {now.id === 'cpu' && <Chart lines={[h.cpu]} label={`Processor over the last ${lately(h.cpu)}, now ${percent(s.cpu)}`} />}
        {now.id === 'mem' && <Chart lines={[h.mem]} label={`Memory over the last ${lately(h.mem)}, now ${percent(s.memUsed / s.memTotal)}`} />}
        {now.id === 'net' && <><Chart lines={[h.down, h.up]} top={top} label={`Network over the last ${lately(h.down)}, at most ${speed(top)}`} /><small className="sys-key"><span data-n="0"><ArrowDown size={11} aria-hidden /> Down</span><span data-n="1"><ArrowUp size={11} aria-hidden /> Up</span><span>Top of the chart {speed(top)}</span></small></>}
        {now.id === 'disk' && <span className={cx('meter wide', full && 'bad')} role="img" aria-label={`${percent(s.diskUsed / s.diskTotal)} of the disk is used`}><i style={{ width: percent(s.diskUsed / s.diskTotal) }} /></span>}
        {now.id === 'battery' && battery && <span className={cx('meter wide', !battery.charging && battery.level < 0.15 && 'bad')} role="img" aria-label={`Battery at ${percent(battery.level)}`}><i style={{ width: percent(battery.level) }} /></span>}
        {now.id === 'cpu' && !!s.cores?.length && s.cores.length <= 32 && <div className="sys-cores" role="img" aria-label={`Busiest core at ${percent(Math.max(...s.cores))}`}>{s.cores.map((c, i) => <i key={i} style={{ '--v': c } as React.CSSProperties} />)}</div>}
      </div>
      {open && measured && <Programs by={now.id as 'cpu' | 'mem'} />}
      <Radios className="sys-tabs" label="Show">
        {all.map(({ id, name, icon: I, short }) => <button key={id} type="button" role="radio" aria-checked={id === now.id} title={name} aria-label={`${name}, ${short}`} onClick={() => setOn(id)}><I size={15} aria-hidden /><span>{short}</span></button>)}
      </Radios>
      <div className="sys-foot"><small>Up {up(s.uptime)}. Pharos uses {(s.self.cpu * 100).toFixed(1)}% and {bytes(s.self.mem)}.</small>{measured && <Button small aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide programs' : 'What is using it?'}</Button>}</div>
    </div>
  )
}

export default function System() {
  const feed = useFeed('stats')
  return (
    <FeedView feed={feed} name="stats" tab="connections" supported={caps.stats || isDemo} connect={{ title: 'System stats', text: '', button: '' }} desktopNote="A browser cannot see your computer's processor or memory.">
      {(s) => <Figures s={s} />}
    </FeedView>
  )
}
