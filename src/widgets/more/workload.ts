import { amount } from '../../core/options'
import { extra } from '../extra'

export const options = {
  days: amount('Days ahead', 14, 7, 21, 7, (v) => `${v} days`), hours: amount('A full day', 5, 1, 12, 1, (v) => `${v} hours`), each: amount('A task takes', 30, 15, 120, 15, (v) => `${v} min`),
}
export default extra({ id: 'workload', name: 'Workload forecast', icon: 'gauge', about: 'How full the next two weeks are, from tasks, deadlines and events', shelf: 'Get things done', size: { w: 6, h: 5 }, words: 'capacity busy forecast', options, view: () => import('./views/life-boards').then((m) => ({ default: m.Workload })) })
