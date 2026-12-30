import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as T from 'three'
import { Scene } from '../Scene'
import { details, type Put } from './draw'
import type { View } from './place'

function batch() {
  const map = new T.Texture()
  map.colorSpace = T.SRGBColorSpace
  const face = new T.MeshBasicMaterial({ map, alphaTest: .45 })
  const stone = new T.MeshLambertMaterial({ flatShading: true })
  const halo = new T.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending,
    vertexShader: 'varying vec2 v; varying vec3 tint; void main(){ v=uv-.5; tint=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 v; varying vec3 tint; void main(){ float k=max(0.,1.-2.*length(v)); gl_FragColor=vec4(tint,.62*k*k); }',
  })
  const mist = halo.clone()
  mist.depthTest = true
  mist.blending = T.NormalBlending
  function mesh(g: T.BufferGeometry, n: number, m: T.Material = stone) {
    const o = new T.InstancedMesh(g, m, n)
    o.frustumCulled = false
    o.count = 0
    o.setColorAt(0, new T.Color())
    return o
  }
  const shapes = {
    buddy: mesh(new T.PlaneGeometry(), 1, face),
    box: mesh(new T.BoxGeometry(), 1800),
    peak: mesh(new T.ConeGeometry(.5, 1, 8), 600),
    ball: mesh(new T.IcosahedronGeometry(.5, 1), 1500),
    ring: mesh(new T.TorusGeometry(.47, .023, 6, 64), 128),
    arc: mesh(new T.TorusGeometry(.47, .023, 6, 48, Math.PI).rotateX(Math.PI), 8),
    mist: mesh(new T.PlaneGeometry(), 40, mist),
    glow: mesh(new T.PlaneGeometry(), 200, halo),
  }
  const all = Object.values(shapes)
  const o = new T.Object3D(), tint = new T.Color()
  let z = 0
  // Each new solid sits just in front of the previous one.
  const put: Put = (kind, color, x, y, w, h, a = 0, depth = Math.min(w, h) * .7, scaleY = 1) => {
    if (kind === 'buddy' && !map.image) return
    const m = shapes[kind]
    const box = kind === 'box'
    const span = depth + (box ? .1 * (w + h) : 0)
    z += span / 2 + 1
    o.position.set(x - 800, 450 - y, z)
    o.rotation.set(box ? .08 : 0, box ? -.08 : 0, -a, 'ZXY')
    o.scale.set(w, h, depth)
    o.updateMatrix()
    // Scale the rotated shape along the screen axis, keeping tilted rods attached.
    if (scaleY !== 1) for (const i of [1, 5, 9]) o.matrix.elements[i] *= scaleY
    m.setMatrixAt(m.count, o.matrix)
    m.setColorAt(m.count++, tint.set(color))
    z += span / 2
  }
  return { put, all, map, reset() { z = 0; for (const m of all) m.count = 0 },
    dispose() { for (const m of all) { m.dispose(); m.geometry.dispose() } map.dispose(); face.dispose(); stone.dispose(); halo.dispose(); mist.dispose() } }
}

function Model({ paint, portrait, still }: View) {
  const advance = useThree((s) => s.advance)
  const time = useThree((s) => s.clock)
  const b = useMemo(batch, [])
  useEffect(() => () => b.dispose(), [b])
  useEffect(() => {
    b.map.image = portrait
    if (portrait) b.map.needsUpdate = true
    if (still && !document.hidden) advance(time.elapsedTime)
  }, [b, portrait, still, advance, time])
  useFrame(({ clock, camera, size }) => {
    const width = Math.max(760, 900 * size.width / size.height)
    camera.projectionMatrix.makeOrthographic(-width / 2, width / 2, 450, -450, 1, 200000)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    b.reset()
    paint(b.put, clock.elapsedTime, details(b.put, size.width / size.height, portrait))
    for (const m of b.all) {
      if (!m.count) continue
      for (const attr of [m.instanceMatrix, m.instanceColor!]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, attr.itemSize * m.count)
        attr.needsUpdate = true
      }
    }
  })
  return <>
    <hemisphereLight args={['#fff6ff', '#afb0e4', 1.85]} />
    <directionalLight position={[-4, 7, 4]} intensity={2.25} />
    {b.all.map((m) => <primitive key={m.uuid} object={m} />)}
  </>
}

export default function Solid(props: View) {
  return <Scene transparent still={props.still} camera={{ position: [0, 0, 150000], fov: 30, far: 200000 }}><Model {...props} /></Scene>
}
