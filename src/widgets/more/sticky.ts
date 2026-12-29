import { pick } from '../../core/options'
import { extra } from '../extra'

export const options = { size: pick('Text', 'normal', [{ id: 'small', name: 'Small' }, { id: 'normal', name: 'Normal' }, { id: 'large', name: 'Large' }]) }
export default extra({ id: 'sticky', name: 'Sticky note', icon: 'sticky-note', about: 'One note in one color, always open', shelf: 'Get things done', size: { w: 3, h: 3 }, words: 'post-it memo note paper', options, view: () => import('./views/sticky') })
