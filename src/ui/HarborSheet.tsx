import { ui } from '../store/ui'
import { Harbor } from '../world/Harbor'

export function HarborSheet() {
  return <Harbor close={() => ui({ sheet: 'none' })} />
}
