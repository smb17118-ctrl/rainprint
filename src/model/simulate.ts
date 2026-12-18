import {
  flowFor,
  exposureIndex,
  readSensors,
  type Mesh,
  type ExposureIndex,
  type Buckets,
} from './hydrology.ts'
import type { Flow } from './flow.ts'
import type { Impact } from './impact.ts'
import type { Storm, Footprint } from './site.ts'
import { frameMetrics, score, type Score } from './metrics.ts'

export type Minute = ReturnType<typeof frameMetrics> & { sensor: number[] }
export type Run = {
  impact?: Impact
  storm: string
  candidate: Mesh['candidate']
  dx: number
  steps: number
  series: Minute[]
  kpi: Score
  peakMinute: number
  deepest: number[]
  floodMinute: number
  budget: {
    rain: number
    soil: number
    storedBelow: number
    outflow: number
    sewer: number
    surface: number
    relative: number
    clip: number
  }
}
export type State = { mesh: Mesh; idx: ExposureIndex; flow: Flow; losses: Buckets; storm: Storm }
export type Hooks = {
  step?: (state: State, dt: number, rate: number) => void
  setup?: (state: State) => void
  before?: (state: State, dt: number, rate: number) => void
  minute?: (state: State, minute: number, sample: Minute) => void
}

export function simulate(mesh: Mesh, footprints: Footprint[], storm: Storm, hooks: Hooks = {}) {
  const { flow, losses } = flowFor(mesh)
  const idx = exposureIndex(mesh, footprints)
  const state = { mesh, flow, losses, idx, storm }
  const series: Minute[] = []
  hooks.setup?.(state)
  let peakMinute = 0,
    floodMinute = 0
  for (let minute = 0; minute <= storm.rain.length; minute++) {
    if (minute) {
      const rate = storm.rain[minute - 1] / 60000
      const until = minute * 60
      while (flow.seconds < until) {
        const dt = Math.min(until - flow.seconds, flow.stableDt())
        hooks.before?.(state, dt, rate)
        if (hooks.step) hooks.step(state, dt, rate)
        else flow.step(dt, rate)
      }
    }
    const sample = { sensor: readSensors(mesh, flow.h), ...frameMetrics(mesh, idx, flow.h) }
    series.push(sample)
    hooks.minute?.(state, minute, sample)
    if (sample.harmful > series[peakMinute].harmful) peakMinute = minute
    if (sample.area > series[floodMinute].area) floodMinute = minute
  }
  const { rainVolume: rain, outflow, clip } = flow
  const { infiltrated, percolated: soil, sewer } = losses
  const surface = flow.volume()
  const storedBelow = losses.water.reduce((a, b) => a + b, 0) * mesh.dx ** 2
  const relative =
    Math.abs(rain - (soil + storedBelow + outflow + sewer + surface)) / Math.max(1e-12, rain)
  if (
    !Number.isFinite(relative) ||
    relative > 1e-9 ||
    clip !== 0 ||
    Math.abs(infiltrated - soil - storedBelow) > 1e-8 * Math.max(1, rain)
  ) {
    throw new Error(
      'Invalid budget ' +
        JSON.stringify({ rain, soil, storedBelow, sewer, surface, outflow, clip, relative }),
    )
  }
  // Counts are buildings ever exposed. Peak area and street length refer to
  // simultaneous conditions, not a sum of asynchronous cell maxima.
  const kpi = score(mesh, idx, flow.peak)
  kpi.area = series[floodMinute].area
  kpi.street = Math.max(...series.map((m) => m.street))
  kpi.harmful = series[peakMinute].harmful
  kpi.volume = Math.max(...series.map((m) => m.volume))
  const run: Run = {
    storm: storm.id,
    candidate: mesh.candidate,
    dx: mesh.dx,
    steps: flow.steps,
    series,
    kpi,
    peakMinute,
    floodMinute,
    deepest: readSensors(mesh, flow.peak),
    budget: { rain, soil, storedBelow, outflow, sewer, surface, relative, clip },
  }
  return { run, state }
}
