import { onOff } from '../../core/options'
import { extra, fromOne } from '../extra'

export const options = { from: fromOne('discord'), people: onOff('Who is online', true) }
export default extra({ id: 'discord', name: 'Discord', icon: 'message-circle', about: 'Who is on your server and in voice', shelf: 'Going out', size: { w: 3, h: 4 }, source: 'discord', words: 'voice friends chat server', options, view: () => import('./views/discord') })
