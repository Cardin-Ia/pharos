import { extra } from '../extra'

export default extra({ id: 'milestones', name: 'Milestones', icon: 'milestone', about: 'What you got done and what is ahead, on one line', shelf: 'Get things done', size: { w: 5, h: 4 }, words: 'timeline achievements', view: () => import('./views/life-shelves').then((m) => ({ default: m.Milestones })) })
