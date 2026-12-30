import { text } from '../../core/options'
import { extra } from '../extra'

export const options = {
  only: text('Only runs named', 80, 'deploy, release', 'Empty shows what looks like a deployment.'),
}
export default extra({ id: 'deploys', name: 'Deployment monitor', icon: 'cloud-upload', about: 'Your deploy and release runs, from GitHub builds', shelf: 'Code', size: { w: 5, h: 5 }, words: 'release publish ship ci', options, view: () => import('./views/life-dev').then((m) => ({ default: m.Deploys })) })
