import type { Grid, Storm } from './site.ts'
import { prepare, flowFor, type Candidate } from './hydrology.ts'
import { localOrder, selectedBatches } from './sampling.ts'
import { stormTags } from './particles.ts'
import { rainCell } from './rainprint.ts'
import { traceAt, type Tracks, type XY } from './tracks.ts'
import { sum } from './statistics.ts'

export type TrackRequest = { grid: Grid; storm: Storm; candidate: Candidate; point: XY; minute: number }

/** Independent, client-only trace at the chosen time. Keep at most 33 states
 * for drawing, while all tags advance with every finite-volume step. */
export function replayTrace(input: TrackRequest, progress: (pct: number) => void) {
  const factor = 8
  const { grid, storm, candidate, point } = input
  const minute = Math.min(storm.rain.length, Math.max(0, input.minute))
  const mesh = prepare(grid, factor, candidate, [], storm.id)
  const { flow, losses } = flowFor(mesh)
  const { tags, supply } = stormTags(flow.size, flow.dx, selectedBatches(factor), sum(storm.rain))
  const sort = localOrder(tags)
  flow.observer = losses.observer = tags
  const every = Math.max(1, Math.ceil(minute / 32))
  const samples: Int32Array[] = [],
    times: number[] = []
  for (let i = 1; i <= Math.ceil(minute); i++) {
    const rate = storm.rain[i - 1] / 60000
    const t = Math.min(i, minute),
      stop = t * 60
    while (flow.seconds < stop) {
      const dt = Math.min(stop - flow.seconds, flow.stableDt())
      supply(dt * rate)
      if (flow.steps % 64 === 0) sort()
      flow.step(dt, rate)
    }
    if (i % every === 0 || t === minute) {
      samples.push(tags.positions.slice())
      times.push(t)
      progress(Math.round((100 * t) / minute))
    }
  }
  const error =
    Math.abs(flow.rainVolume - (flow.volume() + flow.outflow + losses.infiltrated + losses.sewer)) /
    Math.max(1e-12, flow.rainVolume)
  if (!Number.isFinite(error) || flow.clip !== 0 || error > 1e-9)
    throw new Error('Live trace budget failed')
  const tracked: number[] = []
  for (let k = 0; k < tags.count; k++) {
    const p = tags.active[k],
      c = tags.positions[p]
    const deltaX = ((c % flow.nx) + 0.5) * mesh.dx - point.x,
      deltaY = (Math.floor(c / flow.nx) + 0.5) * mesh.dx - point.y
    if (deltaX * deltaX + deltaY * deltaY <= 96 ** 2) tracked.push(p)
  }
  const origin = Uint32Array.from(tracked, (p) => rainCell(mesh, p))
  const start = new Uint16Array(tracked.length),
    offset = new Uint32Array(tracked.length + 1)
  const coordinates: number[] = []
  for (let i = 0; i < tracked.length; i++) {
    offset[i] = coordinates.length
    for (const state of samples) {
      const c = state[tracked[i]]
      if (c < 0) start[i]++
      else coordinates.push(c)
    }
  }
  offset[tracked.length] = coordinates.length
  const tracks: Tracks = {
    nx: flow.nx,
    ny: flow.ny,
    sample: tags.released,
    origin,
    start,
    offset,
    locations: Uint32Array.from(coordinates),
    times: times.length ? times : [0],
  }
  return {
    query: traceAt(tracks, grid, minute, point),
    steps: flow.steps,
    released: tags.released,
    relative: error,
    rain: flow.rainVolume,
  }
}
export type LiveTrace = ReturnType<typeof replayTrace>
