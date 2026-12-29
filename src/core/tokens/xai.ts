import type { OfficialUsage, Result } from '../../platform/types'

const utc = (d: Date) => d.toISOString().slice(0, 19).replace('T', ' ')

export function xaiUsageRequest(teamId: string, managementKey: string, start: Date, end: Date) {
  if (!teamId.trim() || !managementKey.trim()) throw new Error('A team ID and management key are required.')
  if (!(start < end)) throw new Error('The usage period must end after it starts.')
  return {
    url: `https://management-api.x.ai/v1/billing/teams/${encodeURIComponent(teamId.trim())}/usage`,
    method: 'POST',
    headers: { Authorization: `Bearer ${managementKey.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      analyticsRequest: {
        timeRange: { startTime: utc(start), endTime: utc(end), timezone: 'Etc/GMT' },
        timeUnit: 'TIME_UNIT_DAY',
        values: [{ name: 'usd', aggregation: 'AGGREGATION_SUM' }],
        groupBy: ['description'], filters: [],
      },
    }),
  }
}

/** Sum descriptions by UTC day. The billing response contains dollars only. */
export function parseXaiUsage(reply: any, refreshedAt: number | null = null): Result<OfficialUsage> {
  const invalid = { ok: false, error: 'Could not read the xAI usage report.' } as const
  if (!Array.isArray(reply?.timeSeries)) return invalid
  const days = new Map<string, number>()
  for (const series of reply.timeSeries) {
    if (!Array.isArray(series?.dataPoints)) return invalid
    for (const point of series.dataPoints) {
      const stamp = point?.timestamp
      const usd = point?.values?.[0]
      if (typeof stamp !== 'string' || !Array.isArray(point.values) || !Number.isFinite(usd)) return invalid
      const day = stamp.slice(0, 10)
      const date = new Date(day)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || utc(date).slice(0, 10) !== day) return invalid
      days.set(day, (days.get(day) ?? 0) + usd)
    }
  }
  const cost = [...days].map(([day, usd]) => ({ day, usd })).sort((a, b) => a.day.localeCompare(b.day))
  const limitReached = reply.limitReached === true
  return {
    ok: true, data: { buckets: [], cost, refreshedAt, limitReached },
    ...(limitReached && { note: 'xAI cut this report short. The costs shown are incomplete.' }),
  }
}
