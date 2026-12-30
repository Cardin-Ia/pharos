import { useData } from '../store/data'
import { useLayout } from '../store/layout'
import { settings, useSettings } from '../store/settings'
import { useNow } from '../ui/kit'
import { themeFor, type Moment } from './auto'
import { THEMES } from './themes'

const has = (id: string) => THEMES.some((t) => t.id === id) || settings().customThemes.some((t) => t.id === id)
const moment = (): Moment => { const t = useData.getState().timer; return { hour: new Date().getHours(), focus: t?.kind === 'work' && !!t.endsAt, profile: useLayout.getState().active } }
/** The theme that is on right now, also when it goes by the hour, focus or profile. */
export const themeNow = () => themeFor(settings().autoTheme, settings().theme, moment(), has)
export function useThemeId(): string {
  const picked = useSettings((s) => s.theme)
  const auto = useSettings((s) => s.autoTheme)
  useSettings((s) => s.customThemes)
  useLayout((s) => s.active)
  useData((s) => s.timer?.kind === 'work' && !!s.timer.endsAt)
  useNow(auto?.on ? 30e3 : 3600e3)
  return themeFor(auto, picked, moment(), has)
}
