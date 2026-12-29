import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  view: pick('Below the next class', 'auto', [{ id: 'auto', name: 'What fits' }, { id: 'week', name: 'Week' }, { id: 'day', name: 'Day' }]),
  weekend: onOff('Saturday and Sunday', false, 'They also show when a class is on one of them.'),
}
export default extra({ id: 'classes', name: 'Class schedule', icon: 'school', about: 'What is on now, what is next and where, and your week', shelf: 'School and work', size: { w: 5, h: 5 }, words: 'timetable course lecture room school university', options, view: () => import('./views/classes') })
