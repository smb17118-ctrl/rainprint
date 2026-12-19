import type { ScenarioMetrics } from '../model/summary.ts'
import { lowerOption } from '../model/budget-rows.ts'
import extensions from '../../results/after-rain.json' with { type: 'json' }
import { count, percent, usGallonsPerM3, type Units } from './format.ts'
import { foot, row } from './details.ts'

type Model = ScenarioMetrics
function burden(u: Units, n: number) {
  const v = n * (u.metric ? 1 : usGallonsPerM3)
  const rounded = Math.round(Math.abs(v))
  return (v < 0 && rounded ? '−' : '') + count(rounded)
}

type Extension = (typeof extensions)[number]
function afterRain(e: Extension, u: Units) {
  const b = e.base
  const plans = [e.surface, e.sewer]
  const direction = (ratio: number) =>
    (ratio >= 1 ? 'rose by ' : 'fell by ') + percent(Math.abs(ratio - 1), 1)
  const line = (label: string, field: (p: typeof e.surface) => string) =>
    `<tr><th scope="row">${label}</th>${plans.map((p) => '<td>' + field(p) + '</td>').join('')}</tr>`
  const gap = e.sewer.peak - e.surface.peak
  const amount = burden(u, Math.abs(gap))
  const early = e.surface.firstHours < e.sewer.firstHours ? 'surface' : 'sewer'
  const late = e.surface.hours < e.sewer.hours ? 'surface' : 'sewer'
  const reversal =
    e.reversal !== null &&
    early !== late &&
    burden(u, e.surface.firstHours - e.sewer.firstHours) !== '0' &&
    burden(u, e.surface.hours - e.sewer.hours) !== '0'
      ? 'The ' +
        early +
        ' plan saves more volume-hours in the first hour. The ' +
        late +
        ' plan leads from minute ' +
        e.reversal +
        ' onward.'
      : ''
  const difference =
    amount === '0'
      ? 'The extended peaks are level at this precision.'
      : `Over the full window, the ${gap > 0 ? 'surface' : 'sewer'} plan cuts the peak by ${amount} ${u.volume} more.`
  return `<details class="rain-study">
  <summary>What happens after the rain?</summary>
  <p>From rain’s end at minute ${e.rain} to the baseline peak at minute ${b.minute}, total surface water ${direction(b.siteAtExposurePeak / b.siteAtRainEnd)}. Deep water beside buildings ${direction(b.peak / b.atRainEnd)}. At minute ${e.minutes}, ${percent(b.end / b.peak, 1)} of that peak remained.</p>
  <table class="readings"><thead><tr><th>GPU run</th><th>Surface</th><th>Sewer</th></tr></thead><tbody>
  ${line('Peak min', (p) => String(p.minute))}
  ${line(e.rain + ' min, ' + u.volume, (p) => burden(u, b.first - p.first))}
  ${line(e.minutes + ' min, ' + u.volume, (p) => burden(u, b.peak - p.peak))}
  ${line(e.rain + ' min, ' + u.volume + '·h', (p) => burden(u, b.firstHours - p.firstHours))}
  ${line(e.minutes + ' min, ' + u.volume + '·h', (p) => burden(u, b.hours - p.hours))}
  </tbody></table>
  <p>Volumes show peak cuts. Volume-hours also count duration.</p>
  ${reversal ? '<p class="time-shift">' + reversal + '</p>' : ''}
  <p>${difference} Small differences are uncertain. Only the first hour has a reference check. The dry period has no observations.</p>
  ${foot('Read the curves and numerical checks', 'docs/AFTER_RAIN_RESULTS.md')}
  </details>`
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
  const extension = extensions.find((r) => r.id === base.storm && r.rain === b.minutes)
  const notice = peakAtEnd
    ? '<p class="interval-warning">' +
      (extension
        ? 'The design window ends with the rain. In a longer GPU run, baseline exposure peaked at minute ' +
          extension.base.minute +
          '.'
        : 'Baseline exposure peaked at the last minute. Water can keep moving beyond this window.') +
      '</p>'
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
  return { marker, detail, notice, extension: extension ? afterRain(extension, u) : '' }
}
