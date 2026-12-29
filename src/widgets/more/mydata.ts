import { pick, text } from '../../core/options'
import { extra, fromOne } from '../extra'

const path = (name: string, hint?: string) => text(name, 300, 'main/temp', hint)
export const SLOTS = [1, 2, 3, 4] as const
export const options = {
  title: text('Title', 60),
  from: fromOne('service'),
  look: pick('Look', 'rows', [{ id: 'rows', name: 'Names and values' }, { id: 'big', name: 'One big value' }, { id: 'bar', name: 'Bars' }, { id: 'list', name: 'List' }]),
  list: path('List', 'Only for the look "List": where the list is. The fields are then looked for in each entry of it.'),
  p1: path('Field 1', 'The widget itself can fill these in: press "Pick fields" in it.'), n1: text('Its name', 40), u1: text('Its unit', 12, '°, %, km'),
  p2: path('Field 2'), n2: text('Its name', 40), u2: text('Its unit', 12),
  p3: path('Field 3'), n3: text('Its name', 40), u3: text('Its unit', 12),
  p4: path('Field 4'), n4: text('Its name', 40), u4: text('Its unit', 12),
}
export default extra({ id: 'mydata', name: 'My data', icon: 'plug', about: 'Build your own widget from any web service', shelf: 'Handy', size: { w: 3, h: 3 }, source: 'service', words: 'custom api json builder own app', options, view: () => import('./views/mydata') })
