import { createGPU } from '../src/gpu/solver.ts'
import { readGrid, readPacked, type Site, type Footprint } from '../src/model/site.ts'
import { prepare, designStorms, exposureIndex, readSensors } from '../src/model/hydrology.ts'
import { frameMetrics } from '../src/model/metrics.ts'
import { sum } from '../src/model/statistics.ts'
import type { Experiment } from './batch.ts'
import { followUpMinutes, type Continuation } from './recession-study.ts'

const bytes = async (path: string) => {
  const r = await fetch(path)
  if (!r.ok) throw Error('Missing input ' + path)
  return r.arrayBuffer()
}

// This is a single uninterrupted simulation. Retain velocities, soil buckets,
// the model clock and the actual water column at the end of the rain.
export async function follow(job: Experiment): Promise<Continuation> {
  const folder = '/scenarios/hollis/'
  const site: Site = await (await fetch(folder + 'site.json')).json()
  const grid = readGrid(site, new Uint8Array(await bytes(folder + 'grid.gz')))
  const footprints = readPacked<Footprint[]>(new Uint8Array(await bytes(folder + 'buildings.gz')))
  const storm = designStorms().find((s) => s.id === job.storm)!
  const mesh = prepare(grid, job.factor, job.candidate, job.edits, storm.id)
  const idx = exposureIndex(mesh, footprints)
  const ref = new Float64Array(await bytes('/cpu-peak'))
  const gpu = createGPU(mesh, document.createElement('canvas'), true)
  const start = performance.now()
  try {
    const samples: number[][] = [[0, 0, ...mesh.sensorCells.map(() => 0)]]
    let steps = 0,
      worstCFL = 0,
      depthError = 0,
      referenceColumn = 0,
      wetCells = 0
    for (let t = 1; t <= storm.rain.length + followUpMinutes; t++) {
      const rate = t <= storm.rain.length ? storm.rain[t - 1] / 60000 : 0
      const group = gpu.advanceInterval(60, rate)
      steps += group.steps
      worstCFL = Math.max(worstCFL, group.worstCFL)
      const h = gpu.depth()
      const m = frameMetrics(mesh, idx, h)
      const row = [m.harmful, m.volume, ...readSensors(mesh, h)]
      if (row.some((v) => !Number.isFinite(v) || v < 0)) throw Error('Invalid simulated minute')
      samples.push(row)
      if (t === storm.rain.length) {
        const peak = gpu.peak()
        if (ref.length !== peak.length) throw Error('Check grid sizes')
        for (let i = 0; i < peak.length; i++) {
          if (!Number.isFinite(peak[i]) || peak[i] < 0) throw Error('Invalid predicted peak')
          if (Math.max(peak[i], ref[i]) > 0.05) {
            depthError += Math.abs(peak[i] - ref[i])
            referenceColumn += ref[i]
            wetCells++
          }
        }
      }
      if (t % 30 === 0) {
        console.log(
          'minute',
          t,
          'steps',
          steps,
          'elapsed',
          Math.round((performance.now() - start) / 1000),
        )
        await new Promise((r) => setTimeout(r, 0))
      }
    }
    const clipped = sum(gpu.clip()) * mesh.dx ** 2
    return {
      renderer: gpu.renderer,
      dx: mesh.dx,
      duration: storm.rain.length,
      following: followUpMinutes,
      steps,
      worstCFL,
      clipped,
      wetCells,
      depthError,
      referenceColumn,
      samples,
    }
  } finally {
    gpu.dispose()
  }
}
Object.assign(window, { follow })
