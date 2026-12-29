import { extra } from '../extra'

export default extra({ id: 'timers', name: 'Timers', icon: 'alarm-clock', about: 'As many as you need, each with a name', shelf: 'Handy', size: { w: 3, h: 4 }, words: 'countdown kitchen cooking tea egg alarm', view: () => import('./views/timers') })
