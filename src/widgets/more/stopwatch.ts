import { extra } from '../extra'

export default extra({ id: 'stopwatch', name: 'Stopwatch', icon: 'timer', about: 'Goes on after a restart, with laps', shelf: 'Handy', size: { w: 3, h: 3 }, words: 'lap chrono time', view: () => import('./views/stopwatch') })
