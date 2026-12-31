/** Where the buddies may walk on the desktop, outside of the window of Pharos. */
export type RoamArea = 'off' | 'bottom' | 'areas' | 'full' | 'window' | 'surfaces'
export interface Roam {
  area: RoamArea
  /** Includes the main buddy. Omitted keeps the usual crew on all selected displays. */
  count?: number
  /** The screens, by the id the desktop side gives them. Empty is the main one. */
  screens: string[]
  /** Pieces of the screen, three across and two down, counted like reading. */
  parts: number[]
  /** Out of the way while a game or a presentation fills the screen. */
  makeWay: boolean
  /** The shortcut that hides or shows all of them. */
  key: string
  /** Hidden by hand, everywhere. */
  hidden: boolean
  /** Starts with only the buddies. */
  alone: boolean
  /** They may know the name of the app in front. */
  aware: boolean
}
export const ROAM: Roam = { area: 'bottom', screens: [], parts: [3, 4, 5], makeWay: true, key: '', hidden: false, alone: false, aware: false }
export interface Box { x: number; y: number; width: number; height: number }
export interface Screen { id: string; name: string; main: boolean; width: number; height: number }

const AREAS: RoamArea[] = ['off', 'bottom', 'areas', 'full', 'window', 'surfaces']
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
/** What was saved before, or came over from the page, made whole. */
export function cleanRoam(v: unknown): Roam {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof Roam, unknown>>
  const yes = (k: 'makeWay' | 'hidden' | 'alone' | 'aware') => (typeof o[k] === 'boolean' ? (o[k] as boolean) : ROAM[k])
  const parts = [...new Set(list(o.parts).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 6))].sort()
  return {
    ...(typeof o.count === 'number' && Number.isInteger(o.count) && o.count >= 0 && o.count <= 8 ? { count: o.count } : {}),
    area: AREAS.includes(o.area as RoamArea) ? (o.area as RoamArea) : ROAM.area,
    screens: list(o.screens).filter((s): s is string => typeof s === 'string' && s.length < 40).slice(0, 12),
    parts: parts.length ? parts : ROAM.parts,
    makeWay: yes('makeWay'), hidden: yes('hidden'), alone: yes('alone'), aware: yes('aware'),
    key: typeof o.key === 'string' ? o.key.slice(0, 60) : '',
  }
}

/** The part of one screen the window for the buddies covers. Chosen pieces that do not touch are joined by what is between them. */
export function roamBox(r: Pick<Roam, 'area' | 'parts'>, a: Box): Box | null {
  if (r.area === 'off' || r.area === 'window') return null
  if (r.area === 'full') return { ...a }
  if (r.area === 'surfaces' || r.area === 'bottom' || !r.parts.length) { const height = Math.min(460, a.height); return { x: a.x, y: a.y + a.height - height, width: a.width, height } }
  const [cols, rows] = [r.parts.map((p) => p % 3), r.parts.map((p) => Math.floor(p / 3))]
  const [x0, x1, y0, y1] = [Math.min(...cols) / 3, (Math.max(...cols) + 1) / 3, Math.min(...rows) / 2, (Math.max(...rows) + 1) / 2]
  const [left, top] = [Math.round(a.x + a.width * x0), Math.round(a.y + a.height * y0)]
  return { x: left, y: top, width: Math.round(a.x + a.width * x1) - left, height: Math.round(a.y + a.height * y1) - top }
}

/** The screens that are really there, and the one whose buddies talk and bring signals: the main one when it is among them. */
export function roamScreens<T extends { id: number | string }>(r: Pick<Roam, 'screens'>, all: T[], main: T): { on: T[]; talks: T } {
  const on = all.filter((d) => r.screens.includes(String(d.id)))
  if (!on.length) return { on: [main], talks: main }
  return { on, talks: on.find((d) => d.id === main.id) ?? on[0]! }
}

/** Keep the overlay completely outside the window and on one chosen display. */
export function windowLedge(area: Box, front: Box): Box | null {
  const x = Math.max(area.x, front.x)
  const width = Math.min(area.x + area.width, front.x + front.width) - x
  const height = Math.min(460, front.y - area.y)
  if (width < 400 || height < 240 || front.y >= area.y + area.height || front.height < 100) return null
  return { x, y: front.y - height, width, height }
}

/** Left edges in the overlay's own coordinates. Leave the lead buddy's whole
 * picture clear. If the window narrows, the last few wait out of sight. */
export function windowSeats(width: number, size: number, count: number, lead: { left: number; right: number }): number[] {
  const seats: number[] = []
  if (size <= 0 || width < size) return seats
  const gap = 8
  const side = (start: number, end: number) => {
    for (let x = start; x + size <= end && seats.length < count; x += size + gap) seats.push(x)
  }
  side(0, Math.min(width, lead.left - gap))
  side(Math.max(0, lead.right + gap), width)
  return seats
}

/** Picture rectangles with the same foot line as a clock perch. Keep the
 * first seat for the main buddy and leave spare buddies off narrow ledges. */
export function surfaceSeats(edge: Pick<Box, 'x' | 'y' | 'width'>, count: number, feet: number): Box[] {
  const { x, y, width } = edge
  const size = Math.min(156, Math.round(34 + width * 0.09), Math.floor(y / feet), width)
  if (size < 32 || count < 1) return []
  const n = Math.min(count, Math.floor((width + 3) / (size + 3)))
  const step = Math.min(size * 1.25, width / n)
  return Array.from({ length: n }, (_, i) => ({
    x: x + width / 2 + (i - (n - 1) / 2) * step - size / 2,
    y: y - size * feet, width: size, height: size,
  }))
}
