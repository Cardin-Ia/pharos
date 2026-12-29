import { onOff, pick, text } from '../../core/options'
import { source, Trouble } from '../types'
import { plain } from '../xml'

export interface Train { id: string; to: string; at: number; color: string; platform: string; cars: number; late: number }
export interface BartData { station: string; trains: Train[]; alerts: { id: string; text: string }[] }
const STATIONS = 'DBRK|Downtown Berkeley,NBRK|North Berkeley,ASHB|Ashby,12TH|12th St Oakland,16TH|16th St Mission,19TH|19th St Oakland,24TH|24th St Mission,ANTC|Antioch,BALB|Balboa Park,BAYF|Bay Fair,BERY|Berryessa,CAST|Castro Valley,CIVC|Civic Center,COLS|Coliseum,COLM|Colma,CONC|Concord,DALY|Daly City,DUBL|Dublin/Pleasanton,DELN|El Cerrito del Norte,PLZA|El Cerrito Plaza,EMBR|Embarcadero,FRMT|Fremont,FTVL|Fruitvale,GLEN|Glen Park,HAYW|Hayward,LAFY|Lafayette,LAKE|Lake Merritt,MCAR|MacArthur,MLBR|Millbrae,MLPT|Milpitas,MONT|Montgomery St,NCON|North Concord,OAKL|Oakland Airport,ORIN|Orinda,PCTR|Pittsburg Center,PITT|Pittsburg/Bay Point,PHIL|Pleasant Hill,POWL|Powell St,RICH|Richmond,ROCK|Rockridge,SBRN|San Bruno,SFIA|San Francisco Airport,SANL|San Leandro,SHAY|South Hayward,SSAN|South San Francisco,UCTY|Union City,WCRK|Walnut Creek,WARM|Warm Springs,WDUB|West Dublin,WOAK|West Oakland'
  .split(',').map((s) => { const [id, name] = s.split('|'); return { id: id!, name: name! } })
/** The key BART prints in its own documentation for everybody to use. It belongs to nobody. */
const OPEN = 'MW9S-E7SL-26DU-VV8V'
const list = (x: any): any[] => (Array.isArray(x) ? x : x ? [x] : [])

/** "Leaving" is now. Anything else that is not a number is not known, and then there is no time to show. */
const minutes = (e: any) => (/^leaving$/i.test(String(e.minutes).trim()) ? 0 : /^\d+$/.test(String(e.minutes).trim()) ? +e.minutes : null)

export default source<BartData>({
  id: 'bart', name: 'BART', about: 'When the next trains leave your station, and what is going wrong on the way.', group: 'Going out', icon: 'train', web: true, many: true, steps: [],
  fields: { station: pick('Station', 'DBRK', STATIONS), to: text('Only toward', 80, 'Berryessa, Millbrae', 'Where the train ends, with commas between them. Leave it empty for all of them.'), news: onOff('Signal for delays and warnings', false) },
  every: 30e3,
  async load(io) {
    const ask = (cmd: string) => io.json(`https://api.bart.gov/api/${cmd}&key=${OPEN}&json=y`)
    const [etd, bsa] = await Promise.all([ask(`etd.aspx?cmd=etd&orig=${encodeURIComponent(String(io.set.station))}`), io.part('Warnings', () => ask('bsa.aspx?cmd=bsa'), null)])
    const s = list(etd?.root?.station)[0]
    if (!s) throw new Trouble('BART has nothing to say about this station right now.')
    const only = String(io.set.to).toLowerCase().split(',').map((x) => x.trim()).filter(Boolean)
    return {
      station: STATIONS.find((x) => x.id === io.set.station)?.name ?? String(s.name),
      trains: list(s.etd).filter((d) => !only.length || only.some((o) => String(d.destination).toLowerCase().includes(o))).flatMap((d) => list(d.estimate).filter((e) => e.cancelflag !== '1' && minutes(e) !== null).map((e, i): Train => ({ id: `${d.abbreviation}${i}`, to: String(d.destination), at: io.now + minutes(e)! * 60e3, color: /^#[0-9a-f]{6}$/i.test(e.hexcolor) ? e.hexcolor : '#888888', platform: String(e.platform ?? ''), cars: +e.length || 0, late: Math.round((+e.delay || 0) / 60) }))).sort((a, b) => a.at - b.at),
      alerts: !bsa ? ((io.had as BartData | null)?.alerts ?? []) : list(bsa?.root?.bsa).filter((b) => b['@id']).map((b) => ({ id: String(b['@id']), text: plain(String(b.description?.['#cdata-section'] ?? ''), 400) })).filter((b) => b.text),
    }
  },
  found: (d) => `Found ${d.trains.length} train${d.trains.length === 1 ? '' : 's'} from ${d.station}`,
  news: (d, set) => (set.news ? d.alerts.map((a) => ({ id: a.id, title: 'BART', body: a.text, url: 'https://www.bart.gov/schedules/advisories' })) : []),
  facts: (d) => d.alerts.slice(0, 1).map((a) => ({ id: a.id, weight: 3, text: `BART says: ${a.text}`, url: 'https://www.bart.gov/schedules/advisories' })),
  demo: (now) => ({ station: 'Downtown Berkeley', alerts: [], trains: [['Berryessa', 2, '#ff9933'], ['Millbrae', 8, '#ff0000'], ['Richmond', 14, '#ff9933'], ['Berryessa', 22, '#ff9933'], ['Millbrae', 28, '#ff0000']].map(([to, m, color], i) => ({ id: `d${i}`, to: to as string, at: now + (m as number) * 60e3, color: color as string, platform: '2', cars: 8, late: 0 })) }),
})
