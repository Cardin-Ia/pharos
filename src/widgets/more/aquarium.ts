import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  light: pick('Light', 'auto', [{ id: 'auto', name: 'By the time of day' }, { id: 'day', name: 'Day' }, { id: 'night', name: 'Night' }]), plants: onOff('Plants', true), bubbles: onOff('Bubbles', true),
}
export default extra({ id: 'aquarium', name: 'Aquarium', icon: 'fish', about: 'Fish of your own. Click the water to feed them', shelf: 'Handy', size: { w: 5, h: 4 }, words: 'relax pet tank', options, view: () => import('./views/life-aquarium').then((m) => ({ default: m.Aquarium })) })
