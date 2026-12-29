import { dayKey, plusDays } from '../core/numbers'
import { EMPTY } from '../core/things'
import { useThings } from '../store/things'
import { uid } from '../store/persist'

/** Made up, like all of the demo. */
export function seedThings() {
  const now = Date.now()
  const day = (n: number) => dayKey(plusDays(now, n))
  const done = (miss: number) => Array.from({ length: 30 }, (_, i) => i).filter((i) => i && i % miss !== miss - 1).map((i) => day(-i)).sort()
  const job = (company: string, role: string, stage: 'saved' | 'applied' | 'interview' | 'offer' | 'no', ago: number, more = {}) => ({ id: uid(), company, role, stage, dates: { [stage]: day(-ago) }, createdAt: now - ago * 86400e3, ...more })
  useThings.setState({
    ...EMPTY,
    classes: [
      { id: uid(), title: 'Compilers', room: 'Hall 4', days: [1, 3], from: 600, to: 675, tint: 1 }, { id: uid(), title: 'Linear algebra', room: 'Hall 1', days: [1, 3, 5], from: 780, to: 840, tint: 2 },
      { id: uid(), title: 'Lab', room: 'Room 210', days: [2, 4], from: 900, to: 1020, tint: 0 }, { id: uid(), title: 'History of maps', room: 'Library 3', days: [2, 5], from: 630, to: 720, tint: 3 },
    ],
    jobs: [
      job('Tidewater Labs', 'Software intern', 'interview', -5, { follow: day(6) }), job('Harbor Works', 'Backend intern', 'applied', 9, { follow: day(0) }), job('Meridian Maps', 'Data intern', 'applied', 4),
      job('Kestrel Robotics', 'Controls intern', 'saved', 2, { due: day(4) }), job('Lumen and Sons', 'Web intern', 'offer', 1), job('Northbay', 'Product intern', 'no', 12),
    ],
    habits: [
      { id: uid(), title: 'Read ten pages', days: [], done: done(19), createdAt: now - 40 * 86400e3 }, { id: uid(), title: 'Run', days: [1, 3, 6], done: done(11), createdAt: now - 40 * 86400e3 }, { id: uid(), title: 'Practice Greek', days: [], done: [...done(6), day(0)], createdAt: now - 40 * 86400e3 },
    ],
    goals: [
      { id: uid(), title: 'Pages of the thesis', target: 60, unit: 'pages', from: 'hand', span: 'ever', since: now - 20 * 86400e3, by: day(28), step: 1, days: { [day(-9)]: 14, [day(-4)]: 9, [day(-1)]: 4 } },
      { id: uid(), title: 'Focus', target: 600, from: 'focus', span: 'week', since: now - 20 * 86400e3, step: 1, days: {} },
    ],
    counts: [{ id: uid(), title: 'Regatta weekend', at: plusDays(now, 4), allDay: true, createdAt: plusDays(now, -30) }, { id: uid(), title: 'Graduation', at: plusDays(now, 138), allDay: true, createdAt: plusDays(now, -90) }],
    cups: { [day(-3)]: { water: 6, breaks: 3 }, [day(-2)]: { water: 8, breaks: 5 }, [day(-1)]: { water: 5, breaks: 2 }, [day(0)]: { water: 3, breaks: 1 } },
    zones: [{ id: uid(), zone: 'America/New_York', name: 'New York' }, { id: uid(), zone: 'Asia/Tokyo', name: 'Tokyo' }],
    papers: [{ id: 'scratchpad', kind: 'pad', text: 'Ask about the grading of set 5.\nTrain leaves from platform 3.', tint: 0, updatedAt: now }],
  })
}
