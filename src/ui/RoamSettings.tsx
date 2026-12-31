import './roam.css'
import { useEffect, useState } from 'react'
import { cleanRoam, type RoamArea, type Screen } from '../core/roam'
import { setRoam } from '../engine/crew'
import { caps, platform } from '../platform'
import { useSettings } from '../store/settings'
import { HotkeyInput } from './DeckEditor'
import { DesktopBadge, Row, Segmented, Switch } from './kit'

const HINTS: Record<RoamArea, string> = {
  surfaces: 'Sit on the floating island or side dock when available, otherwise at the taskbar or Dock. Only as many as fit.',
  window: 'On Windows, hide Pharos and the crew rides above the front window. They stay behind apps and the taskbar, let clicks through and hide if space runs out. Requires Window info in Desktop settings.',
  off: 'They stay inside the window of Pharos.', bottom: 'They walk along the bottom of the screen.',
  areas: 'They stay in the part you pick below.', full: 'They may go anywhere. Clicks still reach what is behind them.',
}
const PLACES = ['Top left', 'Top middle', 'Top right', 'Bottom left', 'Bottom middle', 'Bottom right']

/** Where the buddies go when the window of Pharos is out of sight. */
export function RoamSettings() {
  const r = cleanRoam(useSettings((s) => s.roam))
  const [screens, setScreens] = useState<Screen[]>([])
  useEffect(() => {
    const look = () => void platform.screens?.().then(setScreens).catch(() => {})
    look()
    return platform.on('screens', look)
  }, [])
  const off = !caps.desktop
  const out = !off && r.area !== 'off'
  const chosen = screens.filter((s) => r.screens.includes(s.id)).map((s) => s.id)
  const on = chosen.length ? chosen : screens.filter((s) => s.main).map((s) => s.id)
  return (
    <section className="roam">
      <h3>On the desktop {off && <DesktopBadge />}</h3>
      <Row title="Hide all buddies" hint="In Pharos and on the desktop."><Switch label="Hide all buddies" on={r.hidden} set={(hidden) => setRoam({ hidden })} /></Row>
      <Row title="Where they walk" hint={off ? 'With the desktop app they can leave the window and walk on your screen.' : HINTS[r.area]} wide>
        <Segmented label="Where they walk" value={r.area} set={(area) => setRoam({ area })} options={[{ id: 'off', name: 'Off', disabled: off }, { id: 'bottom', name: 'Bottom', disabled: off }, { id: 'surfaces', name: 'Surfaces only', disabled: off }, { id: 'areas', name: 'Chosen part', disabled: off }, { id: 'full', name: 'Whole screen', disabled: off }, ...(platform.os === 'win32' ? [{ id: 'window' as const, name: 'On a window' }] : [])]} />
      </Row>
      {out && <Row title="Desktop buddies" hint="While minimized or in the tray. A limit keeps them on the screen that talks.">
        <select aria-label="Desktop buddies" value={r.count ?? ''} onChange={e => setRoam({ count: e.target.value === '' ? undefined : Number(e.target.value) })}>
          <option value="">As usual</option><option value="0">None</option><option value="1">Main buddy only</option>
          {[2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>Up to {n}</option>)}
        </select>
      </Row>}
      {out && r.area === 'areas' && <Row title="The part of the screen" hint="Pick one or more pieces. What lies between them belongs to it." wide>
        <div className="roam-map" role="group" aria-label="Pieces of the screen">{PLACES.map((name, i) => {
          const has = r.parts.includes(i)
          return <button key={name} type="button" aria-label={name} title={name} aria-pressed={has} disabled={has && r.parts.length === 1} onClick={() => setRoam({ parts: has ? r.parts.filter((p) => p !== i) : [...r.parts, i] })} />
        })}</div>
      </Row>}
      {out && screens.length > 1 && <Row title="Screens" hint="Those on the main screen do the talking. Without it, those on the first one you picked." wide>
        <div className="roam-screens" role="group" aria-label="Screens">{screens.map((s) => {
          const has = on.includes(s.id)
          return <button key={s.id} type="button" aria-pressed={has} disabled={has && on.length === 1} onClick={() => setRoam({ screens: has ? on.filter((x) => x !== s.id) : [...on, s.id] })}><b>{s.name}</b><small>{s.width} x {s.height}{s.main && ', main'}</small></button>
        })}</div>
      </Row>}
      {out && platform.os !== 'linux' && <Row title="Make way for full screen" hint={platform.os === 'darwin' ? 'On a Mac they never follow onto the space of a full screen app.' : 'Out of sight while a game, a film or a presentation fills the screen.'}><Switch label="Make way for full screen" disabled={platform.os === 'darwin'} on={platform.os === 'darwin' || r.makeWay} set={(makeWay) => setRoam({ makeWay })} /></Row>}
      <Row title="Shortcut to hide or show them" hint="Works while other apps are in front." badge={off}><HotkeyInput disabled={off} value={r.key} set={(key) => setRoam({ key })} /></Row>
      <Row title="Start with only the buddies" hint="The dashboard stays closed. The icon near the clock opens it." badge={off}><Switch label="Start with only the buddies" disabled={!out || r.count === 0} on={!off && r.alone} set={(alone) => setRoam({ alone })} /></Row>
      <Row title="Notice the app in front" hint="Lets them react to it. Only its name is looked at, on this computer, and nothing is written down." badge={!caps.system}><Switch label="Notice the app in front" disabled={!caps.system} on={caps.system && r.aware} set={(aware) => setRoam({ aware })} /></Row>
    </section>
  )
}
