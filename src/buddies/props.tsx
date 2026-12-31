import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Worn } from '../crew/Worn'
import * as THREE from 'three'
import type { Act } from './brain'
import { box, clay, horn, turned, useClay, usePose } from './parts'
import { yawn, type Pose } from './pose'

/** The small things that come out for an act: a nightcap, headphones, a book, an umbrella. */

type P3 = [number, number, number]
const sin = Math.sin
const extension = new THREE.Matrix4()
const show = (o: THREE.Object3D | null, k: number) => { if (o) { o.visible = k > 0.03; o.scale.setScalar(Math.max(0.001, k)) } }
const starShape = (R: number, depth: number) => {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) { const r = i % 2 ? R * 0.48 : R; const a = (i / 10) * Math.PI * 2 + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, sin(a) * r) }
  s.closePath()
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: R * 0.1, bevelThickness: R * 0.1, bevelSegments: 3 }).center()
}

export interface Reach { shoulder: P3; hand: P3; side: 1 | -1; to: Partial<Record<Act, (pose: Pose, side: 1 | -1) => P3 | null>> }
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Q = new THREE.Quaternion()
/** Brings a hand to where the act needs it. The shoulder gives way a little when the arm alone is too short. */
export function reach(arm: THREE.Object3D | null, pose: Pose, { shoulder, hand, side, to }: Reach) {
  if (!arm) return
  let all = 0
  C.set(0, 0, 0)
  for (const k of Object.keys(to) as Act[]) {
    const w = pose.do[k] * (k === 'sleepy' ? yawn(pose) : 1)
    const p = w > 0.01 ? to[k]!(pose, side) : null
    if (p) { all += w; C.addScaledVector(A.set(...p), w) }
  }
  const motion = pose.motion
  const target = motion && (pose.dir === side ? motion.near : motion.far)
  if (motion && target && motion.reach > 0) {
    const [x, y, z] = target
    all += motion.reach
    C.addScaledVector(A.set(x * pose.dir, y - (arm.parent?.position.y ?? 0), z), motion.reach)
  }
  arm.position.set(...shoulder)
  arm.scale.setScalar(1)
  for (const part of arm.children) part.matrixAutoUpdate = true
  if (!all) return
  const k = Math.min(1, all)
  C.multiplyScalar(1 / all).sub(A.set(...shoulder))
  B.set(...hand)
  const far = C.length(), long = B.length()
  arm.quaternion.slerp(Q.setFromUnitVectors(B.normalize(), A.copy(C).normalize()), k)
  if (target && motion!.reach > 0) {
    // Stretch along the limb, leaving its width and the shoulder attachment intact.
    const stretch = 1 + (Math.max(.52, far / long) - 1) * k
    // First mesh is the limb. Move the palm or claw with its tip without deforming it.
    const { x, y, z } = B, d = stretch - 1
    extension.set(
      1 + d*x*x, d*x*y, d*x*z, 0,
      d*y*x, 1 + d*y*y, d*y*z, 0,
      d*z*x, d*z*y, 1 + d*z*z, 0,
      0, 0, 0, 1)
    for (const part of arm.children) {
      part.updateMatrix()
      part.matrixAutoUpdate = false
      if (part === arm.children[0]) part.matrix.premultiply(extension)
      else part.matrix.setPosition(A.copy(part.position).addScaledVector(B, long * d))
    }
    return
  }
  const size = Math.min(1.25, Math.max(0.82, far / long))
  arm.scale.setScalar(1 + (size - 1) * k)
  arm.position.addScaledVector(C, (Math.max(0, far - long * size) / far) * k)
}

