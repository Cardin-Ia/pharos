import { useSettings } from '../store/settings'
import { Row, Segmented } from './kit'
import { DepthPeek } from './Peek'

/** The big switch: the same app in depth, or flat with pixel art. */
export function DepthRow() {
  const { depth, set } = useSettings()
  return <Row title="Draw everything in" peek={<DepthPeek />} hint={depth === '2d' ? 'Flat cards and keys, a pixel lighthouse, and buddies as sprites.' : 'Real 3D scenes and buddies, with cards and keys that have depth.'}><Segmented label="Draw everything in" value={depth} set={(depth) => set({ depth })} options={[{ id: '3d', name: '3D' }, { id: '2d', name: '2D' }]} /></Row>
}
