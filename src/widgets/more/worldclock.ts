import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  look: pick('Look', 'list', [{ id: 'list', name: 'List' }, { id: 'big', name: 'Big times' }]),
  slide: onOff('Slider to look at another time', true),
}
export default extra({ id: 'worldclock', name: 'World clock', icon: 'globe', about: 'The time in other places, now or at an hour you pick', shelf: 'Day', size: { w: 3, h: 4 }, words: 'time zone city timezone', options, view: () => import('./views/worldclock') })
