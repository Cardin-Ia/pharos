import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { Cheeks, clay, Eyes, feather, Feet, Glow, Held, horn, lifted, Mouth, turned, useClay, usePose, box } from './parts'
import { yawn, type Pose } from './pose'
import { HandKit, HeadKit, reach, type Reach } from './props'

/** One skeleton for all of them, and what makes each one itself on top. */

type P3 = [number, number, number]
type Line = [number, number][]
const sin = Math.sin
const step = (stride: number, side: number) => sin(stride * Math.PI * 2 + (side > 0 ? 0 : Math.PI))
const TO: Reach['to'] = {
  point: (p, s) => (p.dir === s ? [s * 1, 0.62, 0.3] : null), think: (_, s) => (s > 0 ? [0.2, 0.62, 0.78] : null), read: (_, s) => [s * 0.34, 0.4, 0.86], worry: (_, s) => [s * 0.46, 0.72, 0.62], shiver: (_, s) => [s * 0.18, 0.44, 0.74],
  peek: (_, s) => [s * 0.46, 0.4, 0.74], sit: (_, s) => [s * 0.72, 0.16, 0.24], umbrella: (_, s) => (s > 0 ? [0.88, 0.42, 0.36] : null), sulk: (_, s) => [s * -0.06, 0.42 + s * 0.05, 0.78], sleepy: (_, s) => (s > 0 ? [0.14, 0.66, 0.84] : null),
  typing: (p, s) => [s * 0.22, 0.44 + 0.06 * sin(p.t * 14 + (s > 0 ? 0 : Math.PI)), 0.86],
  hammer: (p, s) => (s > 0 ? [0.78, 0.68 + 0.26 * Math.max(-0.5, sin(p.t * 7)), 0.68] : [s * 0.3, 0.38, 0.72]),
  draw: (p, s) => (s > 0 ? [0.12 + 0.14 * sin(p.t * 6), 0.56 + 0.08 * Math.cos(p.t * 4.5), 0.88] : [-0.28, 0.52, 0.84]),
  polish: (p, s) => (s > 0 ? [0.14 + 0.06 * Math.cos(p.t * 7.5), 0.68 + 0.06 * sin(p.t * 7.5), 0.86] : [-0.18, 0.68, 0.82]),
  crawl: (p, s) => [s * 0.36, 0.12 + 0.08 * Math.max(0, sin(p.t * 6.5 + (s > 0 ? Math.PI : 0))), 0.65 + 0.18 * sin(p.t * 6.5 + (s > 0 ? Math.PI : 0))],
  sleepwalk: (_, s) => [s * 0.26, 0.62, 0.92],
  embarrassed: (p, s) => [s * 0.26, 0.72 + 0.04 * sin(p.t * 4.2 + s), 0.74],
  proud: (_, s) => [s * 0.68, 0.36, 0.24],
  confused: (p, s) => (s > 0 ? [0.38, 1.18 + 0.05 * sin(p.t * 5.5), 0.42] : [-0.74, 0.56, 0.36]),
  suspicious: (_, s) => (s > 0 ? [0.24, 1.0, 0.76] : [-0.36, 0.42, 0.62]),
  wakeup: (p, s) => [s * 0.58, 0.9 + 0.3 * sin(Math.min(1, p.since / 2.2) * Math.PI), 0.24],
  snore: (p, s) => [s * 0.52, 0.3 + 0.04 * sin(p.t * 2.4), 0.4],
  gaming: (p, s) => [s * 0.24, 0.52 + 0.03 * sin(p.t * 14 + (s > 0 ? 0 : Math.PI)), 0.88],
}
/** What everything that celebrates, panics or dangles has in common. */
const lively = (p: Pose) => Math.max(p.joy, p.alarm, p.hang, p.do.dance, p.do.twirl)

interface Kit {
  body: Line
  color: string
  /** How deep it is compared to how wide. */
  deep?: number
  belly?: { color: string; at: P3; size: P3 }
  face: { r: number; y: number; x?: number; size?: number; tilt?: number; mouth?: number | false; /** How far the mouth and cheeks stand out, where the body is wider below the eyes. */ out?: number; blush?: string }
  arms: { at: P3; color: string; kind: 'hand' | 'fin'; tip?: string; long?: number }
  /** What it stands on. Without feet it floats, or stands on whatever comes with it. */
  feet?: { color: string; kind: 'web' | 'boot' | 'paw' }
  /** Hovers over the floor. */
  float?: number
  hat: { top: P3; r: number; ears: P3 }
  shiny?: number
  glow?: { color: string; size: number; at: P3; k: number }
  /** Moves with the body. */
  more?: ReactNode
  /** Instead of the turned body. */
  shape?: () => THREE.BufferGeometry
}

