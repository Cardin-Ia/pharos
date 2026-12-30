import { extra } from '../extra'
export default extra({ id: 'crew', name: 'Crew', icon: 'users', about: 'What your buddies did, and what waits for your yes', shelf: 'Pharos', size: { w: 4, h: 5 }, words: 'buddy buddies activity jobs history undo', view: () => import('./views/crew') })
