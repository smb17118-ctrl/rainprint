import type { Storm } from './site.ts'

export const siteZone = 'America/New_York'
const ny = new Intl.DateTimeFormat('en-US', {
  timeZone: siteZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
/** Machine-readable local minute. Derive the offset at each endpoint,
 * since a window can straddle a daylight-saving transition. */
export function localMinute(time: number) {
  if (!Number.isFinite(time) || time % 60000 !== 0) throw Error('Expected a whole UTC minute')
  const p = Object.fromEntries(ny.formatToParts(new Date(time)).map((x) => [x.type, x.value]))
  const wall = p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute
  const offset = (Date.parse(wall + ':00Z') - time) / 60000
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    wall +
    (offset < 0 ? '-' : '+') +
    pad(Math.floor(Math.abs(offset) / 60)) +
    ':' +
    pad(Math.abs(offset) % 60)
  )
}

export function eventWindow(s: Pick<Storm, 'id' | 'kind' | 'start' | 'rain'>) {
  if (s.kind === 'design') return null
  const start = Date.parse(s.start)
  const end = start + s.rain.length * 60000
  const from = localMinute(start),
    to = localMinute(end)
  const date = from.slice(0, 10),
    endDate = to.slice(0, 10)
  const last = to.slice(11, 16)
  const finish =
    date === endDate
      ? last
      : s.rain.length < 1440 && Number(to.slice(11, 13)) === 0 && Number(to.slice(14, 16)) === 0
        ? 'midnight'
        : endDate + ' ' + last
  const clock = from.slice(11, 16) + '–' + finish
  return {
    key: s.id,
    from,
    to,
    clock,
    date,
    startUTC: new Date(start).toISOString(),
    endUTC: new Date(end).toISOString(),
    shifted: s.id !== date,
  }
}
