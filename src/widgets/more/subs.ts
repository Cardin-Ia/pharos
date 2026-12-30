import { extra } from '../extra'

export default extra({ id: 'subs', name: 'Subscriptions', icon: 'credit-card', about: 'What renews next and what it comes to each month', shelf: 'News and money', size: { w: 4, h: 5 }, words: 'recurring bills renewal', view: () => import('./views/life-money').then((m) => ({ default: m.Subs })) })
