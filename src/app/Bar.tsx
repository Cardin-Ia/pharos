import { Suspense, useEffect, useState, type ComponentType } from 'react'
import { working } from '../engine/clipboard'
import { platform } from '../platform'
import { ui, useUi } from '../store/ui'

/** The command bar in a window of its own, over whatever app is in front. It closes once there is nothing left to see. */
export function BarWindow({ palette: Palette }: { palette: ComponentType }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { ui({ palette: true }); setReady(true) }, [])
  const open = useUi((s) => s.palette)
  const more = useUi((s) => s.toasts.length > 0 || !!s.ask || !!s.askText || !!s.output)
  useEffect(() => {
    if (!ready || open || more) return
    // What was chosen may take a moment before it has something to say.
    const t = setInterval(() => { if (!working()) platform.win('close') }, 350)
    return () => clearInterval(t)
  }, [ready, open, more])
  return ready && open ? <Suspense><Palette /></Suspense> : null
}
