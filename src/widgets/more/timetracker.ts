import { extra } from '../extra'

export default extra({ id: 'timetracker', name: 'Time tracker', icon: 'clock', about: 'Start a clock on anything and see where the week went', shelf: 'Get things done', size: { w: 4, h: 6 }, words: 'hours timesheet track', view: () => import('./views/life-projects').then((m) => ({ default: m.Tracker })) })
