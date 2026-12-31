/** Draws the 3D buddies as pixel art. Runs in a browser, started by `node scripts/make-sprites.mjs`. Not part of the app. */
import { Canvas, type RootState } from '@react-three/fiber'
import { useMemo } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import * as THREE from 'three'
import { rollPivot } from '../../src/buddies/pivot'
import { BODY } from '../../src/buddies/bodies'
import { gesture, gestures, isGesture } from '../../src/buddies/gestures'
import { GESTURE_FRAMES, ACT_CLIPS, ACT_FRAMES, ACT_ORDER, type ActClip, CLIPS, COLUMNS, FRAMES, MORE_CLIPS, MORE_FRAMES, MORE_ORDER, type MoreClip, ORDER, type Clip } from '../../src/buddies/clips'
import { drawFace, type Face } from '../../src/buddies/face'
import { Held, PoseNow } from '../../src/buddies/parts'
import { doing, newPose, stance, type Pose } from '../../src/buddies/pose'
import type { NotifKind } from '../../src/core/types'
import { outlined, vote, type Look } from './pixels'

const SUB = 8
const TURN = 0.27

/** What the body does in each picture of a clip. */
function poseFor(clip: Clip, i: number): Partial<Pose> & { face: number; breathe?: number } {
  const { n } = CLIPS[clip]
  const k = i / n
  const swing = i / (n - 1)
  // A breath has to move at least one whole cell to be seen.
  const breathe = 0.03 * Math.cos(swing * Math.PI)
  switch (clip) {
    case 'idle': return { face: TURN, t: 0.3 + swing * 1.4, breathe }
    case 'walk': return { face: 1.02, mood: 'walk', walking: 1, stride: k, t: 0.7 }
    case 'hold': return { face: TURN, mood: 'deliver', age: 9, carrying: 1, t: 0.3 + swing * 1.4, breathe }
    case 'urgent': return { face: TURN, mood: 'urgent', carrying: 1, alarm: 1, t: 1 + k * 0.571 }
    case 'run': return { face: 1.02, mood: 'urgent', carrying: 1, alarm: 0.75, walking: 1, stride: k, t: 1 + k * 0.571 }
    case 'cheer': return { face: TURN, mood: 'celebrate', joy: 1, eyes: 0.25, age: k * 0.952, t: k * 0.952 }
    case 'nap': return { face: TURN, mood: 'sleep', nap: 1, eyes: 0.08, t: 0.4 + swing * 2, breathe: breathe * 0.9 }
    case 'hang': return { face: TURN, mood: 'dragged', hang: 1, t: k * 1.257 }
    case 'poke': return { face: TURN, mood: 'poked', age: k * 0.7, t: 0.5 + k * 0.7 }
  }
}

/** The same for the acts. Everything that goes round has to end where it began. */
function poseForAct(clip: ActClip, i: number): Partial<Pose> & { face: number; breathe?: number; shake?: number } {
  const { n } = ACT_CLIPS[clip]
  const k = i / n
  const swing = n > 1 ? i / (n - 1) : 0
  const breathe = 0.03 * Math.cos(swing * Math.PI)
  const act = (o: Partial<Pose> & { breathe?: number; shake?: number }, name = clip as keyof Pose['do']) => ({ face: TURN, mood: 'act' as const, age: 9, do: doing(name), ...o })
  const slow = { t: 0.3 + swing * 1.4, breathe }
  if (isGesture(clip)) {
    const since = i / ACT_CLIPS[clip].fps
    return act({ t: since, since, motion: gesture(clip, since) })
  }
  switch (clip) {
    case 'pointSide': return act({ t: swing * 0.78 - 0.39, dir: 1 }, 'point')
    case 'pointUp': return act({ t: swing * 0.78 - 0.39, dir: 0, breathe, look: { x: 0, y: 0.8 } }, 'point')
    case 'wave': return act({ t: k * 0.6283 })
    case 'think': return act({ ...slow, since: 3 })
    case 'read': return act({ ...slow, since: 1, look: { x: 0, y: -0.7 } })
    case 'twirl': return act({ t: 0, since: k * 1.4, eyes: 0.25 })
    case 'dance': return act({ t: k * 1.1636, eyes: 0.25 })
    case 'toss': return act({ t: k * 1.5, since: k * 1.5, look: { x: 0, y: 0.6 } })
    case 'worry': return act({ t: k * 1.25, shake: 2 })
    case 'sleepy': return act({ t: k * 4.833, since: k * 4.6 })
    case 'sit': return act({ t: 0.6 + swing * 1.2, breathe })
    case 'listen': return act({ t: k * 1.848 })
    case 'shiver': return act({ t: 0.034 + k * 0.1366, shake: 2.4 })
    case 'dizzy': return act({ t: k * 1.366, since: 1 })
    case 'startle': return act({ t: 0, since: 0.04 + k * 0.4 })
    case 'stretch': return act({ t: 0.3, since: swing * 1.3, look: { x: 0, y: 0.5 } })
    case 'dream': return { face: TURN, mood: 'sleep', nap: 1, cap: 1, eyes: 0.08, t: 0.4 + swing * 2, breathe: breathe * 0.9 }
    default: return act(slow)
  }
}

