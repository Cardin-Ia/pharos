import { durations } from '../buddies/gestures'
import type { Act } from '../buddies/brain'
import type { Step } from './move'
import type { Tool } from './state'

/** A performance is a short sequence. The pose mixer eases between beats. */
type Beat = [Act, number, ('left' | 'right' | 'up')?]
export const shows = {
  'Facepalm': [['facepalm', durations.facepalm]],
  'Applause': [['applause', durations.applause]],
  'Dramatic faint': [['faint', durations.faint]],
  'Check the map': [['read', 2.8], ['think', 1.2], ['point', 1.5, 'right']],
  'Spot a sail': [['look', 1.2, 'left'], ['startle', 0.7], ['wave', 2.3]],
  'Look for land': [['look', 1.2, 'right'], ['look', 1.4, 'left'], ['point', 2, 'up']],
  'Count the stars': [['point', 1, 'up'], ['think', 1.8], ['look', 2.2, 'up']],
  'Follow a firefly': [['look', 0.9, 'left'], ['look', 0.7, 'right'], ['twirl', 1.4], ['look', 1, 'up']],
  'Morning stretch': [['sleepy', 2.1], ['stretch', 2.6], ['wave', 1.5]],
  'Bedtime story': [['read', 3], ['sleepy', 2.5], ['sit', 3]],
  'Warm up': [['shiver', 1.4], ['stretch', 2.5], ['dance', 2]],
  'Lost the beat': [['dance', 1.6], ['dizzy', 2.6], ['listen', 2.1]],
  'Spin class': [['stretch', 1.5], ['twirl', 2.8], ['dizzy', 1.6]],
  'Tiny encore': [['dance', 2.2], ['twirl', 1.4], ['wave', 1.5]],
  'Heard a splash': [['listen', 2], ['startle', 1], ['look', 2, 'left']],
  'Juggling lesson': [['toss', 3], ['worry', 1.4], ['toss', 1.5]],
  'Surprise catch': [['look', 1.1, 'up'], ['startle', 0.8], ['toss', 3]],
  'Light shower': [['look', 1, 'up'], ['umbrella', 3.2], ['shiver', 1.5]],
  'Rain dance': [['umbrella', 2.4], ['dance', 3], ['twirl', 1.4]],
  'Slow break': [['stretch', 2.6], ['sit', 3], ['listen', 2]],
  'Debug a problem': [['read', 2], ['worry', 1.4], ['think', 2], ['toss', 1.5]],
  'Double check': [['read', 2.2], ['think', 1.5], ['read', 2]],
  'Finish a list': [['read', 2.5], ['point', 1, 'right'], ['wave', 1.5]],
  'Inspect the deck': [['think', 1], ['point', 1.2, 'left'], ['stretch', 1.3], ['look', 1, 'right']],
  'Pose for a picture': [['wave', 1.5], ['twirl', 1.4], ['sit', 2]],
  'Fishing lesson': [['sit', 3.5], ['startle', 0.9], ['toss', 1.5]],
  'Pick a song': [['listen', 2], ['think', 1.5], ['dance', 3.2]],
  'Find a quiet spot': [['look', 1, 'left'], ['look', 1, 'right'], ['sleepy', 2.5]],
  'Balance trick': [['twirl', 1.4], ['stretch', 2], ['dizzy', 1.8], ['wave', 1.3]],
} satisfies Record<string, Beat[]>
export type Show = keyof typeof shows
const special: Record<Tool, Show | null> = {
  none: null, laptop: 'Debug a problem', mug: 'Slow break', rod: 'Fishing lesson', headphones: 'Pick a song',
  telescope: 'Look for land', clipboard: 'Finish a list', pillow: 'Bedtime story', belt: 'Inspect the deck',
  camera: 'Pose for a picture', skateboard: 'Balance trick',
}
const choices = Object.keys(shows) as Show[]
export function performShow(tool: Tool, rand = Math.random): Step[] {
  const name = special[tool] && rand() < 0.55 ? special[tool]! : choices[Math.floor(rand() * choices.length)]!
  return shows[name].map(([act, s, dir]: Beat) => ({ do: 'act', act, s, dir }))
}
