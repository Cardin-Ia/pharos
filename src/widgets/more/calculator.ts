import { pick } from '../../core/options'
import { extra } from '../extra'

export const options = { open: pick('Opens on', 'sum', [{ id: 'sum', name: 'Sums' }, { id: 'units', name: 'Units' }]) }
export default extra({ id: 'calculator', name: 'Calculator', icon: 'calculator', about: 'Sums as you would write them, and units', shelf: 'Handy', size: { w: 3, h: 5 }, words: 'convert converter units math percent', options, view: () => import('./views/calculator') })
