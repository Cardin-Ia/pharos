import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { rollPivot } from './pivot'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { useLook } from '../app/theme'
import { pace, ratio } from '../backgrounds/pace'
import { useCrew, type Wear } from '../crew/state'
import { WearNow } from '../crew/Worn'
import { BODY } from './bodies'
import type { Brain } from './brain'
import { PoseNow, usePose } from './parts'
import { stance, type Pose } from './pose'

function Rig({ brain, still, children }: { brain: RefObject<Brain>; still: boolean; children: React.ReactNode }) {
  const pose = usePose()
  const { theme, low } = useLook()
  const { gl, scene } = useThree()
  const all = useRef<THREE.Group>(null)
  const shade = useRef<THREE.Mesh>(null)
  const dark = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 0.3 } }, vertexShader: `varying vec2 p; void main() { p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `varying vec2 p; uniform float k; void main() { gl_FragColor = vec4(0.0, 0.02, 0.04, k * smoothstep(1.0, 0.1, length(p))); }` }), [])
  // A photo studio around it, which is where the reflections come from.
  useLayoutEffect(() => {
    const maker = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const light = maker.fromScene(room, 0.03)
    scene.environment = light.texture
    return () => { scene.environment = null; light.dispose(); room.dispose(); maker.dispose() }
  }, [gl, scene])
  useLayoutEffect(() => {
    gl.shadowMap.enabled = !low
    gl.shadowMap.type = THREE.PCFShadowMap
    all.current!.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.castShadow = o.receiveShadow = !low })
  }, [gl, low])
  useLayoutEffect(() => { scene.environmentIntensity = theme.dark ? 0.62 : 0.8 }, [scene, theme])
  useFrame(() => {
    const b = brain.current
    const g = all.current!
    const { shift, hop, wide, tall, lean, spin, pitch } = stance(pose, still)
    g.pivot = rollPivot(pose.do.roll)
    g.position.set(shift, hop, 0)
    g.scale.set(wide, tall, wide)
    g.rotation.set(pitch, b.face * (0.6 + 0.45 * pose.walking) + spin, lean)
    const height = Math.min(1, b.y / 160 + hop * 0.8)
    dark.uniforms.k.value = 0.34 * (1 - height)
    shade.current!.scale.setScalar(1 - 0.35 * height)
  })
  return (
    <>
      <hemisphereLight args={['#ffffff', theme.dark ? '#28484f' : '#c3ccd0', theme.dark ? 0.55 : 0.8]} />
      <directionalLight position={[-3, 5.5, 5]} intensity={2.5} color="#fff6e8" castShadow={!low} shadow-mapSize={[1024, 1024]} shadow-camera-left={-1.9} shadow-camera-right={1.9} shadow-camera-top={2} shadow-camera-bottom={-2} shadow-camera-near={2} shadow-camera-far={12} shadow-radius={5} shadow-bias={-0.0005} shadow-normalBias={0.025} />
      <directionalLight position={[4, 2.5, -3.5]} intensity={2.6} color={theme.colors.accent} />
      <mesh ref={shade} material={dark} position={[0, 0.005, 0.05]} rotation-x={-Math.PI / 2}><planeGeometry args={[2, 1.5]} /></mesh>
      <group ref={all} userData={{ mate: true }}>{children}</group>
    </>
  )
}

function Crank({ turn, least }: { turn: (dt: number) => void; least: () => number }) {
  const { advance, setDpr } = useThree()
  useEffect(() => {
    const fit = () => setDpr(Math.min(2, ratio() * 1.4))
    fit()
    return pace((s, dt) => { turn(dt); advance(s) }, fit, least)
  }, [advance, setDpr, turn, least])
  return null
}

/** The 3D buddy by itself. The portraits in the theme sheet are pictures of this. */
export default function Figure({ id, brain, pose, turn, least, still }: { id: keyof typeof BODY; brain: RefObject<Brain>; pose: Pose; turn: (dt: number) => void; least: () => number; still: boolean }) {
  const Body = BODY[id], one = useCrew((s) => s.one[id])
  // The main buddy only brings something along when it was given to it.
  const wear = useMemo(() => ({ hat: 'none', glasses: 'none', neck: 'none', tool: 'none', ...one?.wear }) as Wear, [one])
  return (
    <Canvas frameloop="never" gl={{ alpha: true, antialias: true, powerPreference: 'low-power', toneMapping: THREE.NeutralToneMapping }} camera={{ position: [0, 1.62, 6.2], fov: 31, near: 1, far: 20 }} onCreated={({ camera }) => camera.lookAt(0, 1.24, 0)} style={{ pointerEvents: 'none' }} tabIndex={-1}>
      <PoseNow value={pose}><WearNow value={wear}><Rig brain={brain} still={still}><Body /></Rig></WearNow></PoseNow>
      <Crank turn={turn} least={least} />
    </Canvas>
  )
}
