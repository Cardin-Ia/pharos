import { extra } from '../extra'

export default extra({ id: 'ambient', name: 'Ambient mixer', icon: 'audio-lines', about: 'Rain, sea, wind, fire and a cafe, mixed by you', shelf: 'Music and video', size: { w: 4, h: 4 }, words: 'noise focus background sounds relax', view: () => import('./views/life-sounds').then((m) => ({ default: m.Ambient })) })
