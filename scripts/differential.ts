/** Run after npm run native. Compare the whole open-boundary, one-hour grid. */
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { localSite } from './local-site.ts'
import { designStorms, prepare } from '../src/model/hydrology.ts'
import { simulate, type Run } from '../src/model/simulate.ts'
import { nativeDriver } from './accelerator.ts'
const { grid, footprints } = localSite()
const mesh = prepare(grid, 4)
const reference: Run = JSON.parse(readFileSync('.cache/gate/4/cpu.json', 'utf8'))
const bytes = readFileSync('.cache/gate/4/max.bin')
const peaks = new Float64Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 8)
const start = performance.now()
const { run, state } = simulate(mesh, footprints, designStorms()[1], nativeDriver())
let maxDifference = 0,
  l1 = 0,
  tot = 0
for (let k = 0; k < peaks.length; k++) {
  const d = Math.abs(peaks[k] - state.flow.peak[k])
  maxDifference = Math.max(d, maxDifference)
  l1 += d
  tot += peaks[k]
}
const volume = Math.abs(run.budget.surface - reference.budget.surface) / reference.budget.surface
const metrics = {
  seconds: (performance.now() - start) / 1000,
  steps: run.steps,
  dx: run.dx,
  storm: run.storm,
  cells: peaks.length,
  maxDifference,
  relativeL1: l1 / tot,
  relativeVolume: volume,
  pass: maxDifference < 1e-7 && l1 / tot < 1e-8 && volume < 1e-9,
}
console.log(metrics)
assert.deepEqual(run.kpi.affected, reference.kpi.affected)
assert(metrics.pass, 'Native loop diverged from TypeScript')
if (process.argv.includes('--record'))
  writeFileSync('results/acceleration.json', JSON.stringify(metrics, null, 2) + '\n')
