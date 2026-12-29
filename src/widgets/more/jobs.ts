import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  view: pick('Show as', 'auto', [{ id: 'auto', name: 'What fits' }, { id: 'board', name: 'Board' }, { id: 'list', name: 'List' }]),
  no: onOff('Column for the ones that said no', true),
}
export default extra({ id: 'jobs', name: 'Applications', icon: 'briefcase', about: 'Internships and jobs, from saved to offer', shelf: 'School and work', size: { w: 8, h: 6 }, words: 'internship job tracker career interview offer apply board kanban', options, view: () => import('./views/jobs') })
