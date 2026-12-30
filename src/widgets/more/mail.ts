import { amount, onOff } from '../../core/options'
import { extra, fromOne } from '../extra'

export const options = { from: fromOne('gmailweb'), split: onOff('Split by account', true), most: amount('At most, for each account', 5, 1, 10), snippet: onOff('First words of each message', true) }
export default extra({ id: 'mail', name: 'Mail', icon: 'mail', about: 'Inbox, sent and drafts, from one account or all of them', shelf: 'School and work', size: { w: 4, h: 5 }, source: 'gmailweb', words: 'gmail email sent drafts inbox accounts personal school', options, view: () => import('./views/mail') })