function Mate(k: Kit) {
  const pose = usePose()
  const skin = useClay(k.color, k.shiny ? 0.28 : 0.42, k.shiny ?? 0, 0.6)
  const pale = useClay(k.belly?.color ?? '#ffffff', 0.5, 0, 0.35)
  const limb = useClay(k.arms.color, 0.42)
  const foot = useClay(k.feet?.color ?? '#ffffff', 0.38)
  const trunk = useRef<THREE.Group>(null)
  const arms = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const low = k.feet ? 0.24 : 0.3
  const long = k.arms.long ?? (k.arms.kind === 'fin' ? 0.56 : 0.34)
  const finish = useMemo(() => { const m = clay('#ffffff', 0.45, 0, 0.45); m.vertexColors = true; return m }, [])
  const geo = useMemo(() => {
    const web = new THREE.Shape()
    web.moveTo(-0.05, -0.1).quadraticCurveTo(-0.13, 0.06, -0.2, 0.18).quadraticCurveTo(-0.1, 0.28, 0, 0.26).quadraticCurveTo(0.1, 0.28, 0.2, 0.18).quadraticCurveTo(0.13, 0.06, 0.05, -0.1).quadraticCurveTo(0, -0.14, -0.05, -0.1)
    return {
      body: k.shape?.() ?? turned(k.body, 64),
      arm: [-1, 1].map((s) => horn([[0, 0, 0], [s * 0.13, -long * 0.35, 0.05], [s * 0.16, -long, 0.11]], 0.085, 0.07)),
      fin: feather(0.2, long * 1.15, 0.075, 0.06, k.arms.color, k.arms.tip ?? k.arms.color, 0.8),
      foot: k.feet?.kind === 'boot' ? box(0.34, 0.24, 0.44, 0.1).translate(0, 0.12, 0.06) : k.feet?.kind === 'paw' ? new THREE.SphereGeometry(0.19, 24, 18).scale(1, 0.62, 1.25).translate(0, 0.11, 0.06)
        : new THREE.ExtrudeGeometry(web, { depth: 0.03, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 10 }).rotateX(Math.PI / 2).translate(0, 0.06, 0.02),
      leg: horn([[0, 0.4, 0], [0, 0.22, 0], [0, 0.08, 0]], 0.08, 0.07),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useFrame(() => {
    const t = trunk.current
    if (t) {
      t.position.y = low + (k.float ?? 0) * (1 - pose.do.sit) * (1 + 0.28 * sin(pose.t * 1.9)) - (k.feet ? 0.2 : 0.24) * pose.do.sit
      // Each step rolls it over to the foot that carries it.
      t.rotation.set(0.05 * pose.walking, 0, 0.075 * pose.walking * sin(pose.stride * Math.PI * 2))
    }
    const wild = lively(pose)
    arms.forEach((a, i) => {
      const side = i ? 1 : -1
      const up = Math.max(wild * (1.75 + 0.4 * sin(pose.t * (14 + 4 * pose.alarm) + i)), side > 0 ? pose.carrying * 1.6 : 0, lifted(pose, side) * 2.3)
      a.current?.rotation.set(step(pose.stride, -side) * 0.55 * pose.walking, 0, side * (0.16 + 0.05 * sin(pose.t * 2 + i) + up))
      const at: P3 = [side * k.arms.at[0], k.arms.at[1], k.arms.at[2]]
      reach(a.current, pose, { shoulder: at, hand: k.arms.kind === 'fin' ? [side * 0.02, -long, -0.03] : [side * 0.17, -long - 0.04, 0.12], side, to: TO })
    })
  })
  const { face, hat } = k
  return (
    <group>
      {k.feet && <Feet gap={0.23}><mesh material={foot} geometry={geo.foot} /><mesh material={foot} geometry={geo.leg} /></Feet>}
      <group ref={trunk} position={[0, low, 0]}>
        <mesh geometry={geo.body} material={skin} scale={[1, 1, k.deep ?? 1]} />
        {k.belly && <mesh material={pale} position={k.belly.at} scale={k.belly.size}><sphereGeometry args={[1, 40, 30]} /></mesh>}
        <Eyes at={{ r: face.r, x: face.x ?? 0.21, y: face.y, tilt: face.tilt ?? 0.12 }} size={face.size ?? 0.105} />
        <Cheeks at={{ r: face.r + (face.out ?? 0.012), x: (face.x ?? 0.21) + 0.13, y: face.y - 0.15 }} size={0.095} color={face.blush ?? '#ff6f55'} strength={0.45} />
        <group scale={face.mouth === false ? 0.001 : 1}><Mouth at={{ r: face.r + (face.out ?? 0.012), y: face.y + (face.mouth || -0.15), tilt: (face.tilt ?? 0.12) * -0.4 }} size={0.08} /></group>
        {arms.map((r, i) => { const s = i ? 1 : -1; return <group key={i} ref={r} position={[s * k.arms.at[0], k.arms.at[1], k.arms.at[2]]}>{k.arms.kind === 'fin' ? <mesh geometry={geo.fin} material={finish} /> : <><mesh geometry={geo.arm[i]} material={limb} /><mesh material={limb} position={[s * 0.17, -long - 0.02, 0.12]}><sphereGeometry args={[0.115, 24, 18]} /></mesh></>}</group> })}
        {k.more}
        <HeadKit top={hat.top} r={hat.r} ears={[hat.ears[0], hat.ears[1], 0.17]} ear={[0, hat.ears[2], 0]} side={hat.ears[0] - 0.08} />
      </group>
      <HandKit book={[0, 0.66, 1.02]} pole={[0.9, 0.7, 0.4]} star={[0.84, 1.25, 0.5]} />
      {k.glow && <Glow color={k.glow.color} size={k.glow.size} position={k.glow.at} strength={(p) => k.glow!.k * (1 + 0.12 * sin(p.t * 2.4) + 0.9 * p.alarm + 0.8 * p.joy - 0.7 * p.nap)} />}
      <Held position={[1.02, 1.36, 0.34]} />
    </group>
  )
}

/** Arms and legs without a bone in them, in a ring below the body. */
function Tentacles({ n, r, y, long, color, thick = 0.1, spread = 0.34, hang = false }: { n: number; r: number; y: number; long: number; color: string; thick?: number; spread?: number; /** Trails in the water instead of standing on the floor. */ hang?: boolean }) {
  const pose = usePose()
  const all = useRef<THREE.Group>(null)
  const skin = useClay(color, 0.42)
  const geo = useMemo(() => (hang ? horn([[0, 0, 0], [0, -long * 0.4, 0.07], [0, -long * 0.75, -0.04], [0, -long, 0.05]], thick, thick * 0.3) : horn([[0, 0, 0], [0, -long * 0.55, spread * 0.55], [0, -long, spread], [0, -long * 0.82, spread * 1.5]], thick, thick * 0.4)), [hang, long, spread, thick])
  useFrame(() => all.current?.children.forEach((c, i) => {
    const w = sin(pose.t * (hang ? 1.8 : 1.5) + i * 1.7) * (0.06 + 0.16 * lively(pose)) + 0.32 * pose.walking * sin(pose.stride * Math.PI * 4 + i * 2.1)
    c.children[0]!.rotation.set(w - 0.5 * pose.do.sit * (hang ? 0 : 1), w * 0.6, 0)
  }))
  return <group ref={all} position={[0, y, 0]}>{Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return <group key={i} position={[sin(a) * r, 0, Math.cos(a) * r]} rotation-y={a}><group><mesh geometry={geo} material={skin} /></group></group> })}</group>
}
/** Something that swings by itself: a tail, an antenna, a spout. */
function Sway({ at, by = 0.2, speed = 2, axis = 'y', children }: { at: P3; by?: number; speed?: number; axis?: 'x' | 'y' | 'z'; children: ReactNode }) {
  const pose = usePose()
  const ref = useRef<THREE.Group>(null)
  useFrame(() => { if (ref.current) ref.current.rotation[axis] = by * sin(pose.t * speed) * (1 + pose.walking + 1.4 * pose.joy - 0.6 * pose.nap) })
  return <group ref={ref} position={at}>{children}</group>
}
const Ball = ({ at, size, color, rough = 0.4, metal = 0 }: { at: P3; size: P3 | number; color: string; rough?: number; metal?: number }) => <mesh material={useClay(color, rough, metal)} position={at} scale={size}><sphereGeometry args={[1, 32, 24]} /></mesh>
const Ring = ({ at, r, w, color, turn = [Math.PI / 2, 0, 0], metal = 0 }: { at: P3; r: number; w: number; color: string; turn?: P3; metal?: number }) => <mesh material={useClay(color, 0.34, metal)} position={at} rotation={turn}><torusGeometry args={[r, w, 14, 56]} /></mesh>
const Bend = ({ line, from, to, color, at = [0, 0, 0] }: { line: P3[]; from: number; to: number; color: string; at?: P3 }) => <mesh position={at} material={useClay(color, 0.42)} geometry={useMemo(() => horn(line, from, to), [])} />
/** Two lobes, for whales and dolphins. */
function Flukes({ at, color, size = 1 }: { at: P3; color: string; size?: number }) {
  const geo = useMemo(() => horn([[0, 0, 0], [0.2, 0.07, -0.05], [0.4, 0.03, -0.2]], 0.12, 0.05).scale(1, 0.6, 1.25), [])
  const m = useClay(color, 0.42)
  return <Sway at={at} axis="x" by={0.22} speed={2.6}><Bend line={[[0, -0.1, 0.24], [0, 0, 0.02], [0, 0.2, -0.16]]} from={0.2 * size} to={0.09 * size} color={color} /><group position={[0, 0.2, -0.16]} scale={size}><mesh geometry={geo} material={m} /><mesh geometry={geo} material={m} rotation-z={Math.PI} rotation-x={0.14} /></group></Sway>
}
/** A beak whose lower half moves when it talks. */
function Beak({ at, color, tip, size = 1, tall = 0.7 }: { at: P3; color: string; tip: string; size?: number; tall?: number }) {
  const pose = usePose()
  const jaw = useRef<THREE.Group>(null)
  const top = useClay(color, 0.36), low = useClay(tip, 0.36)
  const geo = useMemo(() => ({ up: horn([[0, 0.02, -0.05], [0, 0.03, 0.12], [0, -0.05, 0.3]], 0.13, 0.045, 1.2).scale(1, tall * 1.4, 1), down: horn([[0, 0, -0.04], [0, -0.01, 0.1], [0, -0.02, 0.22]], 0.1, 0.045).scale(1, tall, 1) }), [tall])
  useFrame(() => { if (jaw.current) jaw.current.rotation.x = 0.06 + 0.5 * Math.max(pose.joy * Math.abs(sin(pose.t * 9)), pose.alarm * Math.abs(sin(pose.t * 12)), pose.talk * Math.abs(sin(pose.t * 9.5)), yawn(pose), pose.do.startle, pose.mood === 'poked' ? Math.max(0, 1 - pose.age) : 0) })
  return <group position={at} scale={size}><mesh geometry={geo.up} material={top} /><group ref={jaw} position={[0, -0.06, 0]}><mesh geometry={geo.down} material={low} /></group></group>
}

const EGG: Line = [[0, 0], [0.34, 0.02], [0.56, 0.17], [0.64, 0.45], [0.6, 0.78], [0.46, 1.05], [0.24, 1.22], [0, 1.27]]

const Otto = () => (
  <Mate body={[[0, 0.1], [0.34, 0.1], [0.46, 0.22], [0.5, 0.42], [0.62, 0.7], [0.66, 0.95], [0.54, 1.22], [0.28, 1.38], [0, 1.42]]} color="#8f63d2" face={{ r: 0.645, y: 0.86, size: 0.11, tilt: 0 }} arms={{ at: [0.46, 0.4, 0.1], color: '#8f63d2', kind: 'hand' }} hat={{ top: [0, 1.28, 0], r: 0.4, ears: [0.7, 0.62, 0.9] }}
    more={<><Tentacles n={7} r={0.34} y={0.2} long={0.46} color="#7d50c2" thick={0.125} />
      {[-1, 1].map((s) => <Ring key={s} at={[s * 0.215, 0.875, 0.665]} r={0.165} w={0.02} color="#ffc23d" turn={[0, s * 0.3, 0]} metal={0.4} />)}
      <Ball at={[0.3, 1.2, 0.36]} size={[0.07, 0.05, 0.04]} color="#b493ea" /><Ball at={[0.17, 1.29, 0.36]} size={[0.045, 0.035, 0.03]} color="#b493ea" /><Ball at={[-0.4, 1.08, 0.34]} size={[0.05, 0.05, 0.03]} color="#b493ea" /></>} />
)
const Pip = () => (
  <Mate body={EGG} color="#25405f" belly={{ color: '#fbfaf4', at: [0, 0.52, 0.17], size: [0.47, 0.6, 0.505] }} face={{ r: 0.66, y: 0.83, x: 0.19, size: 0.09, tilt: 0.3, mouth: false }} arms={{ at: [0.6, 0.8, 0], color: '#25405f', kind: 'fin' }} feet={{ color: '#ff9b2f', kind: 'web' }} hat={{ top: [0, 1.17, 0], r: 0.33, ears: [0.62, 0.55, 0.86] }}
    more={<><Beak at={[0, 0.7, 0.67]} color="#ff9b2f" tip="#ef7d1a" size={0.72} /><Ring at={[0, 1.02, 0]} r={0.485} w={0.045} color="#ea4a3f" /><Bend line={[[0.4, 1.02, -0.28], [0.56, 0.94, -0.36], [0.62, 0.8, -0.34]]} from={0.045} to={0.06} color="#ea4a3f" /><Ball at={[0, 0.36, 0.675]} size={[0.06, 0.075, 0.03]} color="#ffc23d" metal={0.4} /></>} />
)
const Finn = () => (
  <Mate body={EGG} color="#5b93b8" belly={{ color: '#f6fafb', at: [0, 0.42, 0.18], size: [0.46, 0.44, 0.485] }} face={{ r: 0.595, y: 0.84, x: 0.24, size: 0.1, tilt: 0.28 }} arms={{ at: [0.58, 0.62, 0.05], color: '#5b93b8', kind: 'fin', tip: '#3f7396' }} feet={{ color: '#4a80a4', kind: 'paw' }} hat={{ top: [0, 1.16, 0.04], r: 0.33, ears: [0.62, 0.55, 0.86] }}
    more={<><Bend line={[[0, 0.98, -0.3], [0, 1.24, -0.42], [0, 1.4, -0.62]]} from={0.2} to={0.04} color="#4a80a4" /><Sway at={[0, 0.32, -0.55]} by={0.34} speed={3}><Bend line={[[0, 0, 0.1], [0, 0.02, -0.2], [0, 0.34, -0.42]]} from={0.17} to={0.04} color="#4a80a4" /><Bend line={[[0, 0, -0.18], [0, -0.1, -0.32]]} from={0.09} to={0.04} color="#4a80a4" /></Sway>
      {[-0.07, 0.07].map((x) => <mesh key={x} material={useClay('#ffffff', 0.2)} position={[x, 0.655, 0.65]} rotation-x={Math.PI}><coneGeometry args={[0.032, 0.075, 12]} /></mesh>)}
      {[-1, 1].flatMap((s) => [0, 1, 2].map((i) => <Bend key={`${s}${i}`} line={[[s * (0.535 - i * 0.012), 0.44 - i * 0.004, 0.33 - i * 0.075], [s * (0.55 - i * 0.012), 0.36, 0.33 - i * 0.075], [s * (0.535 - i * 0.012), 0.28, 0.32 - i * 0.075]]} from={0.016} to={0.016} color="#386a8c" />))}</>} />
)
const Mochi = () => (
  <Mate body={[[0, 0], [0.42, 0.02], [0.66, 0.16], [0.7, 0.4], [0.62, 0.68], [0.52, 0.92], [0.3, 1.1], [0, 1.15]]} color="#c9d2dc" belly={{ color: '#f1f4f7', at: [0, 0.38, 0.22], size: [0.48, 0.38, 0.5] }} face={{ r: 0.565, y: 0.82, x: 0.24, size: 0.125, tilt: 0.25, mouth: false, blush: '#ff8f9c' }} arms={{ at: [0.6, 0.5, 0.12], color: '#b4bfcb', kind: 'fin', long: 0.44 }} hat={{ top: [0, 1.04, 0.02], r: 0.35, ears: [0.62, 0.5, 0.8] }}
    more={<>{[-1, 1].map((s) => <group key={s}><Ball at={[s * 0.085, 0.66, 0.585]} size={[0.115, 0.09, 0.09]} color="#f1f4f7" />{[0, 1].map((i) => <Bend key={i} line={[[s * 0.15, 0.67 - i * 0.05, 0.64], [s * 0.28, 0.69 - i * 0.07, 0.66], [s * 0.38, 0.68 - i * 0.1, 0.62]]} from={0.009} to={0.006} color="#7f8d9b" />)}</group>)}<Ball at={[0, 0.74, 0.65]} size={[0.062, 0.045, 0.04]} color="#26343d" rough={0.2} />
      <Sway at={[0, 0.08, -0.5]} by={0.2} speed={1.6}>{[-1, 1].map((s) => <Bend key={s} line={[[0, 0, 0.1], [s * 0.12, 0.02, -0.18], [s * 0.26, 0.06, -0.36]]} from={0.14} to={0.07} color="#b4bfcb" />)}</Sway>
      <Ball at={[0.3, 1.0, 0.2]} size={[0.06, 0.04, 0.05]} color="#a9b6c4" /><Ball at={[0.42, 0.88, 0.06]} size={[0.05, 0.04, 0.05]} color="#a9b6c4" /></>} />
)
const Pearl = () => (
  <Mate body={[[0, 0.42], [0.5, 0.4], [0.66, 0.44], [0.7, 0.56], [0.68, 0.78], [0.54, 1.06], [0.3, 1.24], [0, 1.3]]} color="#f3a6cf" float={0.26} face={{ r: 0.68, y: 0.76, tilt: 0.1, size: 0.1, blush: '#ff5f9e' }} arms={{ at: [0.5, 0.48, 0.16], color: '#f8c4df', kind: 'hand', long: 0.3 }} hat={{ top: [0, 1.18, 0], r: 0.36, ears: [0.74, 0.52, 0.78] }} glow={{ color: '#ff8fd0', size: 3, at: [0, 1.3, 0], k: 0.3 }}
    more={<><Ring at={[0, 0.47, 0]} r={0.655} w={0.055} color="#ffd9ec" />{Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <Ball key={i} at={[sin(a) * 0.655, 0.42, Math.cos(a) * 0.655]} size={0.085} color="#ffd9ec" /> })}<Tentacles n={6} r={0.3} y={0.42} long={0.52} color="#d987c4" thick={0.062} hang /><Tentacles n={3} r={0.12} y={0.42} long={0.44} color="#ffd9ec" thick={0.09} hang />
      <Ball at={[0.26, 1.13, 0.3]} size={[0.07, 0.05, 0.04]} color="#ffe6f3" /><Ball at={[-0.28, 1.08, 0.33]} size={[0.05, 0.04, 0.03]} color="#ffe6f3" /></>} />
)
function Rivets({ r, y, n, color }: { r: number; y: number; n: number; color: string }) { return <>{Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + 0.3; return <Ball key={i} at={[sin(a) * r, y, Math.cos(a) * r]} size={0.034} color={color} metal={0.5} /> })}</> }
const Rusty = () => (
  <Mate body={[[0, 0], [0.42, 0], [0.5, 0.06], [0.52, 0.36], [0.46, 0.46], [0.6, 0.58], [0.66, 0.82], [0.58, 1.08], [0.34, 1.25], [0, 1.3]]} color="#d0814a" shiny={0.45} face={{ r: 0.735, y: 0.86, x: 0.17, size: 0.085, tilt: 0, mouth: -0.13, blush: '#ff8a4a' }} arms={{ at: [0.5, 0.42, 0.04], color: '#5f7480', kind: 'hand' }} feet={{ color: '#3d4f5a', kind: 'boot' }} hat={{ top: [0, 1.17, 0], r: 0.37, ears: [0.72, 0.52, 0.86] }}
    more={<><Ball at={[0, 0.83, 0.3]} size={[0.42, 0.37, 0.44]} color="#fff1d6" /><Ring at={[0, 0.83, 0.53]} r={0.4} w={0.06} color="#efb648" turn={[0, 0, 0]} metal={0.6} />{[-1, 1].map((s) => <group key={s}><mesh material={useClay('#efb648', 0.25, 0.6)} position={[s * 0.67, 0.84, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.15, 0.17, 0.12, 28]} /></mesh></group>)}
      <Rivets r={0.52} y={0.3} n={10} color="#efb648" /><Sway at={[0, 1.27, 0]} axis="z" by={0.16} speed={3.4}><Bend line={[[0, 0, 0], [0.02, 0.14, 0], [0, 0.27, 0]]} from={0.03} to={0.022} color="#3d4f5a" /><mesh material={useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffd873', toneMapped: false }), [])} position={[0, 0.32, 0]}><sphereGeometry args={[0.07, 20, 16]} /></mesh></Sway>
      <Ball at={[-0.12, 0.22, 0.5]} size={0.05} color="#ea4a3f" /><Ball at={[0.03, 0.22, 0.51]} size={0.05} color="#ffc23d" /><Ball at={[0.18, 0.22, 0.48]} size={0.05} color="#4fb477" /></>} glow={{ color: '#ffc46b', size: 1.1, at: [0, 1.84, 0], k: 0.4 }} />
)
const Skipper = () => (
  <Mate body={[[0, 0], [0.32, 0.02], [0.47, 0.14], [0.5, 0.36], [0.38, 0.58], [0.46, 0.72], [0.5, 0.9], [0.42, 1.1], [0.22, 1.23], [0, 1.26]]} color="#7fbf6e" belly={{ color: '#f4e7b8', at: [0, 0.33, 0.14], size: [0.4, 0.32, 0.41] }} face={{ r: 0.5, y: 0.93, x: 0.2, size: 0.092, tilt: 0.05 }} arms={{ at: [0.44, 0.5, 0.08], color: '#6aa95b', kind: 'fin', long: 0.44 }} feet={{ color: '#6aa95b', kind: 'paw' }} hat={{ top: [0, 1.2, 0], r: 0.33, ears: [0.56, 0.5, 0.92] }}
    more={<><Ball at={[0, 0.42, -0.24]} size={[0.62, 0.56, 0.4]} color="#8a5f3c" /><mesh material={useClay('#e8c98a', 0.5)} position={[0, 0.42, -0.2]} scale={[1, 0.92, 1]}><torusGeometry args={[0.6, 0.06, 14, 56]} /></mesh>{[[0, 0.52, -0.62], [0.3, 0.6, -0.51], [-0.3, 0.6, -0.51], [0.26, 0.26, -0.55], [-0.26, 0.26, -0.55]].map((p, i) => <Ball key={i} at={p as P3} size={[0.13, 0.13, 0.05]} color="#a97a4d" />)}
      <mesh material={useClay('#ffffff', 0.5)} position={[0, 1.24, 0.02]} rotation-x={0.08}><cylinderGeometry args={[0.42, 0.33, 0.2, 40]} /></mesh><Ring at={[0, 1.16, 0.03]} r={0.34} w={0.045} color="#1f3d63" /><mesh material={useClay('#1f3d63', 0.3)} position={[0, 1.13, 0.28]} rotation-x={0.3} scale={[1, 0.18, 0.75]}><sphereGeometry args={[0.28, 28, 18]} /></mesh><Ball at={[0, 1.23, 0.4]} size={[0.06, 0.06, 0.03]} color="#ffc23d" metal={0.5} /></>} />
)
function starBody() {
  const s = new THREE.Shape(), P: THREE.Vector2[] = []
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.44 : 0.8, a = (i / 10) * Math.PI * 2 + Math.PI / 2; P.push(new THREE.Vector2(Math.cos(a) * r, sin(a) * r)) }
  // Every corner is cut and rounded, so it looks like a cushion.
  P.forEach((p, i) => { const a = P[(i + 9) % 10]!, b = P[(i + 1) % 10]!, from = p.clone().lerp(a, 0.34), to = p.clone().lerp(b, 0.34); if (i) s.lineTo(from.x, from.y); else s.moveTo(from.x, from.y); s.quadraticCurveTo(p.x, p.y, to.x, to.y) })
  s.closePath()
  return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.13, bevelThickness: 0.2, bevelSegments: 10, curveSegments: 14 }).translate(0, 0.72, -0.08)
}
const Nova = () => (
  <Mate body={EGG} shape={starBody} color="#ffd45c" float={0.24} face={{ r: 0.36, y: 0.76, x: 0.19, size: 0.105, tilt: 0, blush: '#ff7a4d' }} arms={{ at: [0.62, 0.84, 0.02], color: '#ffc23d', kind: 'hand', long: 0.24 }} hat={{ top: [0, 1.34, 0], r: 0.24, ears: [0.52, 0.52, 0.8] }} glow={{ color: '#ffd45c', size: 3.4, at: [0, 1.26, 0], k: 0.42 }}
    more={<Sway at={[0, 0.72, 0]} axis="z" by={0.5} speed={0.8}>{[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2 + 0.5; return <mesh key={i} material={useClay('#fff4c9', 0.3)} position={[Math.cos(a) * 0.95, sin(a) * 0.82, -0.15]}><octahedronGeometry args={[0.07 + i * 0.012]} /></mesh> })}</Sway>} />
)
const Inky = () => (
  <Mate body={[[0, 0.16], [0.36, 0.16], [0.5, 0.26], [0.53, 0.48], [0.5, 0.76], [0.42, 1.04], [0.27, 1.32], [0.1, 1.52], [0, 1.56]]} color="#e4566f" face={{ r: 0.525, y: 0.62, x: 0.2, size: 0.115, tilt: 0.02 }} arms={{ at: [0.44, 0.36, 0.1], color: '#e4566f', kind: 'hand', long: 0.4 }} hat={{ top: [0, 1.33, 0], r: 0.27, ears: [0.58, 0.62, 0.7] }}
    more={<><Tentacles n={8} r={0.3} y={0.24} long={0.46} color="#c93f5b" thick={0.092} spread={0.26} />{[-1, 1].map((s) => <Bend key={s} line={[[s * 0.26, 1.28, -0.02], [s * 0.5, 1.2, -0.04], [s * 0.58, 1, -0.02], [s * 0.4, 0.9, 0]]} from={0.1} to={0.07} color="#c93f5b" />)}
      <group position={[-0.06, 1.49, 0.03]} rotation={[0.1, 0, 0.24]}><Ball at={[0, 0, 0]} size={[0.34, 0.11, 0.33]} color="#2b3350" rough={0.8} /><Bend line={[[0, 0.08, 0], [0.01, 0.15, 0], [0.03, 0.2, 0]]} from={0.025} to={0.02} color="#2b3350" /></group>
      <Ball at={[0.24, 1.02, 0.35]} size={[0.05, 0.04, 0.03]} color="#f3899b" /><Ball at={[-0.22, 0.98, 0.37]} size={[0.035, 0.03, 0.03]} color="#f3899b" /></>} />
)
const Pebble = () => (
  <Mate body={EGG} color="#2b3038" belly={{ color: '#fdfcf7', at: [0, 0.4, 0.18], size: [0.47, 0.42, 0.5] }} face={{ r: 0.64, y: 0.92, x: 0.22, size: 0.085, tilt: 0.35, mouth: false }} arms={{ at: [0.6, 0.72, 0], color: '#2b3038', kind: 'fin' }} feet={{ color: '#ff8a2f', kind: 'web' }} hat={{ top: [0, 1.17, 0], r: 0.33, ears: [0.64, 0.55, 0.9] }}
    more={<>{[-1, 1].map((s) => <Ball key={s} at={[s * 0.2, 0.9, 0.31]} size={[0.24, 0.225, 0.29]} color="#fdfcf7" />)}<Beak at={[0, 0.8, 0.6]} color="#ff8a2f" tip="#e2503a" tall={1.15} size={0.98} /><Ring at={[0, 0.81, 0.64]} r={0.125} w={0.024} color="#ffd873" turn={[0, 0, 0]} />
      <Bend line={[[0, 1.2, -0.02], [-0.05, 1.34, -0.04], [-0.14, 1.4, -0.06]]} from={0.045} to={0.02} color="#2b3038" /><Bend line={[[0, 1.2, -0.02], [0.05, 1.32, -0.04], [0.1, 1.36, -0.08]]} from={0.04} to={0.02} color="#2b3038" /></>} />
)
const Echo = () => (
  <Mate body={EGG} color="#66b0dc" belly={{ color: '#eef8fd', at: [0, 0.38, 0.18], size: [0.47, 0.42, 0.49] }} face={{ r: 0.6, y: 0.88, x: 0.25, size: 0.095, tilt: 0.28, mouth: false }} arms={{ at: [0.58, 0.62, 0.05], color: '#4e98c6', kind: 'fin' }} feet={{ color: '#4e98c6', kind: 'paw' }} hat={{ top: [0, 1.17, 0], r: 0.33, ears: [0.62, 0.55, 0.88] }}
    more={<><Beak at={[0, 0.75, 0.55]} color="#66b0dc" tip="#eef8fd" size={1.06} tall={0.6} /><Bend line={[[0, 0.95, -0.34], [0, 1.18, -0.46], [0, 1.2, -0.64]]} from={0.17} to={0.04} color="#4e98c6" /><Flukes at={[0, 0.22, -0.62]} color="#4e98c6" size={0.85} />
      <Ring at={[0, 0.9, 0]} r={0.61} w={0.026} color="#26343d" turn={[0, 0, 0]} />{[-1, 1].map((s) => <Ball key={s} at={[s * 0.6, 0.86, 0]} size={[0.07, 0.13, 0.13]} color="#ffc23d" />)}<Bend line={[[-0.6, 0.8, 0.08], [-0.56, 0.62, 0.34], [-0.3, 0.55, 0.62]]} from={0.018} to={0.03} color="#26343d" /></>} />
)
const Barnaby = () => (
  <Mate body={[[0, 0], [0.44, 0.02], [0.7, 0.18], [0.78, 0.46], [0.74, 0.76], [0.56, 1.02], [0.3, 1.16], [0, 1.2]]} color="#4774b8" belly={{ color: '#dbe9f8', at: [0, 0.3, 0.2], size: [0.6, 0.36, 0.6] }} face={{ r: 0.735, y: 0.78, x: 0.3, size: 0.1, tilt: 0.22, out: 0.06, blush: '#ff9d9d' }} arms={{ at: [0.7, 0.5, 0.06], color: '#3a63a3', kind: 'fin', long: 0.42 }} feet={{ color: '#3a63a3', kind: 'paw' }} hat={{ top: [0, 1.1, 0.02], r: 0.36, ears: [0.76, 0.5, 0.76] }}
    more={<><Flukes at={[0, 0.3, -0.72]} color="#3a63a3" size={1.15} /><Sway at={[0, 1.16, -0.05]} axis="z" by={0.1} speed={2.2}><Bend line={[[0, 0, 0], [0, 0.14, 0], [0, 0.26, 0]]} from={0.04} to={0.05} color="#a8dcf2" />{[-1, 1].map((s) => <Bend key={s} line={[[0, 0.22, 0], [s * 0.1, 0.36, 0], [s * 0.22, 0.32, 0], [s * 0.26, 0.2, 0]]} from={0.05} to={0.045} color="#a8dcf2" />)}</Sway>
      {[-0.24, -0.08, 0.08, 0.24].map((x) => <Bend key={x} line={[[x, 0.44, 0.755 - Math.abs(x) * 0.27], [x * 1.05, 0.3, 0.79 - Math.abs(x) * 0.28], [x, 0.14, 0.725 - Math.abs(x) * 0.25]]} from={0.014} to={0.014} color="#a9c4e2" />)}</>} />
)

