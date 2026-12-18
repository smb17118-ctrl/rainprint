/** Reuse the released full-resolution CPU run only when the input hash and
 * the entire adaptive step history are present. Never fit to GPU output. */
import { strict as assert } from 'node:assert'
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { json, localSite } from './local-site.ts'
import { trial, runPath } from './batch.ts'
import { withImpacts } from './impact.ts'
import { shipped } from './tag-experiment.ts'
import { designStorms } from '../src/model/hydrology.ts'
import parameters from '../src/model/parameters.json' with { type: 'json' }

const selected = shipped()
assert.equal(selected.level, 'L1', 'The published inlet test needs the L1 fit')
const storm = designStorms().find((s) => s.id === 'moderate')!
const job = trial(storm.id, 1, selected)
const folder = runPath(job)
const run = withImpacts(job)
const { grid } = localSite()
assert.equal(run.dx, grid.site.dx)
assert.equal(run.storm, storm.id)
assert.deepEqual(run.candidate, selected)
assert.equal(
  statSync(folder + 'peak.bin').size,
  grid.site.nx * grid.site.ny * Float64Array.BYTES_PER_ELEMENT,
)
const history = json<number[][]>(folder + 'schedule.json')
assert.equal(history.length, run.steps)
let elapsed = 0
for (const [dt, rate] of history) {
  const minute = Math.floor(elapsed / 60)
  assert(dt > 0 && dt <= run.dx * parameters.maxStepPerMetre.value)
  assert.equal(rate, storm.rain[minute] / 60000)
  elapsed += dt
  assert(elapsed <= (minute + 1) * 60)
}
assert.equal(elapsed, storm.rain.length * 60)
const dest = '.cache/gate/1-L1/'
mkdirSync(dest, { recursive: true })
copyFileSync(folder + 'schedule.json', dest + 'schedule.json')
copyFileSync(folder + 'peak.bin', dest + 'max.bin')
writeFileSync(dest + 'cpu.json', JSON.stringify(run))
console.log('CPU reference', run.storm, run.candidate, run.dx, 'm,', run.steps, 'steps')
