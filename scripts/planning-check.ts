import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { nativeDriver } from './accelerator.ts'
import { localSite } from './local-site.ts'
import { designStorms, prepare } from '../src/model/hydrology.ts'
import { simulate } from '../src/model/simulate.ts'
import { shipped } from './tag-experiment.ts'

const { grid, footprints } = localSite()
const mesh = prepare(grid, 8, shipped())
const storm = designStorms().find((s) => s.id === 'extreme')!
assert.equal(mesh.nx, 110)
const start = performance.now()
const a = simulate(mesh, footprints, storm)
const mid = performance.now()
const b = simulate(mesh, footprints, storm, nativeDriver(true))
const end = performance.now()
const A = a.state.flow,
  B = b.state.flow
const errors: Record<string, number> = {}
for (const field of ['h', 'hu', 'hv', 'peak'] as const) {
  let maximum = 0
  for (let i = 0; i < A.size; i++) maximum = Math.max(maximum, Math.abs(A[field][i] - B[field][i]))
  assert(maximum < 1e-9, field + ' differed by ' + maximum)
  errors[field] = maximum
}
assert.equal(a.run.steps, b.run.steps)
assert.deepEqual(a.run.kpi.affected, b.run.kpi.affected)
assert.equal(a.run.kpi.basements, b.run.kpi.basements)
assert.equal(a.run.kpi.residential, b.run.kpi.residential)
for (const field of ['rain', 'outflow', 'sewer', 'surface', 'soil', 'storedBelow'] as const) {
  const diff = Math.abs(a.run.budget[field] - b.run.budget[field]) / a.run.budget.rain
  assert(diff < 1e-10, field + ' relative volume difference ' + diff)
  errors[field + 'Fraction'] = diff
}
const result = {
  dx: mesh.dx,
  nx: mesh.nx,
  ny: mesh.ny,
  storm: storm.id,
  steps: a.run.steps,
  errors,
  budget: b.run.budget.relative,
  pass: true,
}
console.log(result, { scriptMs: mid - start, nativeMs: end - mid })
writeFileSync('results/acceleration-planning.json', JSON.stringify(result, null, 2) + '\n')
