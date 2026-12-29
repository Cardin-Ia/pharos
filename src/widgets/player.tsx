import { Mic2, PanelBottom, Pause, Play, SkipBack, SkipForward, Volume, Volume1, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { SOURCES } from '../connect'
import { lineAt } from '../core/lyrics'
import { clockOf, placeOf, spoken } from '../core/player'
import { askAgain, canHear, usePlayer } from '../engine/player'
import { useLyrics } from '../engine/lyrics'
import { caps, platform } from '../platform'
import { isDemo } from '../platform/storage'
import type { NowPlaying, PlayerCommand } from '../platform/types'
import { useMini } from '../popout/useMini'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Button, cx, DesktopBadge, Empty, IconButton, timeOf, useNow } from '../ui/kit'
import { useOptions } from './options'

type Player = ReturnType<typeof usePlayer>
const mix = (s: string) => [...s].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7)

/** A sleeve of our own for music without a picture. The same song always gets the same one. */
function Drawn({ of }: { of: string }) {
  const n = mix(of)
  const [kind, turn, far] = [n % 3, (n >>> 3) % 40, 16 + ((n >>> 9) % 22)]
  return (
    <svg className="sleeve drawn" data-kind={kind} viewBox="0 0 100 100" aria-hidden>
      <rect width="100" height="100" />
      {kind === 0 && [0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M-10 ${34 + i * 12} q 15 ${-far / 3} 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0`} transform={`translate(${-((turn + i * 7) % 30)} 0)`} />)}
      {kind === 1 && <><path className="ray" d={`M${20 + turn} 70 L110 ${-far} L110 ${far + 22} Z`} /><circle cx={20 + turn} cy="70" r="5" /><path d="M-5 84 H105" /></>}
      {kind === 2 && [1, 2, 3, 4, 5].map((i) => <circle key={i} className="ring" cx={30 + turn} cy="100" r={i * 15} />)}
    </svg>
  )
}

export function Sleeve({ track, record = true }: { track: NowPlaying | null; record?: boolean }) {
  const [bad, setBad] = useState('')
  const cover = track?.cover && track.cover !== bad ? track.cover : null
  return (
    <div className={cx('p-art', record && 'with-record')} aria-hidden>
      {record && <span className="disc"><i /></span>}
      {cover ? <img key={cover} className="sleeve" src={cover} alt="" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(cover)} /> : <Drawn of={track ? `${track.title}${track.album ?? track.artist}` : ''} />}
    </div>
  )
}

/** A slider that follows the player, but stays under the finger while it is moved, and until the player has caught up. */
function Follow({ value, max, step, label, say, show, send }: { value: number; max: number; step: number; label: string; say: (v: number) => string; show?: (v: number) => string; send: (v: number) => Promise<void> }) {
  const [held, hold] = useState<number | null>(null)
  const down = useRef(false)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  const live = useRef(0)
  useEffect(() => () => clearTimeout(wait.current), [])
  const commit = (v: number) => { clearTimeout(wait.current); const me = ++live.current; void send(v).finally(() => { if (live.current === me && !down.current) hold(null) }) }
  const v = Math.min(max, held ?? value)
  return (
    <span className="slider follow">
      <input type="range" aria-label={label} aria-valuetext={say(v)} min={0} max={max} step={step} value={v} style={{ '--fill': `${(v / max) * 100}%` } as CSSProperties}
        onPointerDown={() => { down.current = true }} onPointerUp={() => { down.current = false; if (held !== null) commit(held) }} onPointerCancel={() => { down.current = false; hold(null) }}
        onChange={(e) => { const x = +e.target.value; hold(x); live.current++; clearTimeout(wait.current); if (!down.current) wait.current = setTimeout(() => commit(x), 300) }} />
      {show && <output>{show(v)}</output>}
    </span>
  )
}

/** How far the song is. It moves on by itself in between two answers of the player, and asks again when the song should be over. */
export function Place({ player: p }: { player: Player }) {
  const { track, stale, okAt, via } = p.shown!
  const now = useNow(1000)
  const at = placeOf(track, stale ? okAt : Math.max(now, okAt))
  const { length, playing, position, positionAt } = track
  useEffect(() => {
    if (!length || !playing || stale || position === undefined) return
    const left = length - (placeOf(track, Date.now()) ?? 0)
    const t = setTimeout(() => void askAgain(), Math.max(400, left + 400))
    return () => clearTimeout(t)
  }, [length, playing, stale, position, positionAt])
  if (at === null) return null
  if (!length) return <div className="p-line"><small className="p-time">{clockOf(at)}</small></div>
  return (
    <div className="p-line">
      <small className="p-time">{clockOf(at)}</small>
      {via.seek && !stale
        ? <Follow label="Place in the song" value={at} max={length} step={1000} say={(v) => `${spoken(v)} of ${spoken(length)}`} send={(v) => p.press('seek', v)} />
        : <span className="p-far" role="progressbar" aria-label="Place in the song" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((at / length) * 100)}><i style={{ width: `${(at / length) * 100}%` }} /></span>}
      <small className="p-time">{clockOf(length)}</small>
    </div>
  )
}
function Loud({ player: p }: { player: Player }) {
  const { track, via, stale } = p.shown!
  if (!via.volume || typeof track.volume !== 'number' || stale) return <div className="p-line why" role="note">{track.cannot ?? `${track.app || 'This player'} does not let Pharos change its volume. Use the player itself.`}</div>
  return <div className="p-line"><Follow label="Volume" value={Math.round(track.volume * 100)} max={100} step={1} say={(v) => `${v} percent`} show={(v) => `${v}%`} send={(v) => p.press('volume', v / 100)} /></div>
}

/** Back, play and on. Until the player has answered, they wait and keep showing what is really going on. */
export function Keys({ player: p, size = 18 }: { player: Player; size?: number }) {
  const { track, via } = p.shown!
  const key = (c: PlayerCommand) => ({ onClick: () => void p.press(c), 'aria-disabled': !!p.pending, 'aria-busy': p.pending === c })
  return (
    <>
      {via.previous && <IconButton label="Previous" {...key('previous')}><SkipBack size={size - 2} /></IconButton>}
      {via.toggle && <IconButton label={track.playing ? 'Pause' : 'Play'} className="main" {...key('toggle')}>{track.playing ? <Pause size={size} /> : <Play size={size} />}</IconButton>}
      {via.next && <IconButton label="Next" {...key('next')}><SkipForward size={size - 2} /></IconButton>}
    </>
  )
}

/** What goes under the title: what went wrong, how old this is, or where it plays. */
export function Where({ player: p }: { player: Player }) {
  const h24 = useSettings((s) => s.clock24)
  const { track, stale, okAt, via } = p.shown!
  if (p.trouble) return <small className="p-where" role="status">{p.trouble}</small>
  if (stale) return <small className="p-where" role="status">Not answering. This is from {timeOf(okAt, h24)}.</small>
  if (!Object.keys(via).length && track.cannot) return <small className="p-where" role="note">{track.cannot}</small>
  return <small className="p-where">{track.url ? <button type="button" className="link" title={`Open in ${track.app}`} onClick={() => platform.openUrl(track.url!)}>{track.app}</button> : track.app}{track.device && ` on ${track.device}`}</small>
}

function Lyrics({ player: p }: { player: Player }) {
  const on = useSettings((s) => s.lyrics)
  const { track, stale, okAt, via } = p.shown!
  const [is, again] = useLyrics(track, on)
  const now = useNow(is.kind === 'timed' && track.playing ? 250 : 1000)
  const box = useRef<HTMLDivElement>(null)
  const away = useRef(0)
  const at = placeOf(track, stale ? okAt : Math.max(now, okAt))
  // A touch early, since a line is read before it is sung.
  const cur = is.kind === 'timed' && at !== null ? lineAt(is.lines, at + 150) : -1
  useLayoutEffect(() => {
    const el = box.current
    const li = el?.querySelector<HTMLElement>('[data-now]')
    // Somebody who scrolls is reading ahead.
    if (el && li && Date.now() - away.current > 5000) el.scrollTo({ top: li.offsetTop - el.clientHeight / 2 + li.offsetHeight / 2, behavior: document.documentElement.dataset.calm === 'true' ? 'auto' : 'smooth' })
  }, [cur, is.kind])
  if (isDemo) return <div className="p-lyrics say"><p>Lyrics are looked up for real songs. The ones in the demo are made up.</p></div>
  if (!on) return <div className="p-lyrics say"><p>Look up lyrics? Pharos then sends the title, artist and length of what is on show to lrclib.net, a free library that needs no account.</p><Button small tone="main" onClick={() => useSettings.setState({ lyrics: true })}>Look up lyrics</Button></div>
  const foot = <small className="p-from">From lrclib.net <button type="button" className="link" onClick={() => useSettings.setState({ lyrics: false })}>Stop looking up</button></small>
  if (is.kind === 'busy') return <div className="p-lyrics say"><div className="loading" role="status" aria-label="Looking for lyrics"><i /><i /><i /></div></div>
  if (is.kind === 'error') return <div className="p-lyrics say"><p>{is.why}</p><Button small onClick={again}>Try again</Button>{foot}</div>
  if (is.kind === 'none') return <div className="p-lyrics say"><p>There are no lyrics for this one.</p>{foot}</div>
  if (is.kind === 'instrumental') return <div className="p-lyrics say"><p>This one has no words.</p>{foot}</div>
  const moved = () => { away.current = Date.now() }
  return (
    <div className="p-lyrics" ref={box} tabIndex={0} role="region" aria-label="Lyrics" onWheel={moved} onTouchMove={moved} onKeyDown={moved}>
      {is.kind === 'timed'
        ? <ol data-timed={at !== null || undefined}>{is.lines.map((l, i) => <li key={i} data-now={i === cur || undefined} data-past={i < cur || undefined}>{l.text ? (via.seek && !stale ? <button type="button" onClick={() => { away.current = 0; void p.press('seek', l.at) }}>{l.text}</button> : l.text) : <span aria-hidden>· · ·</span>}</li>)}</ol>
        : <><small className="p-from">These have no times, so they do not follow the song.</small><ol>{is.lines.map((l, i) => <li key={i}>{l || <br />}</li>)}</ol></>}
      {foot}
    </div>
  )
}

/** What there is to see when nothing can be shown: how to connect one, what went wrong, or that it is quiet. */
export function Silence({ player: p, small }: { player: Player; small?: boolean }) {
  const s = SOURCES.spotify
  if (small) {
    const none = !p.able && !canHear()
    return <><Sleeve track={null} record={false} /><div className="p-words"><b>{none ? 'No player yet' : p.loading ? 'One moment' : p.error ? 'No data right now' : 'Nothing playing'}</b>{none
      ? <small className="p-where" role="note">{s && <button type="button" className="link" onClick={() => ui({ connect: { source: 'spotify' } })}>Connect Spotify</button>}{!caps.nowPlaying && ' or use the desktop app.'}</small>
      : p.error ? <small className="p-where" role="status">{p.error} <button type="button" className="link" onClick={() => void askAgain()}>Try again</button></small> : null}</div></>
  }
  if (!p.able && !canHear()) return <Empty title="Your music goes here" action={<span className="btn-line">{s && <Button small onClick={() => ui({ connect: { source: 'spotify' } })}>Connect Spotify</Button>}<DesktopBadge /></span>}>See what is on and control it. A browser can do that with Spotify. The desktop app also follows the other players on your computer.</Empty>
  if (p.loading) return <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>
  if (p.error) return <Empty title="No data right now" action={<Button small onClick={() => void askAgain()}>Try again</Button>}>{p.error}</Empty>
  return <div className="player quiet-now"><Sleeve track={null} /><div className="p-words"><b>Nothing playing</b><small>{caps.nowPlaying ? 'Start something and it shows up here.' : 'Start something in Spotify and it shows up here.'}</small></div></div>
}

export default function Media() {
  const o = useOptions('media')
  const p = usePlayer(o.from)
  const [mini, flipMini] = useMini()
  const [panel, show] = useState<'volume' | 'lyrics' | null>(o.lyrics ? 'lyrics' : null)
  useEffect(() => show(o.lyrics ? 'lyrics' : null), [o.lyrics])
  if (!p.shown) return <Silence player={p} />
  const { track, via, stale } = p.shown
  const v = track.volume
  const Loudness = !via.volume || typeof v !== 'number' ? VolumeX : v === 0 ? Volume : v < 0.5 ? Volume1 : Volume2
  const flip = (x: 'volume' | 'lyrics') => ({ 'aria-pressed': panel === x, onClick: () => show(panel === x ? null : x) })
  return (
    <div className={cx('player', track.playing && !stale && 'playing', panel === 'lyrics' && 'has-lyrics', !o.art && 'no-art')} data-pending={p.pending ? '' : undefined}>
      {o.art && <Sleeve track={track} />}
      <div className="p-words"><b title={track.title}>{track.title}</b><small title={[track.artist, track.album].filter(Boolean).join(', ')}>{[track.artist, track.album].filter(Boolean).join(' · ')}</small><Where player={p} /></div>
      {panel === 'volume' ? <Loud player={p} /> : <Place player={p} />}
      <div className="p-keys">
        <Keys player={p} />
        <span className="p-more"><IconButton label="Volume" {...flip('volume')}><Loudness size={16} /></IconButton><IconButton label="Lyrics" {...flip('lyrics')}><Mic2 size={16} /></IconButton><IconButton label="Mini player" aria-pressed={mini} onClick={flipMini}><PanelBottom size={16} /></IconButton></span>
      </div>
      {panel === 'lyrics' && <Lyrics player={p} />}
    </div>
  )
}
