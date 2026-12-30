import { Canvas, useThree, type RootState } from '@react-three/fiber'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLook } from '../app/theme'
import { useWorld } from '../world/now'
import { canDraw } from './can'
import { pace, ratio } from './pace'

/** Turns the crank of a scene: paced when it may move, single pictures when it should hold still. */
function Crank({ still, at }: { still: boolean; at: number }) {
  const advance = useThree((s) => s.advance)
  const setDpr = useThree((s) => s.setDpr)
  const size = useThree((s) => s.size)
  const { theme } = useLook()
  // Goes on from where it was when the window is resized or the theme changes. Time never runs backwards.
  const clock = useRef(0)
  useEffect(() => {
    const fit = () => setDpr(ratio())
    fit()
    if (!still) {
      const from = clock.current
      return pace((s) => { clock.current = from + s; advance(at + clock.current) }, fit, undefined, true)
    }
    const once = () => { if (!document.hidden) advance(at + clock.current) }
    // Twice, because some materials only finish compiling after the first picture.
    once()
    const soon = setTimeout(once, 120)
    const often = setInterval(() => { if (!document.hidden) once() }, 300_000)
    document.addEventListener('visibilitychange', once)
    const off = useWorld.subscribe(once)
    return () => { clearTimeout(soon); clearInterval(often); document.removeEventListener('visibilitychange', once); off() }
  }, [advance, setDpr, still, at, size, theme])
  return null
}

/** A three.js canvas that never steals clicks, focus or battery. */
export function Scene({ children, still, at = 0, camera, setup, transparent = false }: { children: ReactNode; still: boolean; at?: number; camera: { position: [number, number, number]; fov: number; near?: number; far?: number }; transparent?: boolean; setup?: (s: RootState) => void }) {
  const [ok] = useState(canDraw)
  if (!ok) return null
  return (
    <div className="scene">
      <Canvas frameloop="never" dpr={ratio()} camera={camera} gl={{ antialias: true, alpha: transparent, powerPreference: 'high-performance', stencil: false }} flat onCreated={setup} style={{ pointerEvents: 'none' }} tabIndex={-1}>
        {children}
        <Crank still={still} at={at} />
      </Canvas>
    </div>
  )
}
