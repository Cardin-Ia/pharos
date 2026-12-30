import { useMemo } from 'react'
import { useSettings, type Settings } from './settings'
import { useUi } from './ui'

/**
 * The one answer to how much may move and how sharp it is drawn. It comes from the battery saver, the Performance
 * setting and what this device has shown it can do. Nothing else reads those three. What follows it without asking:
 * - everything drawn by `pace` or `useFrames`, and every 3D canvas, since those only get pictures from `pace`
 * - every animation in the styles, by `data-quality` on the page
 * - everything from the motion library, by the MotionConfig in App
 * tests/quality.test.ts fails when something draws around it.
 */
export interface Quality {
  name: 'full' | 'low' | 'saver'
  /** Flat and still: no 3D, no moving scene. */
  low: boolean
  /** The shortest wait between two pictures, in milliseconds. */
  wait: number
  /** The most pixels per point. */
  dots: number
  /** Endless and showy motion is off, on top of `low`. */
  still: boolean
  /** How often buddies think of something to do, against the usual. */
  lively: number
  /** Buddies may get up and go somewhere by themselves. */
  trips: boolean
  /** Pharos may turn things down when frames drop. */
  auto: boolean
}
const work = (saver: boolean, picked: Settings['performance'], slow: boolean): Quality => {
  const auto = picked === 'auto', low = saver || picked === 'low' || (auto && slow)
  return { name: saver ? 'saver' : low ? 'low' : 'full', low, wait: saver ? 50 : 0, dots: saver ? 1 : picked === 'high' ? 2 : 1.75, still: saver, lively: saver ? 0.35 : 1, trips: !saver && picked !== 'low', auto }
}
export const quality = () => { const s = useSettings.getState(); return work(!!s.batterySaver, s.performance, useUi.getState().lowPower) }
export function useQuality(): Quality {
  const saver = useSettings((s) => !!s.batterySaver), picked = useSettings((s) => s.performance), slow = useUi((s) => s.lowPower)
  return useMemo(() => work(saver, picked, slow), [saver, picked, slow])
}
/** Calls back when the answer is another one. */
export function onQuality(f: (q: Quality) => void): () => void {
  let was = JSON.stringify(quality())
  const look = () => { const q = quality(), now = JSON.stringify(q); if (now !== was) { was = now; f(q) } }
  const offs = [useSettings.subscribe(look), useUi.subscribe(look)]
  return () => { for (const off of offs) off() }
}
/** The styles read it from the page. */
export function qualityOnPage(root = document.documentElement) {
  const put = () => { root.dataset.quality = quality().name }
  put()
  return onQuality(put)
}
