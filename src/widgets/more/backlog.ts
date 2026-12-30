import { extra } from '../extra'

export default extra({ id: 'backlog', name: 'Movies and games', icon: 'film', about: 'What to watch and play next', shelf: 'Handy', size: { w: 4, h: 5 }, words: 'backlog watchlist shows', view: () => import('./views/life-shelves').then((m) => ({ default: m.Backlog })) })
