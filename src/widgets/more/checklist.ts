import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  done: pick('Ticked ones', 'end', [{ id: 'stay', name: 'Stay in place' }, { id: 'end', name: 'Go to the end' }, { id: 'hide', name: 'Hide' }]),
  count: onOff('How many are done', true),
}
export default extra({ id: 'checklist', name: 'Checklist', icon: 'square-check', about: 'A list of its own, to tick off and use again', shelf: 'Get things done', size: { w: 3, h: 4 }, words: 'packing shopping groceries list todo', options, view: () => import('./views/checklist') })
