// The same schema runs before IPC and again before encryption. A leaf accepts
// scalars only, including when an imported layout contains unexpected objects.
const mapIds = Symbol('widget and task IDs')
const mapDays = Symbol('calendar days')
type Schema = typeof mapIds | typeof mapDays | true | { [name: string]: Schema } | [Schema]
const fields = (names: string) => Object.fromEntries(names.split(' ').map(n => [n, true as const]))
const box = fields('left right top height pitch order')
const cells: Schema = [fields('i x y w h minW minH maxW maxH')]
const page: Schema = {
  id: true, name: true, layouts: { lg: cells, md: cells, sm: cells, xs: cells },
  items: [{ id: true, active: true, on: true, free: { lg: box, md: box, sm: box },
    widgets: [{ id: true, type: true, set: fields('title seconds style zone format digital face date size color lines count compact limit board days accent add allDay art ask boat chart columns corners done fade first font from hello hours look order page paint past range rest tasks week') }] }],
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
  connections: [{
    id: true, source: true, name: true,
    feed: feed({
      title: true, entries: [fields('id title at about by')],
      builds: [fields('id repo name state at took branch title again')], empty: [true],
      notices: [fields('id title course at repo reason')],
      assignments: [fields('id title course at done late points')],
      courses: [fields('id name code score grade')],
      station: true, trains: [fields('id to at color platform cars late')], alerts: [fields('id text')],
      quotes: [{ ...fields('symbol name price before at coin currency'), line: [true] }], missing: [true],
      games: [{ ...fields('id at state detail of'), sides: [fields('name short score won')] }],
      name: true, online: true, people: [fields('id name status game')],
      rooms: [{ id: true, name: true, people: [fields('id name status muted')] }],
    }),
  }],
  notifs: { list: [fields('id title body source kind priority ts read snoozedUntil dismissedAt')] },
  things: {
    classes: [{ ...fields('id title room from to start end tint'), days: [true] }],
    jobs: [{ ...fields('id company role stage due follow createdAt'), dates: fields('saved applied interview offer no') }],
    habits: [{ ...fields('id title createdAt'), days: [true], done: [true] }],
    counts: [fields('id title at day allDay yearly createdAt')],
    zones: [fields('id zone name')], timers: [fields('id label total endsAt left rang')],
    watch: { had: true, since: true, laps: [true] },
    papers: [{
      ...fields('id kind text tint updatedAt'), items: [fields('id text done')],
      links: [fields('id title')], columns: [fields('id title tint done')],
      cards: [fields('id title col note tint')], at: mapIds,
    }],
    goals: [{ ...fields('id title target unit from span since by step'), days: mapDays }],
  },
  life: {
    columns: [fields('id title tint done')], cards: mapIds, quads: mapIds, sizes: mapIds,
    projects: [{ ...fields('id title tint due note createdAt'), steps: [{ ...fields('id title done'), needs: [true] }] }],
    tracks: [fields('id title from to tint')], wheel: [fields('id title')],
    fish: [fields('id title kind tint')], meals: [fields('id title day at')],
    subs: [fields('id title price every next tint')], money: [fields('id title day amount kind')],
    books: [fields('id title by state page pages stars tint')], backlog: [fields('id title kind state stars tint')],
    parcels: [fields('id title carrier state eta')], milestones: [fields('id title day tint note')],
    bed: fields('from to'), fedAt: true,
  },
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
  if (s === mapIds || s === mapDays) {
    const key = s === mapDays ? /^\d{4}-\d{2}-\d{2}$/ : /^[a-z0-9_-]{1,64}$/i
    return Object.fromEntries(Object.entries(value).filter(([id, v]) => key.test(id) &&
      (typeof v === 'number' || (s === mapIds && typeof v === 'string' && key.test(v)))))
  }
  return Object.fromEntries(Object.entries(s).filter(([k]) => Object.hasOwn(value, k)).map(([k, rule]) => [k, pick(rule, (value as Record<string, unknown>)[k])]))
}
export const project = (input: unknown) => pick(schema, input)
