export interface Bounds { x: number; y: number; width: number; height: number }
export interface PanelBox extends Bounds { show: string }
export const MAX_PANELS = 6
export const validPanel = /^(?:buddy|m:(?:island|dock|deck|tray|minimal)|[wpx]:[^\u0000-\u001f]{1,90})$/

export function workspaceOf(input: unknown): PanelBox[] | null {
  if (!Array.isArray(input) || !input.length || input.length > MAX_PANELS) return null
  const result: PanelBox[] = []
  for (const b of input) {
    if (!b || typeof b.show !== 'string' || !validPanel.test(b.show) || result.some((x) => x.show === b.show)) return null
    const { show, x, y, width, height } = b
    if (![x, y, width, height].every(Number.isSafeInteger) || Math.max(Math.abs(x), Math.abs(y)) > 100000 ||
      width < 240 || height < 110 || width > 20000 || height > 20000) return null
    result.push({ show, x, y, width, height })
  }
  return result
}

export function fitPanel(b: Bounds, area: Bounds): Bounds {
  const width = Math.min(b.width, area.width), height = Math.min(b.height, area.height)
  return { x: Math.max(area.x, Math.min(area.x + area.width - width, b.x)),
    y: Math.max(area.y, Math.min(area.y + area.height - height, b.y)), width, height }
}
