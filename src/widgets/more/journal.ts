import { onOff } from '../../core/options'
import { extra } from '../extra'

export const options = {
  ask: onOff('A question to start with', true),
}
export default extra({ id: 'journal', name: 'Journal', icon: 'book-heart', about: 'A page for every day', shelf: 'Day', size: { w: 5, h: 5 }, words: 'diary write', options, view: () => import('./views/life-shelves').then((m) => ({ default: m.Journal })) })
