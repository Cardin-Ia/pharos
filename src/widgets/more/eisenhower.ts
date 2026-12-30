import { extra } from '../extra'

export default extra({ id: 'eisenhower', name: 'Priority matrix', icon: 'grid-2x2', about: 'Your tasks by urgent and important', shelf: 'Get things done', size: { w: 5, h: 6 }, words: 'eisenhower quadrant urgent important', view: () => import('./views/life-boards').then((m) => ({ default: m.Matrix })) })
