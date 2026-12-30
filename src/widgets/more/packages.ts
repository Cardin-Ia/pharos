import { extra } from '../extra'

export default extra({ id: 'packages', name: 'Packages', icon: 'package', about: 'What is on its way, with a link to follow it', shelf: 'Going out', size: { w: 4, h: 4 }, words: 'parcel tracking delivery ups fedex', view: () => import('./views/life-shelves').then((m) => ({ default: m.Packages })) })
