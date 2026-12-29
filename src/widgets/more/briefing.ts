import { amount, onOff } from '../../core/options'
import { extra } from '../extra'

export const options = {
  weather: onOff('Weather', true), events: onOff('Events and classes', true), due: onOff('What is due', true),
  ahead: amount('Due in the next', 3, 1, 14, 1, (v) => (v === 1 ? 'day' : `${v} days`)),
  facts: amount('From your connections', 4, 0, 10, 1, (v) => (v ? `${v} lines` : 'None')),
}
export default extra({ id: 'briefing', name: 'Daily briefing', icon: 'sunrise', about: 'Today at a glance: events, what is due, weather and news of yours', shelf: 'Day', size: { w: 4, h: 6 }, words: 'today morning summary agenda brief', options, view: () => import('./views/briefing') })
