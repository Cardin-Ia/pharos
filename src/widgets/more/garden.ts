import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  span: pick('Shows', 'month', [{ id: 'week', name: 'This week' }, { id: 'month', name: 'This month' }, { id: 'ever', name: 'Everything' }]), start: onOff('Button to start focus', true),
}
export default extra({ id: 'garden', name: 'Focus garden', icon: 'sprout', about: 'Every focus session grows a plant. Nothing ever wilts', shelf: 'Get things done', size: { w: 5, h: 4 }, words: 'pomodoro plants forest', options, view: () => import('./views/life-garden').then((m) => ({ default: m.Garden })) })