/** Poses for the eight hand-made extra animations in `<id>.more.png`. */
function poseForMore(clip: MoreClip, i: number): Partial<Pose> & { face: number; breathe?: number; shake?: number } {
  const { n } = MORE_CLIPS[clip]
  const k = i / n
  const act = (o: Partial<Pose> & { breathe?: number; shake?: number }) => ({ face: TURN, mood: 'act' as const, age: 9, do: doing(clip), ...o })
  switch (clip) {
    case 'typing': return act({ t: k * (Math.PI * 2 / 7), look: { x: 0.14 * Math.sin(k * Math.PI * 2), y: -0.75 } })
    case 'hammer': return act({ t: k * (Math.PI * 2 / 7), look: { x: 0.25, y: -0.35 } })
    case 'draw': return act({ t: k * (Math.PI * 2 / 4.5), look: { x: 0.2 * Math.sin(k * Math.PI * 2), y: -0.65 } })
    case 'polish': return act({ t: k * (Math.PI * 2 / 7.5), eyes: 0.74, look: { x: 0.1, y: -0.45 } })
    case 'crawl': return act({ face: 0.95, t: k * (Math.PI * 2 / 6.5), look: { x: 0.2, y: 0.1 } })
    case 'slip': return act({ t: k * 0.75, since: 0.08 + k * 0.95, eyes: 1, look: { x: 0, y: 0.7 } })
    case 'roll': return act({ face: 0.85, t: k * 0.9, since: k * 0.9, eyes: 0.25 })
    case 'sleepwalk': return act({ face: 0.9, t: k * (Math.PI * 2 / 2.1), cap: 1, eyes: 0.08, look: { x: 0, y: 0 } })
    case 'embarrassed': return act({ t: k * (Math.PI * 2 / 4.2), eyes: 0.82, look: { x: -0.45, y: -0.35 } })
    case 'proud': return act({ t: k * (Math.PI * 2 / 2.6), eyes: 0.25, look: { x: 0, y: 0.25 } })
    case 'confused': return act({ t: k * (Math.PI * 2 / 2.6), eyes: 0.92, look: { x: 0.35, y: 0.35 } })
    case 'suspicious': return act({ t: k * (Math.PI * 2 / 1.6), eyes: 0.46, look: { x: 0.6 * Math.sin(k * Math.PI * 2), y: 0.08 } })
    case 'wakeup': return act({ t: k * 2.2, since: k * 2.2, eyes: i < 2 ? 0.08 : i < 4 ? 0.5 : 1, look: { x: 0, y: i < 2 ? -0.3 : 0.25 } })
    case 'snore': return act({ t: k * (Math.PI * 2 / 2.4), cap: 1, eyes: 0.08, look: { x: 0, y: 0 } })
    case 'gaming': return act({ t: k * (Math.PI * 2 / 7.5), eyes: 0.9, look: { x: 0.14 * Math.sin(k * Math.PI * 2), y: -0.45 } })
  }
}

