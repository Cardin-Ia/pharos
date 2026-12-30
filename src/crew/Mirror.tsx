import { useMemo, useRef } from 'react'
import Figure from '../buddies/Figure'
import { newBrain } from '../buddies/brain'
import { feel, newPose } from '../buddies/pose'
import { useLook } from '../app/theme'
import type { BuddyId } from '../store/settings'
/** Somebody standing in front of the mirror, to see how the clothes look. */
export default function Mirror({ id }: { id: BuddyId }) {
  const { calm } = useLook()
  const brain = useRef(newBrain(0.4, 300)), pose = useMemo(newPose, [])
  const turn = useMemo(() => (dt: number) => { const b = brain.current; b.age += dt; b.face = calm ? 0.2 : Math.sin(pose.t * 0.7) * 0.8; feel(pose, b, dt, calm, { x: 0, y: 0 }) }, [pose, calm])
  const least = useMemo(() => () => 33, [])
  return <Figure id={id} brain={brain} pose={pose} turn={turn} least={least} still={calm} />
}
