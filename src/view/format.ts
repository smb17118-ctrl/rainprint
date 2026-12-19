import { siteZone } from '../model/event-time.ts'
import type { Profile, Storm } from '../model/site.ts'
import type { Run } from '../model/simulate.ts'
import { INCH } from '../model/hydrology.ts'

const date = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: siteZone,
})
const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: siteZone,
})
export const stamp = (s: Storm, m: number) => new Date(Date.parse(s.start) + m * 60000)
export const designNames: Record<string, string> = {
  limited: 'Limited',
  moderate: 'Moderate',
  extreme: 'Extreme',
  ida: 'Ida-like',
}
export const dateName = (s: Storm) =>
  s.kind === 'design' ? designNames[s.id] + ' design' : date.format(stamp(s, 0))
export const timeName = (s: Storm, m: number) =>
  s.kind === 'design' ? Math.round(m) + ' min' : clock.format(stamp(s, Math.round(m)))
export const count = (x: number) => Math.round(x).toLocaleString('en-US')
/** A small negative efficiency still indicates a worse fit than the mean. */
export function efficiencyText(v: number | null, digits = 2) {
  if (v === null) return '—'
  const rounded = v.toFixed(digits)
  return v !== 0 && Number(rounded) === 0 ? v.toExponential(1) : rounded
}
export const percent = (f: number, dp = 0) => (f * 100).toFixed(dp) + '%'
export const money = (x: number) => '$' + count(x)
export const shortMoney = (x: number) =>
  x >= 1e6 ? '$' + (x / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : money(x)
export const signedMoney = (v: number) => (v < 0 ? '−' + shortMoney(-v) : shortMoney(v))
// Rounded tick labels for the common continuous depth ramp.
export const depthKey = { metric: ['2', '10', '30', '60', '120+'], us: ['1', '4', '12', '24', '48+'] }
export const usGallonsPerM3 = 264.172052
export class Units {
  metric = false
  get height() {
    return this.metric ? 'cm' : 'in'
  }
  get volume() {
    return this.metric ? 'm³' : 'gal'
  }
  get area() {
    return this.metric ? 'ha' : 'ac'
  }
  get length() {
    return this.metric ? 'km' : 'mi'
  }
  get rate() {
    return this.metric ? 'mm/h' : 'in/h'
  }
  depth(m: number) {
    return this.metric ? m * 100 : m / INCH
  }
  d(m: number, dp = 1) {
    return this.depth(m).toFixed(dp) + ' ' + this.height
  }
  v(m3: number) {
    return count(this.metric ? m3 : m3 * usGallonsPerM3) + ' ' + this.volume
  }
  surface(m2: number) {
    return count(this.metric ? m2 : m2 / 0.3048 ** 2) + (this.metric ? ' m²' : ' ft²')
  }
  lengthSmall(m: number) {
    return count(this.metric ? m : m / 0.3048) + (this.metric ? ' m' : ' ft')
  }
  a(m2: number) {
    return (this.metric ? m2 / 10000 : m2 / 4046.8564224).toFixed(1) + ' ' + this.area
  }
  l(m: number) {
    return (this.metric ? m / 1000 : m / 1609.344).toFixed(1) + ' ' + this.length
  }
  rain(mm: number) {
    return (
      (this.metric ? mm : mm / 25.4).toFixed(this.metric ? 1 : 2) + ' ' + (this.metric ? 'mm' : 'in')
    )
  }
  intensity(mm: number) {
    return (this.metric ? mm : mm / 25.4).toFixed(this.metric ? 1 : 2) + ' ' + this.rate
  }
}
export function measured(profile: Profile | null, m: number) {
  if (!profile || m * 60 < profile.seconds[0] || m * 60 > profile.seconds.at(-1)!) return null
  const j = profile.seconds.findIndex((t) => t >= m * 60)
  if (j <= 0) return profile.depthIn[0] * INCH
  const width = profile.seconds[j] - profile.seconds[j - 1]
  if (width > 300) return null
  const f = (m * 60 - profile.seconds[j - 1]) / width
  return (profile.depthIn[j - 1] * (1 - f) + profile.depthIn[j] * f) * INCH
}
export function modelDepth(run: Pick<Run, 'series'>, m: number, k: number) {
  const t = Math.min(run.series.length - 1, Math.max(0, m)),
    i = Math.floor(t),
    j = Math.ceil(t)
  return run.series[i].sensor[k] * (1 - (t - i)) + run.series[j].sensor[k] * (t - i)
}
