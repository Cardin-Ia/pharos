import { pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  from: pick('What is on it', 'tasks', [{ id: 'tasks', name: 'My tasks' }, { id: 'own', name: 'My own list' }]),
}
export default extra({ id: 'wheel', name: 'Decision wheel', icon: 'ferris-wheel', about: 'Spin it when you cannot choose what to do', shelf: 'Handy', size: { w: 4, h: 5 }, words: 'random choose pick spinner', options, view: () => import('./views/life-toys').then((m) => ({ default: m.Wheel })) })
