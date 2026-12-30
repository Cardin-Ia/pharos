import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { softwareOnly } from '../backgrounds/can'
import { tempo } from '../backgrounds/pace'
import { platform } from '../platform'
import { useSettings } from '../store/settings'
import { useUi } from '../store/ui'
import { applyTheme, DEFAULT_THEME, findTheme, type BackgroundId, type Theme } from '../theme/themes'
import { useThemeId } from '../theme/useThemeId'
import { useCalm } from '../ui/calm'

export interface Look { theme: Theme; background: BackgroundId; calm: boolean; low: boolean; depth: '3d' | '2d' }
export const LookNow = createContext<Look>({ theme: findTheme(DEFAULT_THEME, []), background: 'none', calm: false, low: false, depth: '3d' })
export const useLook = () => useContext(LookNow)
export function useDetail(key: 'sceneDetail' | 'buddyDetail') {
  const look = useLook()
  const detail = useSettings((s) => s[key])
  const low = useLow()
  return !detail || detail === 'default' ? look : { ...look, depth: detail, low: low || look.low }
}

/** Hands a click that landed on nothing to what is there now. */
function pass(e: MouseEvent) {
  const el = document.elementFromPoint(e.clientX, e.clientY)
  if (!el || el === document.documentElement) return
  el.closest<HTMLElement>('button, a, input, textarea, select, [tabindex]')?.focus()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }))
}

/** Low when asked for, or when Auto has seen frames drop on this device. */
export const useLow = () => {
  const p = useSettings((s) => s.performance)
  const saver = useSettings((s) => s.batterySaver)
  const slow = useUi((s) => s.lowPower)
  return !!saver || p === 'low' || (p === 'auto' && slow)
}

/**
 * Puts the theme on the page. Picking another theme, or going between 2D and 3D, sweeps it in like the lamp going round,
 * with the browser's own view transitions. Edits to the same theme, reduced motion and small windows change at once.
 */
export function useThemeOnPage(): Look {
  const id = useThemeId()
  const custom = useSettings((s) => s.customThemes)
  const override = useSettings((s) => s.background)
  const depth = useSettings((s) => s.depth)
  const preferLow = useLow()
  const automatic = useSettings((s) => s.performance === 'auto')
  const low = preferLow || (automatic && depth === '3d' && softwareOnly())
  const theme = findTheme(id, custom)
  // Movement turned all the way down in the theme editor means the same as reduced motion.
  const calm = useCalm() || theme.motion === 0
  tempo.now = theme.motion
  const want: Look = { theme, background: override ?? theme.background, calm, low, depth }
  const [shown, setShown] = useState<Look>(() => { applyTheme(theme, { calm, lowPower: low, depth }); return want })
  const sweeping = useRef<ViewTransition | null>(null)
  const key = JSON.stringify([theme, want.background, calm, low, depth])
  useEffect(() => {
    const put = () => {
      applyTheme(theme, { calm, lowPower: low, depth })
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.colors.bg)
      flushSync(() => setShown(want))
    }
    if ((shown.theme.id === theme.id && shown.depth === depth) || calm || low || platform.role !== 'main' || document.hidden || !document.startViewTransition) { queueMicrotask(put); return }
    sweeping.current?.skipTransition()
    // It turns round the lamp of the theme that is leaving. The next scene may have its lamp elsewhere, so the place is kept.
    const root = document.documentElement, at = getComputedStyle(root)
    for (const k of ['x', 'y']) root.style.setProperty(`--sweep-${k}`, at.getPropertyValue(`--lamp-${k}`))
    const t = (sweeping.current = document.startViewTransition(put))
    // A transition that gets skipped rejects. The new theme is on the page either way.
    t.ready.catch(() => {})
    t.finished.catch(() => {})
    // Nobody has to wait for it. The first key or click ends it.
    const skip = (e: Event) => {
      t.skipTransition()
      // The picture of the page took this press. What lies under it still gets the click.
      if (e.type === 'pointerdown' && e.target === root) addEventListener('click', (c) => {
        // After a quick tap the picture may still be there, so this waits until it is gone.
        if (c.target === root) void t.finished.catch(() => {}).then(() => requestAnimationFrame(() => pass(c)))
      }, { capture: true, once: true })
    }
    addEventListener('pointerdown', skip, true); addEventListener('keydown', skip, true)
    void t.finished.catch(() => {}).then(() => { removeEventListener('pointerdown', skip, true); removeEventListener('keydown', skip, true) })
    // `want` is rebuilt on every render, and `key` changes exactly when something in it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return shown
}
