import { readFileSync } from 'node:fs'
import { type Experiment, readExperiment, runPath } from './batch.ts'
import { localSite } from './local-site.ts'
import { prepare, exposureIndex } from '../src/model/hydrology.ts'
import { impacts } from '../src/model/impact.ts'
import { exposure } from '../src/model/metrics.ts'
import { strict as assert } from 'node:assert'

export function withImpacts(job: Experiment) {
  const run = readExperiment(job)
  const { grid, footprints } = localSite()
  const mesh = prepare(grid, job.factor, job.candidate, job.edits, job.storm)
  const index = exposureIndex(mesh, footprints)
  const raster = (file: string) => {
    const b = readFileSync(runPath(job) + file)
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
  }
  const peak = new Float64Array(raster('peak.bin'))
  const hazard = new Float32Array(raster('hazard.bin'))
  const tally = exposure(index, peak)
  assert.deepEqual(tally.affected, run.kpi.affected)
  assert.equal(tally.residential, run.kpi.residential)
  assert.equal(tally.basements, run.kpi.basements)
  const impact = impacts(index, peak, hazard, mesh.openArea)
  return { ...run, impact }
}
