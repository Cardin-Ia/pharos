import { CloudRain, Coffee, Flame, Pause, Play, Waves, Wind, type LucideIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useCalm } from '../../../ui/calm'
import { AMBIENT, ambientFor, ambientOff, ambientOn, setLevels, START, useAmbient, type Ambient as Kind } from '../../../sound/ambient'
import { everyWidget } from '../../../store/contents'
import { useLife } from '../../../store/life'
import { cx, Menu, useNow } from '../../../ui/kit'
import { Keys, Place, Silence, Sleeve, Where } from '../../player'
import { usePlayer } from '../../../engine/player'
import './life-bits'

const ICON: Record<Kind, LucideIcon> = { rain: CloudRain, sea: Waves, wind: Wind, fire: Flame, cafe: Coffee }
const PRESETS: [string, Record<string, number>][] = [['Storm at sea', { rain: 0.65, sea: 0.6, wind: 0.5 }], ['By the fire', { fire: 0.75, rain: 0.35 }], ['Corner table', { cafe: 0.7, rain: 0.25 }], ['Open shore', { sea: 0.7, wind: 0.25 }]]
export function Ambient() {
  const saved = useLife((s) => s.mix)
  const mix = Object.keys(saved).length ? saved : START
  const { on, until } = useAmbient()
  const now = useNow(20e3)
  // It keeps going on another page, but not when the last mixer is taken away.
  useEffect(() => () => { setTimeout(() => { if (!everyWidget().some((w) => w.type === 'ambient')) ambientOff() }, 300) }, [])
  const use = (m: Record<string, number>) => { useLife.setState({ mix: m }); setLevels(m) }
  const same = (m: Record<string, number>) => (Object.keys(AMBIENT) as Kind[]).every((k) => (m[k] ?? 0) === (mix[k] ?? 0))
  return (
    <div className={cx('life amb', on && 'on')}>
      <header className="l-head"><button type="button" className="track-go" aria-label={on ? 'Stop the sounds' : 'Play the sounds'} onClick={() => (on ? ambientOff() : ambientOn(mix))}>{on ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
        <div className="grow"><h3>{PRESETS.find(([, m]) => same(m))?.[0] ?? 'Your own mix'}</h3><small className="quiet">{on ? (until ? `Stops in ${Math.max(1, Math.ceil((until - now) / 60e3))} min` : 'Playing') : 'Quiet'}</small></div>
        <Menu label="Mixes and timer" className="btn small" trigger="Mixes" items={[...PRESETS.map(([n, m]) => ({ key: n, label: n, checked: same(m), run: () => use(m) })), 'line' as const, ...[15, 30, 60].map((n) => ({ key: String(n), label: `Stop after ${n} min`, disabled: !on, run: () => ambientFor(n) })), { label: 'Keep playing', disabled: !until, run: () => ambientFor(0) }]} /></header>
      <div className="amb-mix">{(Object.keys(AMBIENT) as Kind[]).map((k) => { const I = ICON[k]; const v = mix[k] ?? 0; return (
        <label key={k} className={cx('amb-ch', v > 0 && 'has')} style={{ '--v': v } as React.CSSProperties}><span className="amb-tube"><i aria-hidden /><input type="range" min={0} max={1} step={0.05} value={v} aria-label={AMBIENT[k]} aria-valuetext={`${Math.round(v * 100)} percent`} onChange={(e) => { use({ ...mix, [k]: +e.target.value }) }} /></span><I size={17} aria-hidden /><small>{AMBIENT[k]}</small></label>) })}</div>
    </div>
  )
}

export function Vinyl() {
  const p = usePlayer()
  const calm = useCalm()
  if (!p.shown) return p.loading ? <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div> : p.able || p.error ? <div className="life vin"><Deck track={null} spin={false} /><p className="quiet none">{p.error ?? 'Put some music on and it goes round here.'}</p></div> : <Silence player={p} />
  const { track, stale } = p.shown
  return (
    <div className="life vin">
      <Deck track={track} spin={track.playing && !stale && !calm} />
      <div className="vin-side"><b>{track.title}</b><span>{track.artist}</span><div className="vin-keys"><Keys player={p} size={18} /></div><Place player={p} /><Where player={p} /></div>
    </div>
  )
}
const Deck = ({ track, spin }: { track: Parameters<typeof Sleeve>[0]['track']; spin: boolean }) => (
  <div className={cx('vin-deck', track?.playing && 'play')} aria-hidden>
    <div className="vin-plate"><div className="vin-disc" style={{ animationPlayState: spin ? 'running' : 'paused' }}><div className="vin-label"><Sleeve track={track} record={false} /></div><i /></div><span className="vin-shine" /></div>
    <svg className="vin-arm" viewBox="0 0 60 130"><circle cx="38" cy="18" r="13" /><path d="M38 18 L36 86 Q35 100 22 108" /><rect x="12" y="102" width="13" height="19" rx="2.5" transform="rotate(38 18 111)" /><circle className="pin" cx="38" cy="18" r="5" /></svg>
    <span className="vin-dot" />
  </div>
)
