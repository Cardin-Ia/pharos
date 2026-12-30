import { cleanRoam, type Roam } from '../core/roam'
import { settings } from '../store/settings'
import { toast } from '../store/ui'

/** Changes where the buddies walk. What was saved before this was there is filled in on the way. */
export const setRoam = (patch: Partial<Roam>) => settings().set({ roam: cleanRoam({ ...cleanRoam(settings().roam), ...patch }) })
/** Hides all buddies, or brings them back. */
export function toggleCrew() {
  const hidden = !cleanRoam(settings().roam).hidden
  setRoam({ hidden })
  toast(hidden ? 'The buddies are hidden.' : 'The buddies are back.')
}
