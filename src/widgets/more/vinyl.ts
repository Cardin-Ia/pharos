import { extra } from '../extra'

export default extra({ id: 'vinyl', name: 'Vinyl player', icon: 'disc-3', about: 'What is playing, on a turntable', shelf: 'Music and video', size: { w: 4, h: 4 }, words: 'record music turntable spotify', view: () => import('./views/life-sounds').then((m) => ({ default: m.Vinyl })) })
