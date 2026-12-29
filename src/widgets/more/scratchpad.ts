import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  font: pick('Letters', 'plain', [{ id: 'plain', name: 'Plain' }, { id: 'mono', name: 'All as wide' }]),
  size: pick('Text', 'normal', [{ id: 'small', name: 'Small' }, { id: 'normal', name: 'Normal' }, { id: 'large', name: 'Large' }]),
  own: onOff('A text of its own', false, 'Otherwise every scratchpad shows the same one.'),
}
export default extra({ id: 'scratchpad', name: 'Scratchpad', icon: 'notebook-pen', about: 'Room to write anything down, the same on every page', shelf: 'Get things done', size: { w: 5, h: 5 }, words: 'text draft write paste editor', options, view: () => import('./views/scratchpad') })
