import type { AutoTheme } from '../store/settings'

export interface Moment { hour: number; focus: boolean; profile: string }
/** The theme for right now. Focus goes first, then the profile, then the time of day. Without any, it is the one that was picked. */
export function themeFor(auto: AutoTheme | undefined, picked: string, m: Moment, has: (id: string) => boolean): string {
  if (!auto?.on) return picked
  const light = auto.from < auto.to ? m.hour >= auto.from && m.hour < auto.to : m.hour >= auto.from || m.hour < auto.to
  const wants = [m.focus && auto.focus, auto.profiles[m.profile], light ? auto.day : auto.night]
  return wants.find((x): x is string => !!x && has(x)) ?? picked
}
