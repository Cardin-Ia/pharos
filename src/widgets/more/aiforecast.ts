import { extra } from '../extra'

export default extra({ id: 'aiforecast', name: 'AI budget forecast', icon: 'trending-up', about: 'Where your AI spending ends up this month', shelf: 'Code', size: { w: 5, h: 4 }, words: 'tokens cost budget claude codex', view: () => import('./views/life-ai').then((m) => ({ default: m.Forecast })) })
