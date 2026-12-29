import { onOff, text } from '../../core/options'
import { extra } from '../extra'

export const options = { url: text('Address', 2000, 'https://'), bar: onOff('Address bar', true) }
export default extra({ id: 'webpage', name: 'Web player', icon: 'app-window', about: 'YouTube, Spotify or another page in a frame', shelf: 'Music and video', size: { w: 5, h: 5 }, words: 'youtube spotify embed browser video page iframe website', options, view: () => import('./views/webpage') })
