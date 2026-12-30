import { BUDDIES } from '../buddies/list'
import { ALERTS, REST, type AlertId } from '../buddies/who'
import { notify } from '../store/notifs'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Button } from './kit'
import { testSignal } from './Palette'

/** Which buddy brings which kind of alert. The list of buddies is the crew's own, so a new one is here by itself. */
export function WhoBrings() {
  const { carriers = {}, buddy, set } = useSettings()
  const nameOf = (id?: string) => BUDDIES.find((b) => b.id === id)
  const main = nameOf(buddy.id) ?? BUDDIES[0]!, rest = nameOf(carriers[REST]) ?? main
  const put = (id: AlertId, v: string) => { const { [id]: _, ...others } = carriers, who = nameOf(v); set({ carriers: { ...others, ...(who && { [id]: who.id }) } }) }
  const row = (id: AlertId, name: string, hint: string, usual: string, run: () => void) => {
    const mine = nameOf(carriers[id])
    return (
      <li key={id}><img src={`./buddies/${(mine ?? rest).id}.webp`} width={34} height={48} alt="" loading="lazy" /><span><b>{name}</b><small>{hint}</small></span>
        <span className="who-do"><select aria-label={`Who brings ${name.toLowerCase()}`} value={mine?.id ?? ''} onChange={(e) => put(id, e.target.value)}><option value="">{usual}</option>{BUDDIES.map((b) => <option key={b.id} value={b.id}>{b.name}, {b.what}</option>)}</select>
          <Button small aria-label={`Try ${name.toLowerCase()}`} disabled={!buddy.on} onClick={() => { ui({ sheet: 'none' }); run() }}>Try</Button></span></li>
    )
  }
  return (
    <section className="who-brings" aria-labelledby="who-brings">
      <h3 id="who-brings">Who brings what</h3>
      <p className="fine">{buddy.on ? 'Pick a buddy for each kind of alert. It comes up with the alert and says it in its own words and voice. Small talk stays with your main buddy.' : 'Your buddy is switched off, so alerts come as plain cards. Turn it on in Buddy to use these.'}</p>
      <ul className="plain">
        {row(REST, 'Everything else', 'The default, for anything without a buddy of its own', `Main buddy (${main.name})`, () => testSignal('high'))}
        {ALERTS.map((a) => row(a.id, a.name, a.hint, `Default (${rest.name})`, () => notify({ ...a.sample, reason: 'You pressed Try in Settings.', priority: 'normal', own: true, rule: true })))}
      </ul>
    </section>
  )
}
