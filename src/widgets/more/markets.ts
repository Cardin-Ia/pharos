import { onOff, pick } from '../../core/options'
import { extra, fromOne } from '../extra'

export const options = { from: fromOne('markets'), look: pick('Look', 'list', [{ id: 'list', name: 'List' }, { id: 'big', name: 'One, large' }]), line: onOff('Line of the day', true) }
export default extra({ id: 'markets', name: 'Stocks and crypto', icon: 'chart-column', about: 'Prices you follow, and how the day went', shelf: 'News and money', size: { w: 3, h: 4 }, source: 'markets', words: 'nvda bitcoin shares ticker price money', options, view: () => import('./views/markets') })
