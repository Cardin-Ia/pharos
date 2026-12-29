export type Priority = 'low' | 'normal' | 'high' | 'urgent'

export type NotifKind =
  | 'info' | 'deadline' | 'event' | 'mail' | 'code' | 'money' | 'focus' | 'success' | 'warning' | 'weather' | 'system'

export interface Notif {
  id: string
  title: string
  body?: string
  source: string
  kind: NotifKind
  priority: Priority
  ts: number
  read: boolean
  snoozedUntil?: number
  dismissedAt?: number
  /** Only http(s) links, only ever opened by a click. */
  url?: string
  /** The same key goes out once. */
  dedupeKey?: string
  /** Set when quiet hours or do not disturb held back the animation. */
  held?: 'dnd' | 'quiet'
  /** Something the person set or asked for themselves, like a reminder or a timer. Never held back. */
  own?: boolean
  /** The summary after a quiet stretch has counted this one. */
  told?: boolean
}

export type NewNotif = Omit<Notif, 'id' | 'ts' | 'read'> & { ts?: number }

export type Mode = 'dashboard' | 'minimal' | 'island' | 'dock' | 'deck' | 'tray'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type Step =
  | { type: 'app'; target: string; args?: string }
  | { type: 'url'; url: string }
  | { type: 'file'; path: string }
  | { type: 'command'; command: string; cwd?: string; showOutput?: boolean }
  | { type: 'script'; path: string; args?: string }
  | { type: 'request'; method: HttpMethod; url: string; headers?: string; body?: string }
  | { type: 'sound'; sound: string }
  | { type: 'theme'; theme: string }
  | { type: 'mode'; mode: Mode }
  | { type: 'timer'; minutes: number; label?: string }
  | { type: 'notify'; title: string; body?: string }
  | { type: 'dnd'; value: 'on' | 'off' | 'toggle' }
  | { type: 'profile'; profile: string }
  | { type: 'wait'; ms: number }

export type StepType = Step['type']

export interface Action {
  id: string
  label: string
  icon: string
  color: string
  steps: Step[]
  /** Always ask before running, even when nothing looks destructive. */
  confirm?: boolean
  hotkey?: string
  /** Shown on paired phones. */
  phone?: boolean
}

export interface FolderSlot {
  kind: 'folder'
  id: string
  label: string
  icon: string
  color: string
  board: string
}
export interface ActionSlot {
  kind: 'action'
  id: string
  action: Action
}
export type Slot = FolderSlot | ActionSlot

export interface Board {
  id: string
  name: string
  parent?: string
  slots: Slot[]
}

export interface Deck {
  pages: string[]
  boards: Record<string, Board>
}

export interface Task {
  id: string
  title: string
  done: boolean
  createdAt: number
  doneAt?: number
  due?: number
  /** The date was given without a time. */
  dueDay?: boolean
}

export interface Deadline {
  id: string
  title: string
  at: number
  createdAt: number
  tag?: string
  color?: string
}

export interface Note {
  id: string
  text: string
  updatedAt: number
  tint: number
}

export interface Reminder {
  id: string
  title: string
  at: number
  priority: Priority
  firedAt?: number
}

export interface CalEvent {
  uid: string
  title: string
  start: number
  end: number
  allDay: boolean
  location?: string
  url?: string
  calendar?: string
}
