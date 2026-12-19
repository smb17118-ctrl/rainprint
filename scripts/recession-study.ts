import type { Run } from '../src/model/simulate.ts'
import type { ScenarioMetrics } from '../src/model/summary.ts'

/** Fixed before the first extension. No rainfall is added during follow-up. */
export const followUpMinutes = 120
export const columns = [
  'deep_perimeter_m3',
  'surface_m3',
  'sensor_1_m',
  'sensor_2_m',
  'sensor_3_m',
  'sensor_4_m',
]
export type Continuation = {
  renderer: string
  dx: number
  duration: number
  following: number
  steps: number
  worstCFL: number
  clipped: number
  wetCells: number
  depthError: number
  referenceColumn: number
  samples: number[][]
}
export type RecessionCase = Continuation & {
  source: string
  raster: string
  replay: string
  storm: string
  plan: ScenarioMetrics['plan']
}
export type RecessionFile = { columns: string[]; runs: RecessionCase[] }

export function checkContinuation(run: Continuation, base: Run) {
  const {
    samples,
    dx,
    duration,
    following,
    worstCFL,
    clipped,
    referenceColumn,
    depthError,
    wetCells,
    steps,
  } = run
  const ref = base.series
  if (!(
    duration === ref.length - 1 &&
    dx === base.dx &&
    following === followUpMinutes &&
    samples.length === duration + following + 1 &&
    Number.isSafeInteger(steps) &&
    steps >= samples.length - 1 &&
    worstCFL >= 0 &&
    worstCFL <= 1.00001 &&
    clipped === 0 &&
    wetCells > 0 &&
    referenceColumn > 0 &&
    depthError >= 0
  ))
    throw Error('Invalid post-rain time, mesh, reference or stability record')
  if (
    samples.some((v) => v.length !== columns.length || v.some((x) => x < 0 || !Number.isFinite(x))) ||
    samples[0].some((x) => x !== 0)
  )
    throw Error('Invalid post-rain series')
  // Compare all minutes against the original reference scale. Absolute
  // division by a near-zero instantaneous volume would be unstable.
  const maximum = (col: number) => Math.max(...samples.slice(0, duration + 1).map((r) => r[col]))
  const deviation = (k: 'harmful' | 'volume', col: number) =>
    Math.max(...ref.map((v, t) => Math.abs(samples[t][col] - v[k]))) / base.kpi[k]
  const errors = {
    raster: depthError / referenceColumn,
    exposure: deviation('harmful', 0),
    volume: deviation('volume', 1),
    terminal: Math.abs(samples[duration][1] - base.budget.surface) / base.budget.surface,
    primary: Math.abs(maximum(2) - base.deepest[0]) / base.deepest[0],
  }
  if (!(
    errors.raster <= 0.02 &&
    errors.exposure <= 0.02 &&
    errors.primary <= 0.02 &&
    errors.volume <= 0.005 &&
    errors.terminal <= 0.005
  ))
    throw Error('Rain-period reference mismatch ' + JSON.stringify(errors))
  return errors
}