// The folds fade out above the hem so the face stays round.
function shroud() {
  const cloth = turned([[0, 0.14], [0.48, 0.1], [0.69, 0.01], [0.64, 0.25], [0.63, 0.73], [0.57, 1], [0.38, 1.2], [0, 1.31]], 96)
  const pos = cloth.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const fold = Math.max(0, 1 - y / 0.45) * Math.hypot(x, z) * Math.cos(8 * Math.atan2(x, z))
    pos.setXYZ(i, x * (1 + fold * 0.12), y - fold * 0.16, z * (1 + fold * 0.12))
  }
  cloth.computeVertexNormals()
  return cloth
}

const Wisp = () => (
  <Mate body={[]} shape={shroud} color="#abf1e5" float={0.19} glow={{ color: '#62ffe1', size: 2.65, at: [0, 1, -0.3], k: 0.32 }}
    face={{ r: 0.63, y: 0.81, x: 0.24, size: 0.112, out: 0.018, blush: '#f48d99' }}
    arms={{ at: [0.59, 0.58, 0], kind: 'hand', color: '#bdf8eb', long: 0.25 }}
    hat={{ top: [0, 1.24, 0], r: 0.34, ears: [0.62, 0.55, 0.83] }}
    more={<>
      <Ring at={[0, 0.39, 0]} r={0.62} w={0.072} color="#225382" />
      <Ring at={[0, 0.42, 0]} r={0.68} w={0.013} color="#fff5cd" />
      <Sway at={[0, 0.4, 0.7]} axis="z" speed={2.5} by={0.2}>
        <Ring at={[0, 0, 0]} r={0.045} w={0.019} color="#ffbe43" turn={[0, 0, 0]} />
        <Ball at={[0, -0.13, 0]} size={[0.113, 0.12, 0.11]} color="#ffbf42" metal={0.25} />
        <Ring at={[0, -0.19, 0]} r={0.115} w={0.025} color="#ffda71" />
        <Ball at={[0, -0.22, 0]} size={0.044} color="#ac5727" />
      </Sway>
      <Sway at={[-0.13, 1.23, -0.06]} axis="z" speed={1.7} by={0.14}>
        <Bend line={[[0, 0, 0], [-0.04, 0.13, 0], [0.08, 0.23, 0], [0.06, 0.31, 0]]} from={0.14} to={0.012} color="#abf1e5" />
      </Sway>
    </>} />
)

export const MATES = { otto: Otto, pip: Pip, finn: Finn, mochi: Mochi, pearl: Pearl, rusty: Rusty, skipper: Skipper, nova: Nova, inky: Inky, pebble: Pebble, echo: Echo, barnaby: Barnaby, wisp: Wisp }
