import { useCrew } from '../crew/state'
import { dress } from './pixelwear'
import { walk } from './gait'
import { useEffect, useRef, type RefObject } from 'react'
import { useLook } from '../app/theme'
import { pace } from '../backgrounds/pace'
import type { BuddyId } from '../store/settings'
import type { Brain } from './brain'
import marks from './gestureFaces.json'
import { isGesture } from './gestures'
import { ACT_START, actClip, actFrame, CELLS, clipOf, COLUMNS, frameOf, isMoreClip, MORE_START, moreFrame, START, type ActClip, type Clip, type MoreClip } from './clips'
import { drawFace, type Face } from './face'
import data from './faces.json'
import { fret, glad, said, THING, type Pose } from './pose'

const FACES = data as unknown as Record<BuddyId, { faces: Face[]; acts: Face[]; more?: Face[]; held: [number, number] }>
const THINGS = ['letter', 'clock', 'coin', 'star', 'parcel', 'cloud'] as const
const BOX = 26
/** The row of cells they stand on. */
const FLOOR = 62
/** Where each one gives off light, how far it reaches, and its colour. */
const LIGHT: Partial<Record<BuddyId, [x: number, y: number, r: number, color: string]>> = { wick: [35, 38, 25, '#ffb347'], pinch: [35, 27, 13, '#ffd27a'], bob: [36, 23, 11, '#ff6a4a'] }

const pictures = new Map<string, HTMLImageElement>()
function picture(name: string) {
  let i = pictures.get(name)
  if (!i) { i = new Image(); i.src = `./buddies/${name}.png`; pictures.set(name, i) }
  return i
}
const row = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number) => ctx.fillRect(Math.round(x - w / 2), y, Math.round(w), 1)
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  for (let j = -r; j <= r; j++) row(ctx, x, y + j, 2 * Math.floor(Math.sqrt(r * r - j * j)))
}

