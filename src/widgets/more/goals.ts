import { onOff, pick } from '../../core/options'
import { useThings } from '../../store/things'
import { extra } from '../extra'

export const options = {
  which: pick('Show', '', () => [{ id: '', name: 'All goals' }, ...useThings.getState().goals.map((g) => ({ id: g.id, name: g.title }))]),
  pace: onOff('What it takes per day', true),
}
export default extra({ id: 'goals', name: 'Goals', icon: 'goal', about: 'A number to reach, by hand or from your focus and tasks', shelf: 'Get things done', size: { w: 4, h: 4 }, words: 'target progress number', options, view: () => import('./views/goals') })
