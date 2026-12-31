// The same schema runs before IPC and again before encryption. A leaf accepts
// scalars only, including when an imported layout contains unexpected objects.
type Schema = true | { [name: string]: Schema } | [Schema]
const fields = (names: string) => Object.fromEntries(names.split(' ').map(n => [n, true as const]))
const box = fields('left right top height pitch order')
const cells: Schema = [fields('i x y w h minW minH maxW maxH')]
const page: Schema = {
  id: true, name: true, layouts: { lg: cells, md: cells, sm: cells, xs: cells },
  items: [{ id: true, active: true, on: true, free: { lg: box, md: box, sm: box },
    widgets: [{ id: true, type: true, set: fields('title seconds style zone format digital face date size color lines count compact limit board days') }] }],
}
const feed = (data: Schema): Schema => ({ data, at: true, okAt: true, busy: true })
const schema: Schema = {
  layout: { active: true, profiles: [{ id: true, name: true, icon: true, page: true, pages: [page] }] },
  settings: { ...fields('theme background backgroundDim textSize clock24 celsius freePlacement name motion tilt'), customThemes: [{
    ...fields('id name dark opacity blur glow radius border density motion background look custom'),
    colors: fields('bg bg2 surface ink dim line accent accentInk support'),
    fonts: fields('display body displayWeight stretch upper'),
  }], buddy: fields('on id size x'), place: fields('name') },
  crew: { mates: [true], ways: { on: true } },
  data: {
    tasks: [fields('id title done createdAt doneAt due dueDay')],
    notes: [fields('id text tint updatedAt')],
    reminders: [fields('id title at priority firedAt')],
    deadlines: [fields('id title at tag color createdAt doneAt')],
    focusLog: [fields('at minutes label')], timer: fields('id kind label total endsAt left'),
  },
  pages: [true],
  boards: [{ id: true, name: true, parent: true, slots: [{ kind: true, id: true, label: true, icon: true, color: true, board: true, action: fields('id label icon color') }] }],
  live: {
    mail: feed([fields('id from subject snippet at unread to reply inbox box who')]),
    github: feed({ ...fields('partial unread unreadMore'), items: [fields('id title repo type at')], days: [fields('day count')], notices: [fields('id title repo reason')] }),
    tokens: feed({ ...fields('files duplicates scannedAt'), buckets: [fields('day provider model ctx fast billed input output cacheRead cacheWriteShort cacheWriteLong reasoning requests')] }),
    calendar: feed({ from: true, to: true, events: [fields('uid title start end allDay location calendar')] }),
    weather: feed({ now: fields('temp feels code wind humidity day'), today: fields('hi lo rain sunrise sunset'), hours: [fields('at temp code rain')], days: [fields('day hi lo code rain')] }),
    stats: feed({ ...fields('cpu memUsed memTotal diskUsed diskTotal uptime'), self: fields('cpu mem'), cores: [true], net: fields('down up') }),
    media: feed(fields('title artist album playing position duration')),
    history: { cpu: [true], mem: [true], down: [true], up: [true] },
  },
}
function pick(s: Schema, value: unknown): unknown {
  if (value == null) return value
  if (s === true) {
    if (typeof value === 'string') return /(?:https?:\/\/|file:|[A-Za-z]:\\|^\/|^~\/)/i.test(value) ? '…' : value
    return typeof value === 'number' || typeof value === 'boolean' ? value : undefined
  }
  if (Array.isArray(s)) return Array.isArray(value) ? value.map(v => pick(s[0], v)) : undefined
  if (typeof value !== 'object') return
  return Object.fromEntries(Object.entries(s).filter(([k]) => Object.hasOwn(value, k)).map(([k, rule]) => [k, pick(rule, (value as Record<string, unknown>)[k])]))
}
export const project = (input: unknown) => pick(schema, input)