/** What sits on or around a head. Goes inside whatever the head moves with. */
export function HeadKit({ top, r, ears, ear, side = 0.5 }: { /** Where a cap sits, and how wide it is there. */ top: P3; r: number; /** Half the width of the headphones, how high they reach above the ears, and how big a cup is. */ ears: [w: number, h: number, cup: number]; ear: P3; /** How far out the drop and the notes are. */ side?: number }) {
  const pose = usePose()
  const cloth = useClay('#4a64b8', 0.7, 0, 0.15)
  const cream = useClay('#fff8e8', 0.75, 0, 0.1)
  const dark = useClay('#26343d', 0.4, 0, 0.7)
  const red = useClay('#ea4a3f', 0.4)
  const gold = useClay('#ffc23d', 0.26, 0.3)
  const water = useClay('#6fc3ee', 0.15, 0, 1)
  const [cap, phones, stars, drop, note, dots, qmark] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Mesh>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const [w, h, cup] = ears
  const geo = useMemo(() => ({
    cap: horn([[0, -0.06, 0], [0, r * 0.7, 0], [r * 0.45, r * 1.25, 0.04], [r * 1.15, r * 1.1, 0.1], [r * 1.5, r * 0.55, 0.14]], r * 1.02, r * 0.16, 1.15, 28, 40),
    trim: new THREE.TorusGeometry(r, r * 0.2, 16, 48).rotateX(Math.PI / 2),
    band: new THREE.TorusGeometry(1, 0.045 / Math.max(w, 0.3), 12, 48, Math.PI).scale(w, h, Math.max(w, 0.3)),
    cup: new THREE.CylinderGeometry(cup, cup, cup * 0.62, 28).rotateZ(Math.PI / 2), pad: new THREE.CylinderGeometry(cup * 0.82, cup * 0.82, cup * 0.72, 28).rotateZ(Math.PI / 2),
    star: starShape(0.13, 0.035), drop: turned([[0, -0.09], [0.06, -0.06], [0.072, -0.005], [0.035, 0.075], [0, 0.14]], 24), flag: horn([[0, 0, 0], [0.08, -0.05, 0], [0.1, -0.14, 0]], 0.03, 0.015, 1, 8, 12),
    qhook: horn([[-0.08, 0.18, 0], [-0.04, 0.27, 0], [0.06, 0.27, 0], [0.09, 0.18, 0], [0.01, 0.1, 0], [0.0, 0.02, 0]], 0.038, 0.034, 1, 10, 22),
  }), [r, w, h, cup])
  useFrame(() => {
    const { t, since, do: a } = pose
    show(cap.current, Math.max(pose.cap, a.sleepy, a.sleepwalk, a.snore))
    if (cap.current) cap.current.rotation.z = 0.04 * sin(t * 1.5)
    show(phones.current, a.listen)
    show(stars.current, a.dizzy)
    // They go round but keep facing you.
    if (stars.current) { stars.current.rotation.y = t * 4.6; for (const s of stars.current.children) s.rotation.y = -t * 4.6 }
    show(drop.current, a.worry)
    if (drop.current) drop.current.position.y = ear[1] + 0.34 - 0.16 * ((t * 0.8) % 1)
    show(note.current, a.listen)
    if (note.current) { const k = (t * 0.55 + 0.35) % 1; note.current.position.set(ear[0] + side + 0.3 + 0.07 * sin(t * 3), ear[1] + 0.3 + k * 0.5, ear[2] + 0.1); note.current.scale.multiplyScalar(Math.max(0.01, Math.min(1, sin(k * Math.PI) * 1.9))) }
    show(dots.current, a.think)
    dots.current?.children.forEach((d, i) => d.scale.setScalar(since > 8.9 ? 1 : THREE.MathUtils.smoothstep((since % 3.4) - 0.25 * i, 0.1, 0.35) * (1 + 0.08 * sin(t * 3 + i))))
    show(qmark.current, a.confused)
    if (qmark.current) {
      qmark.current.position.set(ear[0] + side + 0.24, ear[1] + 0.56 + 0.08 * sin(t * 3.4), ear[2] + 0.08)
      qmark.current.rotation.z = -0.18 + 0.2 * sin(t * 2.6)
    }
  })
  return (
    <group name="kit">
      <Worn top={top} r={r} ear={ear} ears={ears} side={side} />
      <group ref={cap} position={top} visible={false}><mesh geometry={geo.cap} material={cloth} /><mesh geometry={geo.trim} material={cream} /><mesh material={cream} position={[r * 1.52, r * 0.42, 0.15]}><sphereGeometry args={[r * 0.27, 20, 16]} /></mesh></group>
      <group ref={phones} position={ear} visible={false}><mesh geometry={geo.band} material={dark} />{[-1, 1].map((s) => <group key={s} position={[s * w, 0, 0]}><mesh geometry={geo.pad} material={dark} /><mesh geometry={geo.cup} material={red} position={[s * cup * 0.22, 0, 0]} /></group>)}</group>
      <group ref={stars} position={[top[0], top[1] + r * 0.9, top[2]]} visible={false}>{[0, 1, 2].map((i) => <mesh key={i} geometry={geo.star} material={gold} position={[Math.cos((i / 3) * 6.283) * (r + 0.2), 0.03 * i, sin((i / 3) * 6.283) * (r + 0.2)]} />)}</group>
      <mesh ref={drop} geometry={geo.drop} material={water} position={[ear[0] + side + 0.12, ear[1] + 0.3, ear[2] + 0.22]} visible={false} />
      <group ref={note} visible={false}><mesh material={dark} scale={[1.25, 0.9, 0.8]} rotation-z={0.35}><sphereGeometry args={[0.06, 18, 14]} /></mesh><mesh material={dark} position={[0.06, 0.13, 0]}><cylinderGeometry args={[0.014, 0.014, 0.26, 8]} /></mesh><mesh geometry={geo.flag} material={dark} position={[0.06, 0.26, 0]} /></group>
      <group ref={dots} position={[ear[0] + side + 0.14, ear[1] + 0.42, ear[2]]} visible={false}>{[[0, 0, 0.045], [0.12, 0.16, 0.07], [0.3, 0.36, 0.125]].map(([x, y, q], i) => <mesh key={i} material={cream} position={[x!, y!, 0]}><sphereGeometry args={[q, 20, 16]} /></mesh>)}</group>
      <group ref={qmark} visible={false}><mesh geometry={geo.qhook} material={gold} /><mesh material={gold} position={[0, -0.07, 0]}><sphereGeometry args={[0.042, 14, 12]} /></mesh></group>
    </group>
  )
}

