import type { BuddyId } from '../store/settings'
export const BUDDIES: { id: BuddyId; name: string; what: string; about: string; color: string; hello: string; done: string }[] = [
  { id: 'wick', name: 'Wick', what: 'a lamp', about: 'Earnest. Glows brighter when it matters.', color: '#ffcb70', hello: 'I kept the light on.', done: 'Brilliant!' },
  { id: 'gus', name: 'Gus', what: 'a gull', about: 'Loud, proud and always early.', color: '#f4f4f0', hello: 'Oi. Got something for you.', done: 'Get in!' },
  { id: 'pinch', name: 'Pinch', what: 'a hermit crab', about: 'Shy. Lives in a tiny lighthouse.', color: '#ff7a59', hello: 'Um. Hello.', done: 'You did it.' },
  { id: 'bob', name: 'Bob', what: 'a buoy', about: 'Unshakeable. Rings for emergencies.', color: '#e4413a', hello: 'Steady as she goes.', done: 'Ding ding.' },
]
