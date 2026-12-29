import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  range: pick('Opens on', 'week', [{ id: 'week', name: '7 days' }, { id: 'month', name: '30 days' }, { id: 'quarter', name: '12 weeks' }]),
  on: onOff('What you worked on', true),
  hours: onOff('Time of day', true),
}
export default extra({ id: 'focusstats', name: 'Pomodoro stats', icon: 'chart-column', about: 'Your focus sessions by day, by hour and by topic', shelf: 'Get things done', size: { w: 5, h: 5 }, words: 'focus timer sessions statistics minutes pomodoro', options, view: () => import('./views/focusstats') })
