import { onOff, pick } from '../../core/options'
import { extra } from '../extra'

export const options = { over: onOff('What is over', true), logos: onOff('Logos', true), of: pick('Which', '', [{ id: '', name: 'All' }, { id: 'sports', name: 'Sports' }, { id: 'valorant', name: 'Valorant' }]) }
export default extra({ id: 'matches', name: 'Matches', icon: 'trophy', about: 'Live scores and the next games of your teams', shelf: 'Going out', size: { w: 4, h: 4 }, source: 'sports', words: 'sports scores valorant nba nfl soccer football esports games', options, view: () => import('./views/matches') })
