import { pick } from '../../core/options'
import { extra } from '../extra'

export const options = { look: pick('Look', 'tiles', [{ id: 'tiles', name: 'Tiles' }, { id: 'list', name: 'List' }]) }
export default extra({ id: 'quicklinks', name: 'Quick links', icon: 'link', about: 'The pages you open all the time', shelf: 'Handy', size: { w: 4, h: 3 }, words: 'bookmarks favorites websites', options, view: () => import('./views/quicklinks') })