const idShader = (color: THREE.ColorRepresentation) => new THREE.ShaderMaterial({
  blending: THREE.NoBlending, side: THREE.DoubleSide, vertexColors: true,
  uniforms: { a: { value: 0 }, b: { value: 0 }, mode: { value: 0 }, flat_: { value: -1 }, ca: { value: new THREE.Color(color) }, cb: { value: new THREE.Color(color) }, warm: { value: 1 }, t: { value: 0 } },
  vertexShader: `varying vec3 n, vc, w; varying vec2 q; varying float z; void main() {
    #ifdef USE_COLOR
      vc = color;
    #endif
    w = position; vec4 p = modelViewMatrix * vec4(position, 1.0); vec4 c = modelViewMatrix * vec4(0.0, 0.46, 0.0, 1.0); q = p.xy - c.xy; z = -p.z; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec3 n, vc, w; varying vec2 q; varying float z; uniform float a, b, mode, flat_, warm, t; uniform vec3 ca, cb; void main() {
    vec3 N = normalize(n) * (gl_FrontFacing ? 1.0 : -1.0); vec3 L = normalize(vec3(-0.5, 0.72, 0.62));
    float tone = 0.5 + 0.5 * dot(N, L); float s = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 90.0); float id = a;
    if (mode == 1.0) id = distance(vc, ca) < distance(vc, cb) ? a : b;
    if (mode == 2.0) { float h = (q.y + 0.27) / (0.56 + 0.1 * warm); float d = abs(q.x) - 0.4 * sqrt(max(h, 0.0)) * pow(max(1.0 - h, 0.0), 1.15); tone = 0.15 + 0.85 * N.z * N.z - 0.12 * N.x; if (d < 0.0 && h > 0.0 && h < 1.0) { id = b; tone = 0.6; } }
    if (mode == 3.0) { float d = length(w.xz); if (d > 1.13) discard; tone = mod(d * 3.2 - t, 1.0) < 0.3 ? 0.95 : 0.6; s = 0.0; }
    if (flat_ >= 0.0) { tone = flat_; s = 0.0; }
    gl_FragColor = vec4(id / 255.0, tone, clamp((z - 3.5) / 5.0, 0.0, 1.0), 0.5 + 0.5 * s); }`,
})

let state: RootState | null = null
let pose: Pose
let holder: THREE.Group
function Stage({ children }: { children: React.ReactNode }) {
  const p = useMemo(newPose, [])
  pose = p
  return <PoseNow value={p}><group ref={(g) => { if (g) holder = g }}>{children}</group></PoseNow>
}
let root: Root | null = null
async function mount(body: React.ReactNode) {
  root?.unmount()
  state = null
  root = createRoot(document.getElementById('root')!)
  root.render(<Canvas key={Math.random()} frameloop="never" camera={{ position: [0, 1.62, 6.2], fov: 31, near: 1, far: 20 }} onCreated={(s) => { s.camera.lookAt(0, 1.24, 0); s.camera.updateMatrixWorld(); state = s }}><Stage>{body}</Stage></Canvas>)
  const end = Date.now() + 20_000
  while (!state || !holder?.children.length) {
    if (Date.now() > end) throw new Error('The 3D view did not start. WebGL may be missing.')
    await new Promise((r) => setTimeout(r, 20))
  }
  await new Promise((r) => setTimeout(r, 60))
}

/** Numbers every surface by its colour, so that the picture can be put together from a small palette. */
class Paint {
  looks: Look[] = []
  private meshes = new Map<THREE.Mesh, THREE.ShaderMaterial>()
  id(name: string, look: Omit<Look, 'name'>) { let i = this.looks.findIndex((l) => l.name === name); if (i < 0) i = this.looks.push({ name, ...look }) - 1; return i + 1 }
  dress(scene: THREE.Object3D) {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      let m = this.meshes.get(o)
      const mat = o.userData.was ??= o.material
      if (!m) { m = idShader('#fff'); m.vertexColors = !!mat.vertexColors; this.meshes.set(o, m) }
      const u = m.uniforms as Record<string, { value: any }>
      const tip = o.geometry.userData as { color?: string; tip?: string }
      if (o.name === 'glass') {
        const lit = mat.uniforms.warm.value > 0.6
        u.mode!.value = 2; u.warm!.value = mat.uniforms.warm.value
        u.a!.value = lit ? this.id('glass', { color: '#ffb245', light: '#ffc968', shade: '#f08a2c', dark: '#b4571d' }) : this.id('glass-off', { color: '#a86f42', light: '#bb8350', shade: '#8a5637', dark: '#5f3a29' })
        u.b!.value = lit ? this.id('flame', { color: '#fff1c4', light: '#fff1c4', shade: '#fff1c4', dark: '#ffdf94' }) : this.id('flame-off', { color: '#cf9a63', light: '#cf9a63', shade: '#cf9a63', dark: '#a86f42' })
      } else if (o.name === 'water') {
        u.mode!.value = 3; u.t!.value = (mat.uniforms.t.value * 0.4) % 1
        u.a!.value = this.id('water', { color: '#2b8c9c', light: '#a8dfe4', shade: '#2b8c9c', dark: '#2b8c9c', soft: true })
      } else if (tip.tip) {
        const hex = (h: string) => '#' + new THREE.Color(h).getHexString()
        u.mode!.value = 1; u.ca!.value.set(tip.color!); u.cb!.value.set(tip.tip)
        u.a!.value = this.id(hex(tip.color!), { color: tip.color! }); u.b!.value = this.id(hex(tip.tip), { color: tip.tip })
      } else if (mat instanceof THREE.MeshBasicMaterial) {
        const { r, g, b } = mat.color
        const k = Math.max(r, g, b)
        const red = g < r * 0.4
        u.flat_!.value = k > 0.85 ? 0.95 : k > 0.55 ? 0.6 : 0.2
        u.a!.value = red ? this.id('bulb', { color: '#d8432f', light: '#ff7a55', shade: '#7a2a28', dark: '#5a1f22' }) : this.id('lamp', { color: '#ffd873', light: '#fff0b4', shade: '#b98a4c', dark: '#7d5a35' })
      } else {
        const c = mat.color ? '#' + mat.color.getHexString() : '#12181a'
        u.a!.value = this.id(c, { color: c })
      }
      o.material = m
    })
  }
  undress(scene: THREE.Object3D) { scene.traverse((o) => { if (o instanceof THREE.Mesh && o.userData.was) o.material = o.userData.was }) }
}

