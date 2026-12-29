import { BellRing, X } from 'lucide-react'
import { useState } from 'react'
import { caps } from '../platform'
import { tryAlert, turnOff, turnOn, useAlerts, type AlertState } from '../platform/alerts'
import { onApple } from '../platform/install'
import { isDemo, PREFIX } from '../platform/storage'
import { toast } from '../store/ui'
import { Button, IconButton, Row } from './kit'

export const CLOSED = 'A closed website cannot alert you. Keep Pharos open in a tab or installed, use the desktop app, or put must-not-miss things in your calendar.'

const WORDS: Record<AlertState, () => string> = {
  on: () => `On. Signals and reminders also show as ${caps.desktop ? 'system' : 'browser'} notifications while you are looking at something else.`,
  off: () => 'Off. Signals only show inside Pharos.',
  ask: () => 'Show signals and reminders while you are looking at something else. Your browser will ask you first.',
  blocked: () => 'Blocked. This browser was told not to show notifications from Pharos.',
  unsupported: () => (isDemo ? 'The demo sends none. Leave it to turn this on.'
    : onApple() ? 'On an iPhone or iPad this only works from the Home Screen. Press Share, then Add to Home Screen, and open Pharos from there.'
      : 'This browser cannot show notifications from a page like this one.'),
}

async function on() {
  const state = await turnOn()
  if (state === 'on') toast('System notifications are on.', 'good')
  else if (state === 'blocked') toast('Your browser said no. You can still allow it in its settings for this site.', 'bad')
}
async function tryIt() {
  const r = await tryAlert()
  if (r === 'soon') toast('Go to another window now. It comes in 5 seconds.')
  else if (r === 'failed') toast('Your browser would not show it.', 'bad')
  else toast('Sent. If nothing appeared, your computer or phone is holding back notifications from this browser.')
}

/** The row for Settings. */
export function SystemAlerts() {
  const state = useAlerts()
  return (
    <Row title="System notifications" wide hint={WORDS[state]()}>
      {state !== 'unsupported' && state !== 'blocked' && (
        <span className="btn-line">
          {state === 'on' ? <><Button small onClick={() => void tryIt()}>Try it</Button><Button small onClick={() => void turnOff()}>Turn off</Button></> : <Button small tone="main" onClick={() => void on()}>Turn on</Button>}
        </span>
      )}
      {state === 'blocked' && <p className="fine">To allow it, press the icon to the left of the address, open the site settings, and set Notifications to Allow. In an installed app it is under App info in the menu. On a phone it is in the phone's own settings, under the browser or Pharos. This row changes by itself afterwards.</p>}
      {!caps.desktop && <p className="fine">{CLOSED}</p>}
    </Row>
  )
}

const SEEN = `${PREFIX}alerts.offered`
/** Asks once, after a first reminder. It goes for good when it is dismissed or answered. */
export function SystemAlertsOffer() {
  const state = useAlerts()
  const [gone, setGone] = useState(() => !!localStorage.getItem(SEEN))
  if (gone || state !== 'ask') return null
  const close = () => { localStorage.setItem(SEEN, '1'); setGone(true) }
  return (
    <div className="strip" role="status">
      <BellRing size={18} aria-hidden />
      <p><b>See reminders while you do something else?</b><small>Your browser can show them, as long as Pharos stays open.</small></p>
      <Button small tone="main" onClick={() => void on().then(close)}>Turn on</Button>
      <IconButton label="Not now" onClick={close}><X size={16} /></IconButton>
    </div>
  )
}
