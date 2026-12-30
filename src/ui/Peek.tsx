import './peek.css'
import { useDetail, useLook } from '../app/theme'
import { clockText } from '../core/when'
import { useQuality } from '../store/quality'
import { useSettings, type BuddyId } from '../store/settings'
import { cx } from './kit'

/** Small pictures of what a setting does, right where the setting is. They read the same settings the app does, so they are never a guess. */
function Box({ says, className, children, style }: { says: string; className?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return <div className="peek"><div className={cx('peek-in', className)} role="img" aria-label={`Preview: ${says}`} style={style}>{children}</div><small>{says}</small></div>
}
const Figure = ({ id, flat, size = 1, className }: { id: BuddyId; flat: boolean; size?: number; className?: string }) => <img className={cx('peek-buddy', flat && 'pixels', className)} src={`./buddies/${id}${flat ? '.2d.png' : '.webp'}`} alt="" style={{ height: 56 * size }} />
function Tower({ flat }: { flat: boolean }) {
  return flat
    ? <svg className="peek-tower" viewBox="0 0 24 40" shapeRendering="crispEdges" aria-hidden><path fill="#e8e3d3" d="M8 12h8v24H8zM7 24h10v12H7z" /><path fill="#b9b2a0" d="M14 12h2v12h1v12h-3z" /><path fill="#29464d" d="M8 2h8v2H8zM10 0h4v2h-4zM6 10h12v2H6zM7 22h10v2H7z" /><path fill="var(--lamp, var(--accent))" d="M9 4h6v6H9z" /><path fill="#6d7d76" d="M2 36h20v4H2z" /></svg>
    : <svg className="peek-tower" viewBox="0 0 24 40" aria-hidden><defs><linearGradient id="peek-wall"><stop stopColor="#fffaf0" /><stop offset="0.45" stopColor="#e8e0cf" /><stop offset="1" stopColor="#8d8778" /></linearGradient></defs><path fill="url(#peek-wall)" d="M8.6 12h6.8l1.8 25H6.8z" /><path fill="#29464d" d="M12 0c2.6.6 4 2 4.4 4H7.600C8 2 9.400.6 12 0zM6 10.200h12l-.8 2.100H6.800z" /><rect x="8.800" y="4" width="6.400" height="6.200" rx="0.8" fill="var(--lamp, var(--accent))" /><ellipse cx="12" cy="37.500" rx="11" ry="2.500" fill="#6d7d76" /></svg>
}
/** The sea with the lighthouse. `goes` lets the boat sail. */
function Sea({ flat, goes, slow, children }: { flat: boolean; goes?: boolean; slow?: boolean; children?: React.ReactNode }) {
  return <><Tower flat={flat} /><i className="peek-sea" /><svg className={cx('peek-boat', goes && 'goes', slow && 'slow')} viewBox="0 0 12 12" shapeRendering={flat ? 'crispEdges' : undefined} aria-hidden><path fill="#f3dfb4" d="M6 0v8H1z" /><path fill="#d98a6a" d="M7 2v6h4z" /><path fill="#5b3b2c" d="M0 9h12l-2 3H2z" /></svg>{children}</>
}

export function VisitsPeek() {
  const { sceneBuddy, buddy, roam } = useSettings()
  const visible = sceneBuddy && buddy.on && !roam?.hidden
  return <Box className="reef" says={!sceneBuddy ? 'No buddy visits.' : visible ? 'Your buddy visits the reef and eight other scenes.' : 'Show your buddy to see visits.'}>
    <svg width="100%" height="100%" viewBox="0 0 300 76" preserveAspectRatio="none" aria-hidden>
      <path fill="#22657d" d="M0 0H300V76H0Z" />
      <path fill="#163e50" d="M0 55Q40 40 100 60T300 48V76H0Z" />
      <path stroke="#f49576" strokeWidth="6" strokeLinecap="round" fill="none" d="M65 65V29M65 52Q45 48 45 36M65 43Q82 43 82 22" />
      <g stroke="#b2ebed" fill="none"><circle cx="209" cy="41" r="5"/><circle cx="222" cy="23" r="8"/><circle cx="201" cy="11" r="3"/></g>
    </svg>
    {visible && <Figure className="alone" id={buddy.id} flat={false} />}
  </Box>
}
export function KeeperPeek() {
  const { lighthouseKeeper: on, buddy } = useSettings(), { depth, low } = useDetail('sceneDetail'), { background } = useLook()
  return <Box className="on-sea tall" says={!on ? 'Nobody on the balcony.' : !buddy.on ? 'Turn your buddy on to see it here.' : background === 'lighthouse' ? 'Your buddy keeps the light.' : 'Shows with the Lighthouse background.'}><Sea flat={depth === '2d' || low}>{on && buddy.on && <Figure id={buddy.id} flat={depth === '2d' || low} size={0.4} className="keeps" />}</Sea></Box>
}
const Tiles = ({ list }: { list: [number, number, number, number][] }) => <span className="peek-tiles">{list.map(([x, y, w, h], i) => <i key={i} style={{ gridArea: `${y} / ${x} / span ${h} / span ${w}` }} />)}</span>
export function OverviewPeek() {
  const on = useSettings((s) => !!s.overview)
  return <Box className="on-page" says={on ? 'Your day comes first, then the widgets.' : 'Only the widgets.'}>{on && <span className="peek-day"><b>Good morning</b><em>2 due today</em></span>}<Tiles list={[[1, 1, 3, 2], [4, 1, 3, 2]]} /></Box>
}
export function FreePeek() {
  const on = useSettings(s => s.freePlacement)
  return <Box className="on-page" says={on ? 'Place each widget where you want it.' : 'Widgets snap to the grid.'}>
    <span className="peek-tiles" style={{ height: 56 }}>
      <i style={{ gridArea: '1 / 1 / 3 / 3' }} />
      <i style={{ gridArea: '1 / 3 / 2 / 6', transform: on ? 'translate(17%, 42%)' : undefined, background: 'var(--accent)' }} />
    </span>
  </Box>
}
export function SpacePeek() {
  const on = useSettings((s) => !!s.looseGrid)
  return <Box className="on-page" says={on ? 'An empty row stays empty.' : 'Widgets move up to fill a gap.'}><Tiles list={on ? [[1, 1, 3, 1], [4, 1, 3, 2], [1, 3, 3, 1]] : [[1, 1, 3, 1], [4, 1, 3, 2], [1, 2, 3, 1]]} /></Box>
}
export function TextPeek() {
  const size = useSettings((s) => s.textSize)
  return <Box className="on-page words" says={`${{ normal: 'Normal', large: 'Large', larger: 'Larger' }[size]} text.`} style={{ fontSize: { normal: 14, large: 15.75, larger: 17.5 }[size] }}><b>Finish problem set 6</b><span>Due today at 5</span></Box>
}
const FIVE = new Date(2026, 0, 1, 17, 30).getTime()
export const ClockPeek = () => <span className="peek-word">{clockText(FIVE, useSettings((s) => s.clock24))}</span>
export const WarmPeek = () => <span className="peek-word">{useSettings((s) => s.celsius) ? '20\u00b0C' : '68\u00b0F'}</span>

export function MovePeek({ of }: { of: 'saver' | 'performance' | 'motion' }) {
  const { calm } = useLook(), q = useQuality(), scene = useDetail('sceneDetail'), who = useDetail('buddyDetail'), buddy = useSettings((s) => s.buddy.id)
  const stays = calm || q.low || q.still
  const says = calm ? 'Reduced motion is on, so this stays still.' : q.name === 'saver' ? 'Battery saver keeps this still.' : q.low ? 'Low keeps this still and flat.' : of === 'saver' ? 'Everything moves.' : 'This moves.'
  return <Box className="on-sea" says={says}><Sea flat={scene.depth === '2d' || q.low} goes={!stays} /><Figure id={buddy} flat={who.depth === '2d' || q.low} className={cx('walks', !stays && 'goes')} /></Box>
}
export function DetailPeek({ of }: { of: 'sceneDetail' | 'buddyDetail' }) {
  const { depth, low } = useDetail(of), id = useSettings((s) => s.buddy.id), flat = depth === '2d' || low
  const says = `${flat ? '2D' : '3D'}${low && depth === '3d' ? ', because effects are turned down' : ''}.`
  return <Box className="on-sea tall" says={says}>{of === 'sceneDetail' ? <Sea flat={flat} /> : <Figure id={id} flat={flat} className="alone" />}</Box>
}
export function DepthPeek() {
  const { depth, buddy } = useSettings(), { low } = useLook(), flat = depth === '2d'
  return <Box className="on-sea" says={flat ? 'Flat, with pixel art.' : low ? 'Cards and keys with depth. Scenes and buddies stay flat while effects are turned down.' : 'With depth.'}><Sea flat={flat || low} /><span className={cx('peek-key', !flat && 'deep')}>Play</span><Figure id={buddy.id} flat={flat || low} size={0.8} className="walks" /></Box>
}
export function TiltPeek() {
  const on = useSettings((s) => s.tilt), { calm } = useLook()
  return <Box className="on-page" says={!on ? 'Cards stay flat.' : calm ? 'Reduced motion keeps cards flat.' : 'A card leans toward your pointer.'}><span className={cx('peek-card', on && !calm && 'leans')}><b>Tasks</b><i /><i /></span></Box>
}
export function MiniPeek() {
  const on = useSettings((s) => s.mini)
  return <Box className="on-page" says={on ? 'The bar is there when a song plays.' : 'No bar.'}><Tiles list={[[1, 1, 3, 2], [4, 1, 3, 2]]} />{on && <span className="peek-mini"><i /><b>Night Harbor</b><em>&#9654;</em></span>}</Box>
}
export function DeckPeek() {
  const n = useSettings((s) => s.deckColumns)
  return <Box className="on-page" says={`${n} buttons across.`}><span className="peek-deck" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>{Array.from({ length: n * 2 }, (_, i) => <i key={i} />)}</span></Box>
}

/** A card in the theme as it is now, next to the sliders that change it. */
export function ThemePeek() {
  return <div className="peek theme-peek" role="img" aria-label="Preview: a card in this theme"><div className="card"><div className="card-body"><h3>Today</h3><p>Finish problem set 6</p><p className="quiet">Due at 5</p><span className="peek-btn">Start</span></div></div></div>
}
/** The background with the dimming over it, since on a phone these settings cover the real one. */
export function BackPeek({ from, to, angle, dim, still }: { from: string; to: string; angle: number; dim: number; still: boolean }) {
  const { depth, low } = useDetail('sceneDetail')
  return <Box className="on-sea" says={`Dimmed by ${Math.round(dim * 100)}%.`} style={{ background: `linear-gradient(${angle}deg, ${from}, ${to})` }}>{!still && <Sea flat={depth === '2d' || low} />}<i className="peek-dim" style={{ opacity: dim }} /><span className="peek-card"><b>Tasks</b><i /><i /></span></Box>
}
export function SizePeek() {
  const { buddy } = useSettings(), { depth, low } = useDetail('buddyDetail')
  return <Box className="on-sea tall ground" says={`${Math.round(buddy.size * 100)}% of the usual size.`}><Figure id={buddy.id} flat={depth === '2d' || low} size={buddy.size} className="alone" /></Box>
}
export function WorldPeek() {
  const w = useSettings((s) => s.world), { depth, low } = useDetail('sceneDetail')
  const on = [w.lamp && 'the lamp', w.weather && 'the weather', w.focus && 'your focus', w.day && 'your day'].filter(Boolean)
  return <Box className={cx('on-sea tall', w.focus && 'close')} says={on.length ? `Follows ${on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on.at(-1)}` : on[0]}. An example, not your real day.` : 'The scene follows nothing.'} style={{ '--lamp': w.lamp ? '#ff9a3c' : undefined } as React.CSSProperties}><Sea flat={depth === '2d' || low} />{w.weather && <i className="peek-rain" />}{w.day && <span className="peek-rays"><i /><i /><i /></span>}</Box>
}
export const Swatch = ({ colors: c }: { colors: { bg: string; surface: string; accent: string; support: string } | undefined }) => c ? <span className="peek-swatch" aria-hidden style={{ background: c.bg }}><i style={{ background: c.surface }} /><i style={{ background: c.accent }} /><i style={{ background: c.support }} /></span> : null
