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
