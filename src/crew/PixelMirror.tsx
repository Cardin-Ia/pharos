import { useCallback, useMemo, useRef } from 'react'
import Sprite from '../buddies/Sprite'
import { newBrain } from '../buddies/brain'
import { newPose } from '../buddies/pose'
import type { BuddyId } from '../store/settings'

export default function PixelMirror({ id }: { id: BuddyId }) {
  const brain = useRef(newBrain(0.5, 300)), pose = useMemo(newPose, []), cell = useRef(0)
  const rest = useCallback(() => 400, [])
  return <Sprite id={id} brain={brain} pose={pose} cell={cell} still turn={rest} least={rest} />
}
