import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = { show: pick('Show', 'open', [{ id: 'open', name: 'Not handed in' }, { id: 'all', name: 'Everything' }]), points: onOff('Points', true) }
export default extra({ id: 'assignments', name: 'Assignments', icon: 'graduation-cap', about: 'What is due in your courses, from Canvas', shelf: 'School and work', size: { w: 4, h: 5 }, source: 'canvas', words: 'homework canvas bcourses school', options, view: () => import('./views/assignments') })
