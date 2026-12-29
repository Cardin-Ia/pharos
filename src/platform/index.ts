import type { Platform, Role } from './types'
import { webPlatform } from './web'

declare global {
  interface Window { pharos?: Platform }
}
export const role = (new URLSearchParams(location.search).get('role') ?? 'main') as Role
/** The desktop bridge when there is one, the browser version otherwise. Nothing else in the UI checks which. */
export const platform: Platform = window.pharos ?? webPlatform(role)
export const caps = platform.caps
