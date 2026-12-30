let software = false
let can: boolean | null = null
/** Whether this device can draw 3D at all. Asked once. */
export function canDraw() {
  if (can !== null) return can
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    can = !!gl
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    if (info && gl) software = /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch { can = false }
  return can
}

/** Keep the saved depth choice. A software renderer can spend seconds on one frame. */
export function softwareOnly() {
  canDraw()
  return software
}
