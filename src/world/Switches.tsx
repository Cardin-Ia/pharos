import { describeWeather } from '../core/weather'
import { useLive } from '../store/live'
import { useSettings, type WorldSetting } from '../store/settings'
import type { BackgroundId } from '../theme/themes'
import { Row, Switch } from '../ui/kit'
import { echoText, rayText, tideText } from './day'
import { OWN_LIGHT } from './light'
import { useWorld } from './now'

/** What the scene behind the page reacts to, and what it shows at this moment. */
export function WorldSwitches({ now }: { now: BackgroundId }) {
  const { world, place, set } = useSettings()
  const { light, sky, echoes, rays, tide } = useWorld()
  const code = useLive((s) => s.weather.data?.now.code)
  const row = (k: keyof WorldSetting, title: string, hint: string) => <Row title={title} hint={hint}><Switch label={title} on={world[k]} set={(on) => set({ world: { ...world, [k]: on } })} /></Row>
  const scenes: [BackgroundId, string, string, string][] = [
    ['radar', 'Radar sweep', 'What is coming up in the next 12 hours, nearer to the middle as its time does. One ring is 2 hours.', echoText(echoes)],
    ['aurora', 'Aurora', 'One tall ray for each task, deadline and focus block you finish today.', rayText(rays)],
    ['contours', 'Depth lines', 'The water stands as high as your tokens today. The dashed line is a usual day.', tideText(tide)],
  ]
  return (
    <section className="world-set" aria-label="What the scene reacts to">
      <h3>What the scene reacts to</h3>
      {row('lamp', 'The lamp shows what is waiting', `Red is urgent, orange is important, blue is new and green is small. ${world.lamp ? (light ? `Now ${light.text}.` : OWN_LIGHT) : ''}`)}
      {row('weather', 'Real sky and weather', !world.weather ? 'Sun, moon, clouds, rain, snow, fog and wind as they are where you live.' : !place ? 'Set your town under Settings, General, and the sky outside shows here.' : sky ? `Now in ${place.name}: ${describeWeather(code!).text.toLowerCase()}${sky.wind > 0.45 ? ' with a strong wind' : ''}. The signal flags blow in the same wind.` : 'The weather has not come in yet. It shows as soon as a widget or your buddy has asked for it.')}
      {row('focus', 'Focus quiets everything', 'While a focus block runs the scene slows down and closes in, and the page steps back. It opens up again at the end.')}
      {row('day', 'Scenes show your day', 'Only what is really there. With nothing to show they are just scenes.')}
      {world.day && <dl>{scenes.map(([id, name, what, is]) => <div key={id} data-now={id === now || undefined}><dt>{name}</dt><dd>{what} <b>{is}</b></dd></div>)}</dl>}
    </section>
  )
}
