import { onOff } from '../../core/options'
import { extra } from '../extra'

export const options = { line: onOff('Timeline', true), todo: onOff('What is left to do', true) }
export default extra({ id: 'today', name: 'Your day', icon: 'sunrise', about: 'Today as a timeline: what is on, what is next and how long until then', shelf: 'Day', size: { w: 4, h: 6 }, words: 'today timeline agenda schedule next now plan focus', options, view: () => import('./views/today') })
