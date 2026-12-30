import { extra } from '../extra'
export default extra({ id: 'harbor', name: 'Harbor', icon: 'ship', about: 'A small town that grows with what you get done', shelf: 'Pharos', size: { w: 5, h: 5 }, words: 'world village ships lighthouse goals', view: () => import('./views/harbor') })
