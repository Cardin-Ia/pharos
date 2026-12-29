import { amount, onOff, pick } from '../../core/options'
import { extra } from '../extra'

const long = (v: number) => (v < 60 ? `${v} s` : `${v / 60} min`)
export const options = {
  every: amount('Next picture after', 30, 10, 600, 10, long),
  play: onOff('Change by itself', true),
  fit: pick('Picture', 'fill', [{ id: 'fill', name: 'Fills the frame' }, { id: 'whole', name: 'Shows all of it' }]),
  mixed: onOff('Mixed order', false),
}
export default extra({ id: 'photos', name: 'Photo frame', icon: 'images', about: 'Your own pictures, kept on this device', shelf: 'Handy', size: { w: 4, h: 4 }, words: 'picture slideshow image gallery', options, view: () => import('./views/photos') })
