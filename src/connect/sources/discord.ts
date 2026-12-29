import { safeUrl } from '../../core/notify'
import { text } from '../../core/options'
import { odd, source, Trouble } from '../types'

export interface DiscordData { name: string; online: number; invite?: string; rooms: { id: string; name: string; people: { id: string; name: string; status: string; image?: string; muted: boolean }[] }[]; people: { id: string; name: string; status: string; image?: string; game?: string }[] }
export default source<DiscordData>({
  id: 'discord', name: 'Discord server', about: 'Who is online on a server and who is in voice.', group: 'Friends', icon: 'message-circle', web: true, many: true,
  steps: [{ text: 'On the server, open Server Settings, Widget (in newer versions under Engagement), and turn on "Enable Server Widget". Only somebody who manages the server can.' }, { text: 'Copy the Server ID from the same page and paste it here.' }],
  note: 'This is all Discord lets other apps see. Your messages, mentions and friends are not open to anything but Discord itself, and apps that read them with your login break its rules and can cost you the account.',
  fields: { server: text('Server ID', 24, '81384788765712384') },
  needs: ['server'],
  every: 60e3,
  async load(io) {
    const id = String(io.set.server).trim()
    if (!/^\d{15,22}$/.test(id)) throw new Trouble('A server ID is a long number, like 81384788765712384.')
    const a = await io.ask(`https://discord.com/api/guilds/${id}/widget.json`)
    if (a.status === 403) throw new Trouble('The widget of this server is switched off. Somebody who manages it can turn it on.')
    if (a.status === 404) throw new Trouble('Discord knows no server with that ID.')
    if (a.status > 299) throw new Trouble(`Discord answered ${a.status}.`, 5 * 60e3)
    const j = JSON.parse(a.text)
    if (typeof j?.name !== 'string' || !Array.isArray(j.members) || !Array.isArray(j.channels)) throw odd('Discord')
    const people = (j.members ?? []).map((m: any) => ({ id: String(m.id), name: String(m.username), status: String(m.status), image: safeUrl(m.avatar_url), game: m.game?.name ? String(m.game.name) : undefined, room: m.channel_id ? String(m.channel_id) : null, muted: !!(m.self_mute || m.mute) }))
    return {
      name: String(j.name), online: typeof j.presence_count === 'number' ? j.presence_count : people.length, invite: safeUrl(j.instant_invite),
      rooms: (j.channels ?? []).sort((x: any, y: any) => x.position - y.position).map((c: any) => ({ id: String(c.id), name: String(c.name), people: people.filter((p: any) => p.room === String(c.id)) })), people,
    }
  },
  found: (d) => `Found ${d.name}, with ${d.online} online`,
  facts: (d) => d.rooms.filter((r) => r.people.length > 1).slice(0, 1).map((r) => ({ id: r.id, weight: 2, text: `${r.people.length} people are in ${r.name} on ${d.name}.`, url: d.invite })),
  demo: () => ({ name: 'The Harbor', online: 14, rooms: [{ id: '1', name: 'Lounge', people: [{ id: '1', name: 'Mika', status: 'online', muted: false }, { id: '2', name: 'Theo', status: 'idle', muted: true }] }, { id: '2', name: 'Study hall', people: [] }], people: [{ id: '1', name: 'Mika', status: 'online' }, { id: '2', name: 'Theo', status: 'idle' }, { id: '3', name: 'June', status: 'dnd', game: 'Valorant' }] }),
})
