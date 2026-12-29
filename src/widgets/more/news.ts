import { amount, onOff } from '../../core/options'
import { extra, fromOne } from '../extra'

export const options = { from: fromOne('feed'), pictures: onOff('Pictures', true), most: amount('At most', 20, 3, 50) }
export default extra({ id: 'news', name: 'News', icon: 'rss', about: 'The latest from the feeds you follow', shelf: 'News and money', size: { w: 4, h: 5 }, source: 'feed', words: 'rss blog headlines podcast', options, view: () => import('./views/news') })
