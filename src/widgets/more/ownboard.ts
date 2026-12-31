import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  from: pick('Cards', 'own', [{ id: 'own', name: 'Its own' }, { id: 'tasks', name: 'My tasks' }, { id: 'both', name: 'Both' }, { id: 'shared', name: 'Shared task board' }], 'Shared task board uses the same columns and task positions everywhere, including your old Kanban boards. Other choices keep columns on this widget.'),
  done: onOff('Finished cards', true),
  count: onOff('How many are in each column', true),
}
export default extra({ id: 'ownboard', name: 'Custom board', icon: 'square-kanban', about: 'Columns you name, with cards of its own or your tasks', shelf: 'Get things done', size: { w: 7, h: 6 }, words: 'kanban board trello cards columns project', options, view: () => import('./views/ownboard') })
