import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { rollPivot } from '../buddies/pivot'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { useLook } from '../app/theme'
import { pace, ratio } from '../backgrounds/pace'
import { BODY } from '../buddies/bodies'
import { PoseNow } from '../buddies/parts'
import { stance } from '../buddies/pose'
import type { Mate } from './move'
import { useCrew, wearOf } from './state'
import { WearNow } from './Worn'

export interface Live { m: Mate; cell: { current: number }; canvas: HTMLCanvasElement | null; drawn: number }

/** One picture maker for everybody. It draws them one after the other and copies each into its own small canvas, because a browser only allows a few canvases like this at a time. */
function Prints({ all, still }: { all: Live[]; still: boolean }) {
  const { gl, scene, camera, size, viewport } = useThree()
  const { theme } = useLook()
  const crew = useCrew()
  const groups = useRef(new Map<Mate, THREE.Group>())
  useLayoutEffect(() => {
    const maker = new THREE.PMREMGenerator(gl), room = new RoomEnvironment(), light = maker.fromScene(room, 0.03)
    scene.environment = light.texture
    return () => { scene.environment = null; light.dispose(); room.dispose(); maker.dispose() }
  }, [gl, scene])
  useLayoutEffect(() => { scene.environmentIntensity = theme.dark ? 0.62 : 0.8 }, [scene, theme])
  useFrame((_, __) => {
    const now = performance.now()
    // Standing about it needs fewer pictures than walking or falling. With this one spread out no frame has to draw them all.
    for (const l of all) {
      const { m, canvas } = l, g = groups.current.get(m)
      const quick = m.b.goal !== null || m.v || m.b.mood === 'dragged' || m.b.mood === 'leap' || m.b.mood === 'celebrate' || m.b.thud > 0
      if (!g || !canvas || canvas.parentElement?.dataset.gone === '1' || now - l.drawn < (still ? 400 : quick ? 0 : 48)) continue
      l.drawn = now
      const { shift, hop, wide, tall, lean, spin, pitch } = stance(m.pose, still)
      g.pivot = rollPivot(m.pose.do.roll)
      g.position.set(shift, hop, 0); g.scale.set(wide, tall, wide); g.rotation.set(pitch, m.b.face * (0.6 + 0.45 * m.pose.walking) + spin, lean)
      for (const o of groups.current.values()) o.visible = o === g
      gl.render(scene, camera)
      const px = Math.round(size.width * viewport.dpr)
      if (canvas.width !== px) canvas.width = canvas.height = px
      const c = canvas.getContext('2d')
      c?.clearRect(0, 0, px, px); c?.drawImage(gl.domElement, 0, 0, px, px)
    }
  }, 1)
  return (
    <>
      <hemisphereLight args={['#ffffff', theme.dark ? '#28484f' : '#c3ccd0', theme.dark ? 0.55 : 0.8]} />
      <directionalLight position={[-3, 5.5, 5]} intensity={2.5} color="#fff6e8" />
      <directionalLight position={[4, 2.5, -3.5]} intensity={2.4} color={theme.colors.accent} />
      {all.map(({ m }) => { const Body = BODY[m.id]; return <group key={m.id} userData={{ mate: true }} ref={(g) => { if (g) groups.current.set(m, g); else groups.current.delete(m) }}><PoseNow value={m.pose}><WearNow value={wearOf(crew, m.id)}><Body /></WearNow></PoseNow></group> })}
    </>
  )
}
function Crank({ turn }: { turn: (dt: number) => void }) {
  const { advance, setDpr } = useThree()
  useEffect(() => { const fit = () => setDpr(Math.min(2, ratio())); fit(); return pace((s, dt) => { turn(dt); advance(s) }, fit) }, [advance, setDpr, turn])
  return null
}
export default function Stage3d({ all, turn, still, size }: { all: Live[]; turn: (dt: number) => void; still: boolean; size: number }) {
  return (
    <div className="crew-maker" style={{ width: size, height: size }} aria-hidden>
      <Canvas frameloop="never" gl={{ alpha: true, antialias: true, powerPreference: 'low-power', toneMapping: THREE.NeutralToneMapping }} camera={{ position: [0, 1.62, 6.2], fov: 31, near: 1, far: 20 }} onCreated={({ camera }) => camera.lookAt(0, 1.24, 0)}>
        <Prints all={all} still={still} /><Crank turn={turn} />
      </Canvas>
    </div>
  )
}
