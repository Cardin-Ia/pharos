import { useMemo, type CSSProperties } from 'react'
import { useLook } from '../app/theme'
import { valuesOf } from '../core/options'
import { WIDGET_TYPES, type WidgetRef } from '../store/layout'
import { inkOn } from '../theme/contrast'
import { CORNERS, dealt, overPhoto, skin, VEIL, WEARS } from '../theme/skin'
import { FONTS, VIZ } from '../theme/themes'
import { WIDGETS } from '../widgets'
import { MORE } from '../widgets/more'
import { COMMON } from '../widgets/options'
import { usePicture } from './picture'

const PLACES = [...WIDGET_TYPES, ...Object.keys(MORE)]

/** How one widget is dressed: its own color, fade, photo, letters and corners. Everything not chosen is as the theme has it. */
export function useSkin(w: WidgetRef) {
  const { theme } = useLook()
  const look = useMemo(() => valuesOf(COMMON, w.set), [w.set])
  const url = usePicture(look.photo || undefined)
  return useMemo(() => {
    const def = WIDGETS[w.type]
    // The pastel look gives every widget a color. The same kind always gets the same one, so nothing changes color when it moves.
    const given = theme.look === 'pastel' && !look.paint ? dealt(Math.max(0, PLACES.indexOf(w.type as never))) : null
    const from = look.paint || given?.from
    const bare = look.look === 'bare' || (look.look === 'auto' && !!def?.bare && !from && !url)
    const s = bare ? null : url ? overPhoto(look.accent) : from ? skin(from, look.paint ? look.fade : given!.to, look.accent) : null
    const style: Record<string, string> = {}
    if (s) {
      Object.assign(style, {
        '--surface': s.from, '--card': s.from, '--fill': `linear-gradient(160deg, ${s.from}, ${s.to})`, '--ink': s.ink, '--dim': s.dim, '--line': s.line, '--accent': s.accent, '--accent-ink': s.accentInk, '--support': s.support, '--lamp': s.accent,
        '--hair': `color-mix(in oklab, ${s.line} 80%, transparent)`, '--well': `color-mix(in oklab, ${s.ink} 8%, transparent)`, '--well-2': `color-mix(in oklab, ${s.ink} 15%, transparent)`,
        color: s.ink,
      })
      VIZ[s.dark ? 'dark' : 'light'].forEach((c, i) => { style[`--viz-${i + 1}`] = c })
      if (url) style['--photo'] = `linear-gradient(rgb(0 0 0 / ${VEIL}), rgb(0 0 0 / ${VEIL})), url("${url}")`
    } else if (look.accent) Object.assign(style, { '--accent': look.accent, '--accent-ink': inkOn(look.accent) })
    const f = WEARS[look.font]
    if (f?.display) Object.assign(style, { '--font-display': FONTS[f.display], '--display-weight': String(f.weight), '--display-stretch': '100%', '--display-case': 'none' })
    if (f?.body) Object.assign(style, { '--font-body': FONTS[f.body], fontFamily: FONTS[f.body] })
    const r = CORNERS[look.corners]?.r
    if (r !== undefined) Object.assign(style, { '--r': `${r}px`, '--r-in': `${Math.min(16, Math.round(r * 0.62))}px`, '--r-ctl': `${Math.min(14, Math.round(r * 0.7))}px` })
    return { bare, loose: bare && !def?.bare, title: look.title.trim(), attrs: { style: style as CSSProperties, 'data-skin': s ? (url ? 'photo' : 'color') : undefined, 'data-tone': s ? (s.dark ? 'dark' : 'light') : undefined } }
  }, [theme.look, look, url, w.type])
}
