import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  start: pick('Starts on', 'mon', [{ id: 'mon', name: 'Monday' }, { id: 'today', name: 'Today' }]), events: onOff('Events of the day', true),
}
export default extra({ id: 'weekplan', name: 'Weekly planner', icon: 'calendar-range', about: 'Drag your tasks onto the days of the week', shelf: 'Get things done', size: { w: 8, h: 5 }, words: 'week plan schedule', options, view: () => import('./views/life-boards').then((m) => ({ default: m.WeekPlan })) })
