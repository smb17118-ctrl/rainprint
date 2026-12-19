import type { ScenarioMetrics } from '../model/summary.ts'
import { lowerOption } from '../model/budget-rows.ts'
import { count, usGallonsPerM3, type Units } from './format.ts'
import { foot, row } from './details.ts'

type Model = ScenarioMetrics
function burden(u: Units, n: number) {
  const v = n * (u.metric ? 1 : usGallonsPerM3)
  const rounded = Math.round(Math.abs(v))
  return (v < 0 && rounded ? '−' : '') + count(rounded)
}
export function acrossWindow(base: Model, surface: Model, sewer: Model, u: Units) {
  const b = base.window
  if (surface.window.minutes !== b.minutes || sewer.window.minutes !== b.minutes)
    throw Error('Different exposure windows')
  const plans = [surface, sewer]
  const format = (v: number) => burden(u, b.volumeHours - v)
  const choice = lowerOption(
    b.volumeHours,
    surface.window.volumeHours,
    sewer.window.volumeHours,
    format,
  )
  const marker = row(
    'Less exposure over time',
    choice,
    'Sum the volume of deep water beside buildings over the recorded minutes, giving a longer flood more weight.',
  )
  const line = (label: string, field: (s: Model) => string) =>
    `<tr><th scope="row">${label}</th>${plans.map((s) => '<td>' + field(s) + '</td>').join('')}</tr>`
  const peakAtEnd = base.peakMinute === b.minutes && base.kpi.harmful > 0
  const adverse = plans
    .map((m, i) => {
      const { largestIncrease: v, increaseMinute: t } = m.window
      if (t === null || u.v(v) === u.v(0)) return ''
      return `<p class="interval-warning">At minute ${t}, the ${i ? 'sewer' : 'surface'} plan had ${u.v(v)} more deep water than the baseline. This is its largest increase at a common minute.</p>`
    })
    .join('')
  const notice = peakAtEnd
    ? `<p class="interval-warning">Baseline exposure peaked at the last minute. Water can keep moving beyond this window.</p>`
    : ''
  const detail = `<details class="time-study">
  <summary>What changes over time?</summary>
  <p>The peak score compares the worst minute in each run. The other score counts how long deep water stays beside buildings. A flood lasting twice as long at the same volume counts twice as much.</p>
  <table class="readings"><thead><tr><th>${b.minutes} min</th><th>Surface</th><th>Sewer</th></tr></thead><tbody>
  ${line('Peak minute', (m) => String(m.peakMinute))}
  ${line('Peak cut, ' + u.volume, (m) => burden(u, base.kpi.harmful - m.kpi.harmful))}
  ${line('Min ' + base.peakMinute + ', ' + u.volume, (m) => burden(u, m.window.atBasePeak))}
  ${line('Cut, ' + u.volume + '·h', (m) => burden(u, b.volumeHours - m.window.volumeHours))}
  </tbody></table>
  <p>Minute ${base.peakMinute} is the baseline peak. Positive cuts mean less water. The last row measures exposure avoided across the whole window in ${u.metric ? 'cubic meter' : 'gallon'}-hours. It does not measure water captured.</p>
  ${adverse}
  ${foot('Check each storm and time window', 'docs/DESIGN_RESULTS.md#does-duration-change-the-comparison')}
  </details>`
  return { marker, detail, notice }
}
