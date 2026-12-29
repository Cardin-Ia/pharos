import { onOff } from '../../core/options'
import { extra } from '../extra'

export const options = { bad: onOff('Only what failed or runs', false), title: onOff('What was changed', true) }
export default extra({ id: 'builds', name: 'Build status', icon: 'hammer', about: 'Whether your builds and tests pass', shelf: 'Code', size: { w: 4, h: 3 }, source: 'builds', words: 'ci actions github tests deploy', options, view: () => import('./views/builds') })
