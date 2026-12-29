import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Air } from '../world/air'

const MANY = 640
/** Rain or snow between here and the tower, in one draw call that is only made while something is falling. */
export function Fall({ air, u, still, from }: { air: { current: Air }; u: { t: { value: number }; low: { value: THREE.Color }; dark: { value: number } }; still: boolean; from: [number, number, number] }) {
  const ref = useRef<THREE.Mesh>(null)
  const [g, m] = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    // Three numbers each, spread evenly so that no two drops share a place.
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: MANY * 3 }, (_, i) => ((Math.floor(i / 3) + 1) * [0.8191725, 0.6710436, 0.5497005][i % 3]!) % 1)), 3))
    g.instanceCount = 0
    const m = new THREE.ShaderMaterial({
      uniforms: { t: u.t, low: u.low, dark: u.dark, snow: { value: 0 }, wind: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 seed; uniform float t, snow, wind; varying vec2 q; varying float a;
      void main() {
        float deep = 5.0 + 34.0 * seed.z; float fall = mix(15.0, 1.5, snow) * (0.8 + 0.4 * fract(seed.x * 7.0));
        float y = mod(seed.y * 26.0 - t * fall, 26.0) - 9.0;
        float lean = mix(0.05, 0.4, wind) * mix(1.0, 1.7, snow);
        vec3 p = vec3((seed.x - 0.5) * deep * 2.1, y, -deep);
        // It drifts sideways as it falls, so a drop moves the way its streak points.
        p.x += (y - 4.0) * lean + snow * 0.5 * sin(t * 0.9 + seed.x * 60.0);
        float w = mix(0.011, 0.055, snow); float h = mix(0.95, 0.11, snow);
        p.xy += vec2(position.x * w + position.y * h * lean * (1.0 - snow), position.y * h);
        q = vec2(position.x, position.y * 2.0 - 1.0); a = smoothstep(5.0, 11.0, deep) * mix(1.0, 0.55, seed.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + vec3(${from.map((v) => v.toFixed(2)).join(', ')}), 1.0);
      }`,
      fragmentShader: `varying vec2 q; varying float a; uniform vec3 low; uniform float snow, dark;
      void main() { float round = mix((1.0 - q.y * q.y) * (1.0 - abs(q.x)), smoothstep(1.0, 0.3, length(q)), snow); vec3 c = mix(mix(low * 0.62, vec3(1.0), snow), mix(low, vec3(1.0), 0.62), dark); gl_FragColor = vec4(c, a * round * mix(mix(0.5, 0.42, dark), 0.85, snow)); }`,
    })
    return [g, m]
  }, [u, from[0], from[1], from[2]])
  useFrame(() => {
    const { rain, snow, wind } = air.current
    const much = Math.max(rain, snow)
    if (ref.current) ref.current.visible = much > 0.02
    g.instanceCount = Math.round(MANY * much * (still ? 0.8 : 1))
    m.uniforms.snow!.value = snow > rain ? 1 : 0
    m.uniforms.wind!.value = wind
  })
  return <mesh ref={ref} geometry={g} material={m} frustumCulled={false} renderOrder={5} visible={false} />
}