/** The same buddy as a pixel sprite. No WebGL, so this is also what shows where 3D cannot be drawn. */
export default function Sprite({ id, brain, pose, turn, least, still, cell }: { id: BuddyId; brain: RefObject<Brain>; pose: Pose; turn: (dt: number) => void; least: () => number; still: boolean; /** Told how big one cell is, so that the walk can move in whole cells. */ cell: RefObject<number> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { theme } = useLook()
  const wear = useCrew((s) => s.one[id]?.wear)
  const { dark } = theme
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    const sheet = picture(`${id}.sheet`), things = picture('things')
    const { faces, acts, more: moreFaces, held } = FACES[id]
    let clip: Clip | ActClip | MoreClip = 'idle'
    // Fetched with the first act or extra animation.
    let gestures: HTMLImageElement | null = null
    let more: HTMLImageElement | null = null
    let extra: HTMLImageElement | null = null
    let since = 0
    let shown = ''
    const fit = () => {
      const dpr = devicePixelRatio || 1
      const { width } = c.parentElement!.getBoundingClientRect()
      // Whole device pixels per cell, or the picture would have wide and narrow cells.
      cell.current = Math.max(1, Math.round((width * dpr) / CELLS)) / dpr
      const size = CELLS * cell.current
      c.style.width = c.style.height = `${size}px`
      c.style.left = `${Math.round(((width - size) / 2) * dpr) / dpr}px`
    }
    const again = () => { shown = ''; draw(0) }
    const draw = (dt: number) => {
      const b = brain.current
      const act = actClip(b)
      const isExtra = isMoreClip(act)
      const special = !isExtra && !!act && isGesture(act)
      if (special && !gestures) { gestures = picture(id + '.gestures'); gestures.addEventListener('load', again) }
      if (isExtra && !extra) { extra = picture(`${id}.more`); extra.addEventListener('load', again) }
      else if (act && !isExtra && !special && !more) { more = picture(`${id}.acts`); more.addEventListener('load', again) }
      const playedExtra = isExtra && extra?.naturalWidth && moreFaces?.length ? act : null
      const source = special ? gestures : more
      const playedAct = !isExtra && act && source?.naturalWidth ? act : null
      const want = playedExtra ?? playedAct ?? clipOf(b.mood, b.goal !== null && !still)
      if (want !== clip) { clip = want; since = 0 } else since += dt
      // An act follows its own clock, which is also the one the mouth and the eyes go by.
      const n = playedExtra
        ? MORE_START[playedExtra] + moreFrame(playedExtra, b.age, still)
        : playedAct
          ? ACT_START[playedAct] + actFrame(playedAct, playedAct === 'dream' ? since : b.age, still)
          : START[clip as Clip] + frameOf(clip as Clip, clip === 'poke' ? pose.age : since, pose.stride, still)
      const f = (playedExtra ? moreFaces! : playedAct ? special ? marks[id] : acts : faces)[n]! as Face
      const src = playedExtra ? extra! : playedAct ? source! : sheet
      const lift = still ? 0 : Math.round(walk(id, pose.stride, pose.walking).lift * 16)
      const hop = lift + (!still && b.mood === 'deliver' && b.age < 0.55 ? Math.round(Math.sin((b.age / 0.55) * Math.PI) * 5) : 0)
      const squash = still ? 0 : Math.round(Math.sin(Math.min(1, pose.thud) * Math.PI) * 7)
      const up = pose.carrying > 0.1 ? Math.round((1 - pose.carrying) * 12) : -1
      const thing = THINGS.indexOf(THING[pose.kind])
      const wave = still ? 0 : ((at) => (at < 4 ? at : 6 - at))(Math.floor(pose.t * 5) % 6)
      const left = b.face < 0
      // Looking and blinking also change in whole steps.
      const look = { x: Math.round(pose.look.x * (left ? -1 : 1) * 2) / 2, y: Math.round(pose.look.y * 2) / 2 }
      const eyes = pose.eyes < 0.45 ? 0 : pose.do.sleepy > 0.5 ? 0.6 : 1, brow = id === 'gus' ? 0 : fret(pose) > 0.4 ? 1 : pose.do.sulk > 0.5 ? -1 : 0, mouth = Math.round(said(pose) * 4) / 4
      const far = Math.min(3, Math.round(b.y / 50))
      const glow = Math.round((1 + 0.5 * pose.alarm * (Math.sin(pose.t * 14) > 0 ? 1 : -0.6) + 0.4 * glad(pose) - 0.35 * pose.do.sleepy - 0.75 * pose.nap) * 4) / 4
      const key = [playedExtra ? 'more' : playedAct ?? '', n, brow, hop, squash, up, thing, wave, left, look.x, look.y, eyes, mouth, far, glow, src.complete, things.complete].join()
      if (key === shown) return
      shown = key
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, CELLS, CELLS)
      if (left) ctx.setTransform(-1, 0, 0, 1, CELLS, 0)
      const light = LIGHT[id]
      if (light && glow > 0.2) {
        ctx.fillStyle = light[3]
        for (const [k, a] of [[1, 0.09], [0.76, 0.1], [0.55, 0.13]] as const) { ctx.globalAlpha = a * Math.min(1.4, glow) * (dark ? 1 : 1.5); disc(ctx, light[0], light[1] - hop, Math.round(light[2] * k * (0.8 + 0.2 * glow))) }
        ctx.globalAlpha = 1
      }
      if (id !== 'bob') { ctx.fillStyle = dark ? 'rgb(0 8 14 / 0.42)' : 'rgb(20 32 44 / 0.2)'; const w = 24 - far * 5 - hop; row(ctx, 36, FLOOR - 1, w - 4); row(ctx, 36, FLOOR, w); row(ctx, 36, FLOOR + 1, w - 4) }
      if (!sheet.complete || !sheet.naturalWidth) return
      ctx.save()
      // Landing squashes and widens it towards the floor.
      if (squash) { ctx.translate(36, FLOOR); ctx.scale(1 + squash / 60, 1 - squash / 42); ctx.translate(-36, -FLOOR) }
      ctx.translate(0, -hop)
      ctx.drawImage(src, (n % COLUMNS) * CELLS, Math.floor(n / COLUMNS) * CELLS, CELLS, CELLS, 0, 0, CELLS, CELLS)
      drawFace(ctx, f, { look, eyes, joy: glad(pose), nap: pose.nap, said: mouth, brow }, id === 'pinch' ? '#ff7352' : undefined)
      if (wear) dress(ctx, f, wear, id)
      ctx.restore()
      if (up >= 0 && things.complete) ctx.drawImage(things, wave * BOX, thing * BOX, BOX, BOX, held[0] - BOX / 2, held[1] - BOX / 2 + up - hop, BOX, BOX)
    }
    fit()
    sheet.addEventListener('load', again); things.addEventListener('load', again)
    addEventListener('resize', fit)
    // Standing still it needs few pictures. Walking, falling or squashing has to stay smooth.
    const stop = pace((_, dt) => { turn(dt); draw(dt) }, undefined, () => { const { mood, goal, thud } = brain.current; return Math.max(least(), goal !== null || mood === 'dragged' || mood === 'fall' || thud > 0 ? 0 : 50) })
    const size = new ResizeObserver(fit)
    size.observe(c.parentElement!)
    again()
    return () => { stop(); size.disconnect(); removeEventListener('resize', fit); sheet.removeEventListener('load', again); things.removeEventListener('load', again); more?.removeEventListener('load', again); gestures?.removeEventListener('load', again); extra?.removeEventListener('load', again); cell.current = 0 }
  }, [id, brain, pose, turn, least, still, dark, cell, wear])
  return <div className="sprite"><canvas ref={ref} width={CELLS} height={CELLS} aria-hidden /></div>
}
