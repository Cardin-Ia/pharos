import { Sailboat } from 'lucide-react'
import { useState } from 'react'
import { loadNewVersion, useNewVersion } from '../offline'
import { useData } from '../store/data'
import { useSettings } from '../store/settings'
import { SystemAlertsOffer } from './SystemAlerts'
import { Button } from './kit'

/** Nothing reloads by itself. The new version waits until the person is ready for it. */
export function NewVersion() {
  const ready = useNewVersion((s) => s.ready)
  const [later, setLater] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!ready || later) return null
  return (
    <div className="strip" role="status">
      <Sailboat size={18} aria-hidden />
      <p><b>A new version is ready</b><small>Loading it takes a moment. Everything you saved stays.</small></p>
      <Button small tone="main" disabled={busy} onClick={() => { setBusy(true); void loadNewVersion() }}>Load it</Button>
      <Button small onClick={() => setLater(true)}>Later</Button>
    </div>
  )
}

/** Small offers at the edge of the page. They wait there and cover nothing that needs an answer first. */
export function Strips() {
  const reminded = useData((s) => s.reminders.length > 0)
  const welcomed = useSettings((s) => s.welcomed)
  if (!welcomed) return null
  return <div className="strips"><NewVersion />{reminded && <SystemAlertsOffer />}</div>
}
