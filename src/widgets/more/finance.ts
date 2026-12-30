import { extra } from '../extra'

export default extra({ id: 'finance', name: 'Finance overview', icon: 'piggy-bank', about: 'What came in and what went out, from your own entries', shelf: 'News and money', size: { w: 5, h: 5 }, words: 'budget spending income expenses', view: () => import('./views/life-money').then((m) => ({ default: m.Finance })) })
