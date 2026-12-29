import { Canvas, useThree, type RootState } from '@react-three/fiber'
import { useEffect, useState, type ReactNode } from 'react'
import { useLook } from '../app/theme'
import { pace, ratio } from './pace'

let can: boolean | null = null
/** Whether this device can draw 3D at all. Asked once. */
export function canDraw() {
  if (can !== null) return can
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    can = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch { can = false }
  return can
}

/** Turns the crank of a scene: paced when it may move, single pictures when it should hold still. */
function Crank({ still, at }: { still: boolean; at: number }) {
  const advance = useThree((s) => s.advance)
  const setDpr = useThree((s) => s.setDpr)
  const size = useThree((s) => s.size)
  const { theme } = useLook()
  useEffect(() => {
    const fit = () => setDpr(ratio())
    fit()
    if (!still) return pace((s) => advance(at + s), fit)
    const once = () => advance(at)
    // Twice, because some materials only finish compiling after the first picture.
    once()
    const soon = setTimeout(once, 120)
    const often = setInterval(() => { if (!document.hidden) once() }, 300_000)
    return () => { clearTimeout(soon); clearInterval(often) }
  }, [advance, setDpr, still, at, size, theme])
  return null
}

/** A three.js canvas that never steals clicks, focus or battery. */
export function Scene({ children, still, at = 0, camera, setup }: { children: ReactNode; still: boolean; at?: number; camera: { position: [number, number, number]; fov: number; near?: number; far?: number }; setup?: (s: RootState) => void }) {
  const [ok] = useState(canDraw)
  if (!ok) return null
  return (
    <div className="scene">
      <Canvas frameloop="never" dpr={ratio()} camera={camera} gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false }} flat onCreated={setup} style={{ pointerEvents: 'none' }} tabIndex={-1}>
        {children}
        <Crank still={still} at={at} />
      </Canvas>
    </div>
  )
}