/** What is held in front of the body or above it. */
export function HandKit({ book, pole, star }: { book: P3; /** Where the hand holds the umbrella. */ pole: P3; star: P3 }) {
  const pose = usePose()
  const red = useClay('#ea4a3f', 0.42)
  const { teal, cream } = useMemo(() => { const both = { teal: clay('#2f7f88', 0.42), cream: clay('#fff8e8', 0.55, 0, 0.3) }; both.teal.side = both.cream.side = THREE.DoubleSide; return both }, [])
  const wood = useClay('#8a5a35', 0.5)
  const gold = useClay('#ffc23d', 0.26, 0.3)
  const steel = useClay('#556b78', 0.3, 0.65, 0.4)
  const screen = useClay('#8bdcf0', 0.18, 0.1, 0.8)
  const cloth = useClay('#ffd166', 0.72, 0, 0.1)
  const bubbleMat = useClay('#cfefff', 0.12, 0, 1)
  const padMat = useClay('#26343d', 0.42, 0.1, 0.6)
  const green = useClay('#4fb477', 0.35)
  const blue = useClay('#4a86e8', 0.35)
  const [shut, leaf, brolly, ball, laptop, mallet, pad, pencil, glasses, rag, bubble, gamepad] = [
    useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Mesh>(null),
    useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null),
    useRef<THREE.Group>(null), useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null), useRef<THREE.Group>(null),
  ]
  const dome = useRef<THREE.Group>(null)
  const geo = useMemo(() => {
    // Eight panels, every other one in cream, on a shallow dome.
    const panel = (i: number) => new THREE.SphereGeometry(0.98, 14, 12, (i / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI * 0.42)
    return {
      cover: box(0.42, 0.52, 0.035, 0.014).translate(0.21, 0, 0), pages: box(0.38, 0.47, 0.04, 0.014).translate(0.2, 0, 0), leaf: box(0.36, 0.45, 0.008, 0.003).translate(0.19, 0, 0),
      panels: Array.from({ length: 8 }, (_, i) => panel(i).scale(1, 0.62, 1).translate(0, -0.62, 0)),
      hook: horn([[0, 0.12, 0], [0, 0, 0], [0.05, -0.08, 0], [0.12, -0.05, 0]], 0.035, 0.035, 1, 10, 16), star: starShape(0.2, 0.06),
      deck: box(0.72, 0.05, 0.46, 0.016), lid: box(0.72, 0.46, 0.04, 0.014), keys: box(0.58, 0.018, 0.24, 0.006),
      board: box(0.68, 0.52, 0.035, 0.012), paper: box(0.58, 0.42, 0.015, 0.005),
      lens: new THREE.TorusGeometry(0.14, 0.024, 10, 28),
      controller: box(0.54, 0.26, 0.12, 0.05),
    }
  }, [])
  // It leans over so that the middle is above the head and not above the hand.
  const { long, lean, level } = useMemo(() => { const v = new THREE.Vector3(0.1 - pole[0], 2.52 - pole[1], 0.02 - pole[2]); const long = v.length(); const lean = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return { long, lean, level: lean.clone().invert().slerp(new THREE.Quaternion(), 0.25) } }, [pole])
  useFrame(() => {
    const { t, since, do: a } = pose
    show(shut.current, a.read)
    if (leaf.current) { const k = since > 8.9 ? 0 : THREE.MathUtils.smootherstep((since % 3) / 0.7, 0, 1); leaf.current.visible = k > 0 && k < 1; leaf.current.rotation.y = -0.35 - k * (Math.PI - 0.7) }
    show(brolly.current, a.umbrella)
    if (dome.current) dome.current.rotation.z = 0.05 * sin(t * 1.9)
    show(ball.current, a.toss)
    if (ball.current) { const k = since > 8.9 ? 0.5 : Math.max(0, Math.min(1, ((since % 1.5) - 0.35) / 1)); ball.current.position.set(star[0], star[1] + 4 * k * (1 - k) * 0.95, star[2]); ball.current.rotation.set(0, 0, k * Math.PI * 2) }
    show(laptop.current, a.typing)
    if (laptop.current) laptop.current.position.set(book[0], book[1] - 0.04 + 0.015 * sin(t * 14), book[2] + 0.06)
    show(mallet.current, a.hammer)
    if (mallet.current) {
      const swing = Math.sin(t * 7)
      mallet.current.position.set(pole[0] - 0.06, pole[1] + 0.26, pole[2] + 0.52)
      mallet.current.rotation.set(-0.2 + 1.05 * Math.max(-0.5, swing), 0, -0.25)
    }
    show(pad.current, a.draw)
    if (pad.current) pad.current.position.set(book[0] - 0.06, book[1] + 0.06, book[2] + 0.06)
    show(pencil.current, a.draw)
    if (pencil.current) {
      pencil.current.position.set(book[0] + 0.08 + 0.14 * sin(t * 6), book[1] + 0.08 + 0.09 * Math.cos(t * 4.5), book[2] + 0.14)
      pencil.current.rotation.set(0.5, 0, -0.55 + 0.14 * sin(t * 6))
    }
    show(glasses.current, a.polish)
    if (glasses.current) glasses.current.position.set(book[0], book[1] + 0.18, book[2] + 0.04)
    show(rag.current, a.polish)
    if (rag.current) rag.current.position.set(book[0] + 0.15 + 0.06 * Math.cos(t * 7.5), book[1] + 0.18 + 0.06 * sin(t * 7.5), book[2] + 0.09)
    show(bubble.current, a.snore)
    if (bubble.current) {
      const swell = 0.65 + 0.45 * Math.max(0, sin(t * 2.4))
      bubble.current.position.set(book[0] + 0.18, book[1] + 0.28, book[2] - 0.14)
      bubble.current.scale.setScalar(Math.max(0.01, a.snore * swell))
    }
    show(gamepad.current, a.gaming)
    if (gamepad.current) {
      gamepad.current.position.set(book[0], book[1] + 0.06 + 0.025 * sin(t * 11), book[2] - 0.04)
      gamepad.current.rotation.set(-0.32, 0, 0.08 * sin(t * 7.5))
    }
  })
  return (
    <group name="hands">
      <group ref={shut} position={book} rotation-x={-0.5} visible={false}>
        {[1, -1].map((s) => <group key={s} rotation-y={s > 0 ? 0.35 : Math.PI - 0.35}><mesh geometry={geo.cover} material={red} position={[0, 0, s * 0.03]} /><mesh geometry={geo.pages} material={cream} position={[0, 0.0, -s * 0.004]} /></group>)}
        <group ref={leaf} visible={false}><mesh geometry={geo.leaf} material={cream} /></group>
      </group>
      <group ref={brolly} position={pole} quaternion={lean} visible={false}>
        <mesh material={wood} position={[0, long / 2, 0]}><cylinderGeometry args={[0.022, 0.022, long, 12]} /></mesh>
        <mesh geometry={geo.hook} material={wood} position={[0, -0.12, 0]} />
        <group position={[0, long, 0]} quaternion={level}><group ref={dome}>{geo.panels.map((g, i) => <mesh key={i} geometry={g} material={i % 2 ? cream : teal} />)}</group></group>
        <mesh material={wood} position={[0, long + 0.07, 0]}><sphereGeometry args={[0.04, 14, 10]} /></mesh>
      </group>
      <mesh ref={ball} geometry={geo.star} material={gold} visible={false} />
      <group ref={laptop} visible={false}>
        <mesh geometry={geo.deck} material={steel} />
        <mesh geometry={geo.keys} material={teal} position={[0, 0.03, 0.06]} />
        <group position={[0, 0.02, -0.22]} rotation-x={-0.36}>
          <mesh geometry={geo.lid} material={steel} position={[0, 0.22, 0]} />
          <mesh position={[0, 0.22, 0.022]} material={screen}><planeGeometry args={[0.58, 0.34]} /></mesh>
        </group>
      </group>
      <group ref={mallet} visible={false}>
        <mesh material={wood} position={[0, 0.24, 0]}><cylinderGeometry args={[0.035, 0.035, 0.54, 12]} /></mesh>
        <mesh material={steel} position={[0, 0.52, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.11, 0.11, 0.34, 16]} /></mesh>
      </group>
      <group ref={pad} rotation-x={-0.35} rotation-y={0.22} visible={false}>
        <mesh geometry={geo.board} material={wood} />
        <mesh geometry={geo.paper} material={cream} position={[0, 0, 0.022]} />
      </group>
      <group ref={pencil} visible={false}>
        <mesh material={gold} position={[0, 0.14, 0]}><cylinderGeometry args={[0.032, 0.032, 0.32, 12]} /></mesh>
        <mesh material={red} position={[0, 0.31, 0]}><cylinderGeometry args={[0.032, 0.032, 0.05, 12]} /></mesh>
        <mesh material={wood} position={[0, -0.05, 0]} rotation-x={Math.PI}><coneGeometry args={[0.032, 0.09, 12]} /></mesh>
      </group>
      <group ref={glasses} visible={false}>
        <mesh geometry={geo.lens} material={steel} position={[-0.16, 0, 0]} />
        <mesh geometry={geo.lens} material={steel} position={[0.16, 0, 0]} />
        <mesh material={steel} position={[0, 0.02, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.018, 0.018, 0.1, 8]} /></mesh>
      </group>
      <mesh ref={rag} material={cloth} scale={[1.1, 0.9, 0.35]} visible={false}><sphereGeometry args={[0.11, 16, 12]} /></mesh>
      <mesh ref={bubble} material={bubbleMat} visible={false}><sphereGeometry args={[0.18, 22, 18]} /></mesh>
      <group ref={gamepad} visible={false}>
        <mesh geometry={geo.controller} material={padMat} />
        <mesh material={cream} position={[-0.15, 0.0, 0.068]}><boxGeometry args={[0.11, 0.035, 0.025]} /></mesh>
        <mesh material={cream} position={[-0.15, 0.0, 0.068]}><boxGeometry args={[0.035, 0.11, 0.025]} /></mesh>
        <mesh material={red} position={[0.18, 0.0, 0.068]}><sphereGeometry args={[0.028, 12, 10]} /></mesh>
        <mesh material={gold} position={[0.12, 0.0, 0.068]}><sphereGeometry args={[0.028, 12, 10]} /></mesh>
        <mesh material={green} position={[0.15, -0.045, 0.068]}><sphereGeometry args={[0.028, 12, 10]} /></mesh>
        <mesh material={blue} position={[0.15, 0.045, 0.068]}><sphereGeometry args={[0.028, 12, 10]} /></mesh>
      </group>
    </group>
  )
}

