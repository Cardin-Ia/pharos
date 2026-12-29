import { amount, onOff } from '../../core/options'
import { extra, fromOne } from '../extra'

export const options = { from: fromOne('bart'), walk: amount('Walk to the station', 0, 0, 40, 1, (v) => (v ? `${v} min` : 'None')), alerts: onOff('Delays and warnings', true) }
export default extra({ id: 'transit', name: 'BART departures', icon: 'train', about: 'The next trains, and when to leave to catch one', shelf: 'Going out', size: { w: 3, h: 4 }, source: 'bart', words: 'train bart transit bus commute', options, view: () => import('./views/transit') })