const show = (o: THREE.Object3D | undefined, on: boolean) => { if (o) o.visible = on }
function shoot(n: number) {
  const { gl, scene, camera } = state!
  const size = n * SUB
  const target = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const cam = (camera as THREE.PerspectiveCamera).clone()
  cam.aspect = 1; cam.updateProjectionMatrix()
  gl.setRenderTarget(target); gl.setClearColor(0, 0); gl.clear(); gl.render(scene, cam)
  const px = new Uint8Array(size * size * 4)
  gl.readRenderTargetPixels(target, 0, 0, size, size, px)
  gl.setRenderTarget(null); target.dispose()
  return px
}
/** Middle and width, in cells, of whatever has this number. */
function find(px: Uint8Array, n: number, id: number): [number, number, number] | 0 {
  const size = n * SUB
  let c = 0, sx = 0, sy = 0, lo = size, hi = 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (px[(y * size + x) * 4] === id) { c++; sx += x; sy += y; lo = Math.min(lo, x); hi = Math.max(hi, x) }
  if (c < SUB * SUB * 0.9) return 0
  const r = (v: number) => Math.round(v * 10) / 10
  return [r(sx / c / SUB + 0.5 / SUB), r(n - sy / c / SUB - 0.5 / SUB), r((hi - lo + 1) / SUB)]
}

