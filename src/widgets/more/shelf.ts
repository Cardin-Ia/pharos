import { amount } from '../../core/options'
import { extra } from '../extra'

export const options = { most: amount('Keep at most', 30, 5, 100, 5) }
export default extra({ id: 'shelf', name: 'Clipboard shelf', icon: 'clipboard', about: 'Paste or drop things here, copy them back with one press', shelf: 'Handy', size: { w: 4, h: 4 }, words: 'copy paste snippets pasteboard', options, view: () => import('./views/shelf') })
