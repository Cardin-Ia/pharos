import { onOff } from '../../core/options'
import { extra } from '../extra'

export const options = { letters: onOff('Letter grades', true), none: onOff('Courses without a grade', true) }
export default extra({ id: 'grades', name: 'Grades', icon: 'chart-column', about: 'How you stand in each course, from Canvas', shelf: 'School and work', size: { w: 3, h: 3 }, source: 'canvas', words: 'canvas bcourses gpa score courses', options, view: () => import('./views/grades') })
