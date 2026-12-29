import { pick } from '../../core/options'
import { useThings } from '../../store/things'
import { extra } from '../extra'

export const options = {
  look: pick('Look', 'days', [{ id: 'days', name: 'Days' }, { id: 'clock', name: 'To the second' }, { id: 'ring', name: 'Ring' }, { id: 'dots', name: 'A dot for each day' }]),
  which: pick('Show', '', () => [{ id: '', name: 'All, the next one first' }, ...useThings.getState().counts.map((c) => ({ id: c.id, name: c.title }))]),
}
export default extra({ id: 'countdowns', name: 'Countdowns', icon: 'hourglass', about: 'Days until, or since, any date you like', shelf: 'Day', size: { w: 3, h: 4 }, words: 'days until birthday holiday anniversary trip event', options, view: () => import('./views/countdowns') })
