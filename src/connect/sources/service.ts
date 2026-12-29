import { safeUrl } from '../../core/notify'
import { amount, text } from '../../core/options'
import { source, Trouble } from '../types'

/** What came back, as it is. The widget lets the person point at what they want from it. */
export interface ServiceData { json: unknown }
export default source<ServiceData>({
  id: 'service', name: 'Any web service', about: 'Read any address that answers with JSON, pick what matters, and choose how it looks.', group: 'Your own', icon: 'plug', web: true, many: true,
  steps: [{ text: 'Find the address in the documentation of the service. Add what it asks for as a header, usually Authorization.' }, { text: 'Connect it, then add the widget "My data" and pick the fields.' }],
  note: 'Pharos only ever reads. Many services do not let a browser read them, and those work in the desktop app.',
  fields: { url: text('Address', 1000, 'https://api.example.com/v1/status'), header: text('Name of the header', 60, 'Authorization'), before: text('What goes before the key', 40, 'Bearer'), minutes: amount('Ask again every', 5, 1, 120, 1, (v) => `${v} min`) },
  needs: ['url'], own: ['url'],
  keys: { key: { name: 'Key', optional: true, hint: 'It is sent in the header above, and only to the address above.' } },
  hosts: (set) => [new URL(String(set.url).trim()).host],
  every: 5 * 60e3,
  pace: (set) => +set.minutes! * 60e3,
  async load(io) {
    const url = String(io.set.url).trim()
    if (!safeUrl(url)) throw new Trouble('That is not a web address. It starts with https://')
    const before = String(io.set.before).trim()
    const json = await io.json({ url, headers: { Accept: 'application/json', ...(io.has('key') && { [String(io.set.header).trim() || 'Authorization']: `${before && `${before} `}{{key}}` }) } })
    return { json }
  },
  found: (d) => (Array.isArray(d.json) ? `Found a list of ${d.json.length}` : d.json && typeof d.json === 'object' ? `Found ${Object.keys(d.json).length} fields` : 'Found one value'),
  demo: () => ({ json: { station: 'Gull Point', wind: { knots: 14, from: 'NW' }, lamps: [{ name: 'Main', hours: 812 }, { name: 'Spare', hours: 40 }, { name: 'Red sector', hours: 377 }] } }),
})
