import type { DesktopSettings } from '../src/platform/types'

type Permissions = Pick<DesktopSettings, 'nativeNotifications' | 'clipboardAccess' | 'fileWatching' | 'windowInfo' | 'clips' | 'appTime'>

/** Preserve existing desktop behavior on upgrade. History always needs its own opt-in. */
export const defaults: Permissions = {
  nativeNotifications: true, clipboardAccess: true, fileWatching: true, windowInfo: true,
  clips: false, appTime: false,
}

export function permissions(old: Permissions, patch: Partial<Permissions>): Permissions {
  const allowed = (key: keyof Permissions) => (patch[key] ?? old[key]) === true
  const clipboardAccess = allowed('clipboardAccess'), windowInfo = allowed('windowInfo')
  if (patch.clips === true && !clipboardAccess) throw new Error('Turn on Clipboard in Settings under Desktop first.')
  if (patch.appTime === true && !windowInfo) throw new Error('Turn on Window info in Settings under Desktop first.')
  return {
    nativeNotifications: allowed('nativeNotifications'), fileWatching: allowed('fileWatching'),
    clipboardAccess, windowInfo, clips: clipboardAccess && allowed('clips'), appTime: windowInfo && allowed('appTime'),
  }
}

export const filesOff = { ok: false, error: 'File watching is off. You can turn it on in Settings under Desktop.' } as const

/** Check again after an async read. Revoking access discards the result. */
export async function clipboardText(board: Pick<Electron.Clipboard, 'readText' | 'writeText'>, allowed: () => boolean, text?: unknown) {
  const check = () => { if (!allowed()) throw new Error('Clipboard access is off in Settings under Desktop.') }
  check()
  if (typeof text === 'string') {
    await board.writeText(text.slice(0, 2e6))
    check()
  }
  const value = await board.readText()
  check()
  return value.slice(0, 2e6)
}
