import { readFileSync } from 'node:fs'
import { type Experiment, readExperiment, runPath } from './batch.ts'
import { localSite } from './local-site.ts'
import { prepare, exposureIndex } from '../src/model/hydrology.ts'
import { impacts } from '../src/model/impact.ts'
import { exposure, exposureChange } from '../src/model/metrics.ts'
import { strict as assert } from 'node:assert'

export function withImpacts(job: Experiment) {
  const run = readExperiment(job)
  const { grid, footprints } = localSite()
  const mesh = prepare(grid, job.factor, job.candidate, job.edits, job.storm)
  const index = exposureIndex(mesh, footprints)
  const raster = (file: string, input = job) => {
    const b = readFileSync(runPath(input) + file)
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
  }
  const peak = new Float64Array(raster('peak.bin'))
  const hazard = new Float32Array(raster('hazard.bin'))
  const tally = exposure(index, peak)
  assert.deepEqual(tally.affected, run.kpi.affected)
  assert.equal(tally.residential, run.kpi.residential)
  assert.equal(tally.basements, run.kpi.basements)
  const impact = impacts(index, peak, hazard, mesh.openArea)
  if (job.edits?.length) {
    const base = { ...job, edits: undefined }
    const reference = readExperiment(base)
    assert.equal(reference.dx, run.dx)
    const before = new Float64Array(raster('peak.bin', base))
    const match = exposure(index, before)
    assert.deepEqual(match.affected, reference.kpi.affected)
    assert.equal(match.residential, reference.kpi.residential)
    assert.equal(match.basements, reference.kpi.basements)
    impact.paired = exposureChange(index, before, peak)
  }
  return { ...run, impact }
}
