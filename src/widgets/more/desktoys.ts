import { pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  first: pick('Opens on', 'wrap', [{ id: 'wrap', name: 'Bubble wrap' }, { id: 'spin', name: 'Spinner' }, { id: 'sand', name: 'Sand' }]),
}
export default extra({ id: 'desktoys', name: 'Desk toys', icon: 'blocks', about: 'Bubble wrap, a spinner and a tray of sand', shelf: 'Handy', size: { w: 4, h: 4 }, words: 'fidget zen bubble wrap relax', options, view: () => import('./views/life-toys').then((m) => ({ default: m.Toys })) })
