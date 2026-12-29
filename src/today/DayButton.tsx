import { useNow } from '../ui/kit'
// What is saved is read before anything is drawn, so the plans have to be known from the start.
import './plan'
import { ui } from '../store/ui'

/** Today's date in the top bar. It opens the whole day. */
export function DayButton() {
  const d = new Date(useNow(60e3))
  return (
    <button type="button" className="day-btn" aria-label={`Your day, ${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`} title="Your day" onClick={() => ui({ sheet: 'today' })}>
      <span>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span><b>{d.getDate()}</b>
    </button>
  )
}