async function bakeBody(id: keyof typeof BODY, n: number, mode: boolean | 'more' | 'gestures' = false) {
  const Body = BODY[id]
  await mount(<Body />)
  const paint = new Paint()
  const sheet = document.createElement('canvas')
  const count = mode === 'gestures' ? GESTURE_FRAMES : mode === 'more' ? MORE_FRAMES : mode ? ACT_FRAMES : FRAMES
  sheet.width = n * COLUMNS; sheet.height = n * Math.ceil(count / COLUMNS)
  const ctx = sheet.getContext('2d')!
  const faces: Face[] = []
  let held: [number, number] = [0, 0]
  let at = 0
  const all = mode === 'more'
    ? MORE_ORDER.flatMap((clip) => Array.from({ length: MORE_CLIPS[clip].n }, (_, i) => ({ clip: clip as string, i, how: poseForMore(clip, i) })))
    : mode
      ? (mode === 'gestures' ? [...gestures] : ACT_ORDER).flatMap((clip) => Array.from({ length: ACT_CLIPS[clip].n }, (_, i) => ({ clip: clip as string, i, how: poseForAct(clip, i) })))
      : ORDER.flatMap((clip) => Array.from({ length: CLIPS[clip].n }, (_, i) => ({ clip: clip as string, i, how: { shake: 1, ...poseFor(clip, i) } })))
  for (const { clip, i, how } of all) {
    const { scene, advance, camera } = state!
    const { face, breathe = 0, shake = 1, ...p } = how
    Object.assign(pose, newPose(), { dt: 0 }, p)
    const s = stance(pose, false)
    holder.pivot = rollPivot(pose.do.roll)
    // Leave room for the swinging tool and the full silhouette during turns and falls.
    ;(camera as THREE.PerspectiveCamera).zoom = clip === 'hammer' ? 0.74 : clip === 'faint' || clip === 'roll' ? 0.84 : 1
    holder.position.set(s.shift, s.hop, 0); holder.scale.set(s.wide, s.tall + breathe, s.wide); holder.rotation.set(s.pitch, face * (0.6 + 0.45 * pose.walking) + s.spin, s.lean * shake)
    advance(0)
    scene.updateMatrixWorld(true)
    const get = (name: string) => scene.getObjectByName(name)
    const eyes = get('eyes')!, mouth = get('mouth'), cheeks = get('cheeks')
    if (clip === 'hold' && !i) { const v = get('held')!.getWorldPosition(new THREE.Vector3()).project(camera); held = [Math.round((v.x + 1) / 2 * n), Math.round((1 - v.y) / 2 * n)] }
    show(get('held'), false); show(get('glow'), false)
    // On top of a widget there is no water.
    if (mode === true) show(get('water'), clip !== 'sit' && clip !== 'peek')
    scene.traverse((o) => { if (o.name === 'brow') o.visible = false })
    paint.dress(scene)
    // First pass: where is the face? Second pass: the body without it.
    const mark = (o: THREE.Object3D | undefined, v: number) => o?.traverse((x) => { if (x instanceof THREE.Mesh) { const u = (x.material as THREE.ShaderMaterial).uniforms; u.a!.value = v; u.mode!.value = 0 } })
    const stalks = eyes.children[0]!.children[0]!.children.length > 1
    const shut = eyes.children.map((e) => { const c = [e.children[0]!.visible, e.children[1]!.visible]; e.children[0]!.visible = true; e.children[1]!.visible = false; return c })
    eyes.children.forEach((e, k) => { if (!stalks) e.children[0]!.scale.set(1, 1, 1); mark(e.children[0]!, 250 + k) })
    mark(mouth, 252)
    cheeks?.children.forEach((c, k) => mark(c, 253 + k))
    const seen = shoot(n)
    faces.push({ eyes: [find(seen, n, 250), find(seen, n, 251)], mouth: ((m) => (m ? [m[0], m[1]] as [number, number] : 0))(find(seen, n, 252)) })
    const blush = [find(seen, n, 253), find(seen, n, 254)]
    paint.dress(scene)
    show(mouth, false); show(cheeks, false)
    if (stalks) { eyes.children.forEach((e) => { show(e.children[0]!.children[1], false) }) } else show(eyes, false)
    const cells = vote(shoot(n), n, SUB)
    outlined(ctx, cells, paint.looks, n, (at % COLUMNS) * n, Math.floor(at / COLUMNS) * n, blush, id === 'pinch' ? '#ffd9c7' : '#ff5b3a')
    show(mouth, true); show(cheeks, true); show(eyes, true)
    eyes.children.forEach((e, k) => { [e.children[0]!.visible, e.children[1]!.visible] = shut[k] as [boolean, boolean]; if (stalks) show(e.children[0]!.children[1], true) })
    paint.undress(scene)
    at++
  }
  // The picker shows the first picture with its face on.
  const portrait = document.createElement('canvas')
  portrait.width = portrait.height = n
  const pc = portrait.getContext('2d')!
  pc.drawImage(sheet, 0, 0, n, n, 0, 0, n, n)
  drawFace(pc, faces[0]!, { look: { x: 0, y: 0 }, eyes: 1, joy: 0, nap: 0, said: 0 }, id === 'pinch' ? '#ff7352' : undefined)
  return { png: sheet.toDataURL('image/png'), portrait: portrait.toDataURL('image/png'), faces, held }
}

const KINDS: NotifKind[] = ['info', 'deadline', 'money', 'success', 'warning', 'weather']
/** Things to hold, each in four positions of a gentle wave. */
async function bakeThings(n: number, box: number) {
  await mount(<group position={[0, 1.24, 0]}><Held position={[0, 0, 0]} /></group>)
  const paint = new Paint()
  const sheet = document.createElement('canvas')
  sheet.width = box * 4; sheet.height = box * KINDS.length
  const ctx = sheet.getContext('2d')!
  for (const [k, kind] of KINDS.entries()) for (let i = 0; i < 4; i++) {
    const { scene, advance } = state!
    Object.assign(pose, newPose(), { dt: 0, carrying: 1, kind, t: 0.2 + i * 0.5 })
    advance(0); scene.updateMatrixWorld(true)
    paint.dress(scene)
    const cells = vote(shoot(n), n, SUB)
    const big = document.createElement('canvas'); big.width = big.height = n
    outlined(big.getContext('2d')!, cells, paint.looks, n, 0, 0, [], '')
    ctx.drawImage(big, (n - box) / 2, (n - box) / 2, box, box, i * box, k * box, box, box)
    paint.undress(scene)
  }
  return sheet.toDataURL('image/png')
}
Object.assign(window, { bakeBody, bakeThings })
