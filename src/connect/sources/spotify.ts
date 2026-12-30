import { text } from '../../core/options'
import type { NowPlaying, PlayerCommand } from '../../platform/types'
import { refuse } from '../gate'
import { bearer } from '../signin'
import { odd, source, Trouble, type Answer, type Ask } from '../types'

const player = 'https://api.spotify.com/v1/me/player'
const put = (path: string) => ({ method: 'PUT' as const, url: player + '/' + path })
const post = (path: string) => ({ method: 'POST' as const, url: player + '/' + path })
const number = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
const https = (url: unknown) => typeof url === 'string' && url.startsWith('https://') ? url : undefined

export async function playback(ask: (a: Ask) => Promise<Answer>): Promise<NowPlaying | null> {
  const a = await ask({ url: player + '?additional_types=track,episode', headers: bearer })
  if (a.status === 204 || a.status === 404) return null
  if (a.status === 401) throw new Trouble('Open Spotify in Connections and sign in again.')
  if (a.status === 403) throw new Trouble('Spotify refused access. Check the app owner’s Premium plan and User Management in the Developer Dashboard.')
  if (a.status !== 200) throw refuse('Spotify', a, Date.now())
  const j = JSON.parse(a.text)
  if (j?.item === null) return null
  const item = j?.item
  if (typeof item?.name !== 'string' || typeof j.is_playing !== 'boolean') throw odd('Spotify')
  const device = j.device
  const volume = device?.supports_volume && number(device.volume_percent) && device.volume_percent <= 100 ? device.volume_percent / 100 : null
  const disallow = j.actions?.disallows ?? j.actions ?? {}
  const can: PlayerCommand[] = []
  if (device && !device.is_restricted) {
    if (!(j.is_playing ? disallow.pausing : disallow.resuming)) can.push('toggle')
    if (!disallow.skipping_next) can.push('next')
    if (!disallow.skipping_prev) can.push('previous')
    if (!disallow.seeking && number(item.duration_ms) && number(j.progress_ms)) can.push('seek')
    if (volume !== null) can.push('volume')
  }
  const album = item.album ?? item.show
  return {
    app: 'Spotify', title: item.name, artist: Array.isArray(item.artists) ? item.artists.map((x: any) => x.name).join(', ') : item.show?.publisher ?? '',
    album: album?.name, cover: https((item.images ?? album?.images)?.[0]?.url), url: https(item.external_urls?.spotify),
    playing: j.is_playing, length: number(item.duration_ms) ? item.duration_ms : undefined,
    position: number(j.progress_ms) ? j.progress_ms : undefined, positionAt: Date.now(),
    device: device?.name, volume, can, cannot: can.length ? undefined : 'Spotify is not allowing control on this device.',
  }
}

export default source<NowPlaying | null>({
  id: 'spotify', name: 'Spotify', group: 'Music', icon: 'headphones', web: true,
  about: 'What is playing, on which device, with cover art and playback controls.',
  steps: [
    { text: 'In the Spotify Developer Dashboard, click Create app. Enter an App name and App description.', url: 'https://developer.spotify.com/dashboard' },
    { text: 'Add the Redirect URI below. Review the Developer Terms of Service and Design Guidelines, accept them if you agree, then click Save.' },
    { text: 'Copy Client ID from the app overview and paste it here. Leave the client secret in Spotify.' },
  ],
  note: 'In the desktop app, Now playing follows the Spotify app on your computer without any of this. Signing in here adds other devices. It needs your own Spotify login: what is playing, its cover, play, pause, skip, volume and the device. The Web player widget shows a Spotify or YouTube link without it. Control needs Spotify Premium. On the Personal tier (formerly Development Mode), the owner also needs Premium. Only the owner and up to five people added in User Management can use the app. Not tried with a real account.',
  fields: { client: text('Client ID', 128) }, needs: ['client'],
  signIn: {
    authorize: 'https://accounts.spotify.com/authorize', token: 'https://accounts.spotify.com/api/token', client: 'client',
    hosts: ['api.spotify.com'], scopes: ['user-read-playback-state', 'user-modify-playback-state'], web: 'code',
    controls: {
      toggle: (_, now) => {
        if (!now) throw new Trouble('Start playback on a Spotify device first.')
        return put(now.playing ? 'pause' : 'play')
      },
      next: () => post('next'), previous: () => post('previous'),
      seek: (ms) => put('seek?position_ms=' + Math.round(ms)),
      volume: (v) => put('volume?volume_percent=' + Math.round(v * 100)),
    },
  },
  every: 5000,
  load: (io) => playback(io.ask),
  found: (d) => d ? `${d.playing ? 'Playing' : 'Paused on'} ${d.title}${d.device ? ' on ' + d.device : ''}` : 'No active playback',
  demo: (now) => ({ app: 'Spotify', title: 'Harbor Lights', artist: 'The Night Ferries', playing: true, device: 'Kitchen', position: 35_000, positionAt: now, length: 186_000, volume: .4, can: [] }),
})
