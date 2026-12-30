import { create } from 'zustand'
import { platform } from '../platform'

interface Front {
  /** The app in front, by its name. Null while nobody needs to know, and in a browser. */
  app: string | null
  since: number
  /** The app that was closed last, and when. */
  ended: { app: string; at: number } | null
}
/**
 * What the buddies know of the computer around them. Never saved. It works in every window, and only while something asks
 * for it: the switch in the settings for the buddies, a page of the deck, or a rule. See watchSystem in engine/keys.ts.
 */
export const useFront = create<Front>(() => ({ app: null, since: 0, ended: null }))
platform.on('front', (app) => useFront.setState({ app: app || null, since: Date.now(), ...(!app && { ended: null }) }))
platform.on('ended', (app) => useFront.setState((s) => ({ ended: { app, at: Date.now() }, ...(s.app === app && { app: null, since: Date.now() }) })))
