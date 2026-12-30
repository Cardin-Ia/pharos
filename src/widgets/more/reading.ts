import { extra } from '../extra'

export default extra({ id: 'reading', name: 'Reading list', icon: 'library', about: 'Books you want, books you are in, and how far', shelf: 'Handy', size: { w: 4, h: 5 }, words: 'books pages', view: () => import('./views/life-shelves').then((m) => ({ default: m.Reading })) })