/** A signal flag on a short staff that ends in an arrow. For the one buddy without arms. */
export function Pennant({ at }: { at: [x: number, y: number, z: number] }) {
  const pose = usePose()
  const iron = useClay('#24404a', 0.4, 0.1, 0.7)
  const gold = useClay('#ffc23d', 0.35, 0.1)
  const all = useRef<THREE.Group>(null)
  const tip = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-0.24, 0).lineTo(-0.07, 0.03).lineTo(-0.07, -0.02).lineTo(0.07, -0.02).lineTo(0.07, 0.03).lineTo(0.24, 0).lineTo(0, 0.34).closePath()
    return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.02, bevelSegments: 3 }).translate(0, 0, -0.025)
  }, [])
  useFrame(() => {
    const { t, do: a } = pose
    const k = Math.max(a.point, a.wave)
    show(all.current, k)
    const side = a.point > a.wave && pose.dir < 0 ? -1 : 1
    const turn = a.point > a.wave ? (pose.dir ? 1.45 : 0.06) + 0.05 * sin(t * 4) : 0.5 + 0.38 * sin(t * 10)
    all.current?.position.set(side * at[0], at[1], at[2])
    if (all.current) all.current.rotation.z = -side * turn
  })
  return <group ref={all} visible={false}><mesh material={iron} position={[0, 0.2, 0]}><cylinderGeometry args={[0.028, 0.034, 0.46, 14]} /></mesh><mesh geometry={tip} material={gold} position={[0, 0.4, 0]} /></group>
}
