import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { BODY } from '../buddies/bodies'
import { PoseNow } from '../buddies/parts'
import { newPose } from '../buddies/pose'
import { useCrew, wearOf } from '../crew/state'
import { WearNow } from '../crew/Worn'
import { useSettings, type BuddyId } from '../store/settings'
import { useWorld } from '../world/now'

export function Keeper({ still }: { still: boolean }) {
  const id = useSettings((s) => s.lighthouseKeeper && s.buddy.on && !s.roam?.hidden ? s.buddy.id : null)
  const get = useThree((s) => s.get)
  useEffect(() => {
    if (still && !document.hidden) {
      const { advance, clock } = get()
      advance(clock.elapsedTime)
    }
  }, [get, still, id])
  return id ? <Patrol key={id} id={id} still={still} /> : null
}

function Patrol({ id, still }: { id: BuddyId; still: boolean }) {
  const group = useRef<Group>(null)
  const pose = useMemo(() => ({ ...newPose(), id }), [id])
  const Body = BODY[id], outfit = wearOf(useCrew(), id)
  useFrame((_, delta) => {
    if (!group.current) return
    const dt = still || useWorld.getState().focus ? 0 : Math.min(delta, 0.1)
    pose.t += dt
    pose.stride += dt * 1.55
    pose.walking = dt ? 1 : 0
    const a = 0.7 + pose.t * 0.42
    group.current.position.set(Math.sin(a) * 0.91, 8.68 + (dt ? Math.abs(Math.sin(pose.stride * 6.28)) * 0.035 : 0), Math.cos(a) * 0.91)
    group.current.rotation.y = a + (dt ? 1.1 : 0)
  }, -1)
  return <group ref={group} scale={0.28}><PoseNow value={pose}><WearNow value={outfit}><Body /></WearNow></PoseNow></group>
}
