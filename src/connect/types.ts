import type { NowPlaying, PlayerCommand } from '../platform/types'
import type { Options, Settings } from '../core/options'
import type { CalEvent, NotifKind, Priority } from '../core/types'

/** One request. `{{name}}` anywhere in it stands for a key the person saved. It is filled in at the last moment, outside the page on desktop. */
export interface Ask { url: string; method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string }
export interface Answer { status: number; text: string; /** Only the few headers that say how to go on: retry-after, link, content-type. */ headers: Record<string, string> }

/** Something a person can read and act on. Anything else that is thrown counts as a bug. */
export class Trouble extends Error {
  /** `wait` is how long to leave the other side alone, in milliseconds. */
  constructor(message: string, readonly wait?: number) { super(message) }
}

/** For an answer that came, but does not look the way it should. The last good copy stays up. */
export const odd = (name: string) => new Trouble(`${name} answered in a way Pharos does not understand.`)

/** Signing in with the browser, without a secret of our own. In a request, `{{signin}}` stands for the access token. */
export interface SignIn {
  authorize: string
  token: string
  scopes: string[]
  /** The setting that holds the person's own client ID. */
  client: string
  /** The only hosts the access token may go to. */
  hosts: string[]
  /** Extra values for the sign-in address. */
  more?: Record<string, string>
  /** How a web page may do it: with a code, with a token that lasts an hour, or not at all. */
  web: 'code' | 'token' | null
  /** Fixed requests for what it may do besides reading. */
  controls?: Partial<Record<PlayerCommand, (value: number, now: NowPlaying | null) => { url: string; method: 'PUT' | 'POST' }>>
}

export interface Io {
  now: number
  /** The day being viewed, if a calendar needs to reach further. */
  day?: number
  /** In the desktop app, where a request may go to places a browser is not let into. */
  desktop: boolean
  set: Settings
  /** Whether this optional key was filled in. */
  has(key: string): boolean
  /** Throws a Trouble for anything but a good answer. */
  text(ask: string | Ask): Promise<string>
  json<T = any>(ask: string | Ask): Promise<T>
  /** The answer as it came, also when it is a refusal. */
  ask(ask: string | Ask): Promise<Answer>
  /** What the last good load brought, if any. */
  had: any
  /** A part the rest can do without. When it fails, that is said, and what is given last takes its place. */
  part<T>(what: string, job: () => Promise<T>, instead: T): Promise<T>
}

export interface News { id: string; /** For a value that goes up and down, like a grade: the start of all its ids. Only the last one counts as known. */ of?: string; title: string; body?: string; url?: string; priority?: Priority; kind?: NotifKind }
export interface Dated { id: string; title: string; at: number; url?: string; done?: boolean; /** The course, team or place it belongs to. */ of?: string }
/** One true sentence, for the buddies, the briefing and the command bar. Higher `weight` goes first, from 0 to 10. */
export interface Fact { id: string; text: string; weight: number; url?: string }
export interface Count { name: string; /** 2026-12-29 to how many. */ days: Map<string, number>; unit: (n: number) => string }
export type Group = 'Calendars' | 'School' | 'Code' | 'Music' | 'News' | 'Money' | 'Going out' | 'Games and sport' | 'Friends' | 'Your own'

/**
 * Something Pharos can be connected to. Put one in src/connect/sources and it shows up by itself: in Connections with its
 * steps, a test and a status, and with everything it has to tell in signals, statistics, the command bar and the buddies.
 */
export interface Source<D = any> {
  id: string
  name: string
  /** What it brings, in one line. */
  about: string
  group: Group
  icon: string
  /** True when a browser can do it. Otherwise why not, and what to do instead, in one or two sentences. */
  web: true | string
  /** Something to know that is not a fault, like whose limits apply. */
  note?: string
  /** Can be connected more than once, like news feeds. */
  many?: true
  /** What to do before the form can be filled in. Empty when there is nothing to it. */
  steps: { text: string; url?: string }[]
  /** What the form asks for, apart from keys. */
  fields: Options
  /** Fields that cannot stay empty. */
  needs?: string[]
  keys?: Record<string, { name: string; placeholder?: string; hint?: string; optional?: true }>
  /** Fields with an address that can be a key by itself, like a private feed. One that looks like it stays out of files. */
  own?: string[]
  signIn?: SignIn
  /** The hosts a key may be sent to, each with its port if it has one. Fixed when the key is saved, so nothing that changes later can send it elsewhere. */
  hosts?(set: Settings, keys: Record<string, string>): string[]
  /** How long a copy stays fresh, in milliseconds. */
  every: number
  /** The same, when the person can choose it. */
  pace?(set: Settings, keys: string[]): number
  load(io: Io): Promise<D>
  /** What the test says when it worked, like "Found 4 courses and 12 assignments". Real numbers from the answer. */
  found(data: D): string
  /** What is worth a signal. The first load is taken as known, so connecting something never floods anyone. */
  news?(data: D, set: Settings): News[]
  dates?(data: D, set: Settings): Dated[]
  events?(data: D, set: Settings): CalEvent[]
  facts?(data: D, set: Settings, now: number): Fact[]
  counts?(data: D, set: Settings): Count[]
  /** Made-up data for the demo, which is labeled as such. */
  demo(now: number): D
}
export const source = <D>(s: Source<D>) => s

export interface Link { id: string; source: string; name?: string; set: Settings; /** Which keys were saved. */ keys: string[]; on: boolean; added: number; /** When it was last set up. An answer to an older setup does not count. */ rev?: number }
