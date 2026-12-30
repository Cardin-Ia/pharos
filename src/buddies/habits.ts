/** What can be set about how a buddy behaves, and what it remembers. Apart from the rest, so that saving it does not load the rest. */
export type Chat = 'quiet' | 'normal' | 'chatty'
export interface TalkSetting { chat: Chat; /** Not a word until this moment. */ hushUntil?: number; /** The morning briefing and the evening wrap-up. */ brief: boolean }
export const TALK: TalkSetting = { chat: 'normal', brief: true }
export const hushed = (t: Pick<TalkSetting, 'hushUntil'>, now: number) => !!t.hushUntil && t.hushUntil > now

/** As it is saved. The end of a hush is kept by itself, since that is about today and not about how somebody likes it. */
export interface Habits { chat: Chat; brief: boolean; /** Walks to the widget it talks about, points at it and lights it up. */ point: boolean; /** Sits on widgets and peeks over them. */ sit: boolean }
export const HABITS: Habits = { chat: TALK.chat, brief: TALK.brief, point: true, sit: true }

export interface VoiceSetting { on: boolean; volume: number; /** The voiceURI that was picked, or null for the first good one. */ uri: string | null; /** Natural voices or those of the device. Nobody has said while it is missing. */ kind?: 'natural' | 'system'; /** The natural voice of each buddy, where it is not its own. */ own?: Partial<Record<'wick' | 'gus' | 'pinch' | 'bob', string>>; /** The natural voices were offered once. */ offered?: true }
export const VOICE: VoiceSetting = { on: false, volume: 0.8, uri: null }

/** What was said when. Small, and safe to save. */
export interface Memory { at: Record<string, number>; last: number }
export const newMemory = (): Memory => ({ at: {}, last: 0 })
