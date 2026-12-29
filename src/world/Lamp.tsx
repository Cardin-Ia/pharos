import { useLook } from '../app/theme'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Mark } from '../ui/Mark'
import { OWN_LIGHT } from './light'
import { useWorld } from './now'

/** What the light means right now, for anyone who points at it, tabs to it or has it read out. */
function useMeaning() {
  const on = useSettings((s) => s.world.lamp)
  const light = useWorld((s) => s.light)
  return on ? (light?.text ?? OWN_LIGHT) : null
}
const open = () => ui({ sheet: 'signals' })
const Tip = ({ text }: { text: string }) => <span className="lamp-tip" aria-hidden>{text}</span>

/** The name at the top. The small lighthouse in it has the same light as the big one. */
export function LampMark() {
  const text = useMeaning()
  const inside = <><Mark size={28} /><b>Pharos</b></>
  if (!text) return <span className="brand">{inside}</span>
  return <button type="button" className="brand" aria-label={`Pharos. ${text}${text.endsWith('.') ? '' : '.'} Opens your signals.`} onClick={open}>{inside}<Tip text={text} /></button>
}

/** Where nothing else says it, the lamp in the scene itself does. */
export function LampSpot() {
  const text = useMeaning()
  const { background } = useLook()
  if (!text || (background !== 'lighthouse' && background !== 'lens')) return null
  return <button type="button" className="lamp-spot" aria-label={`The lamp. ${text}${text.endsWith('.') ? '' : '.'} Opens your signals.`} onClick={open}><Tip text={text} /></button>
}
