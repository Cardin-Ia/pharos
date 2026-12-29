import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  all: onOff('Also the ones that are not for today', true),
  order: pick('Order', 'mine', [{ id: 'mine', name: 'As added' }, { id: 'open', name: 'Open ones first' }]),
}
export default extra({ id: 'habits', name: 'Habits', icon: 'repeat', about: 'Tick today, keep the streak, see the last weeks', shelf: 'Get things done', size: { w: 4, h: 4 }, words: 'streak daily routine tracker', options, view: () => import('./views/habits') })
