import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { localSite } from '../scripts/local-site.ts'
import { prepare, designStorms } from '../src/model/hydrology.ts'
import { simulate } from '../src/model/simulate.ts'
import { sum } from '../src/model/statistics.ts'
import { nativeDriver } from '../scripts/accelerator.ts'
const { grid, footprints } = localSite()
const mesh = prepare(grid, 4, { level: 'L1', capacity: 12, clog: 0.5 })
const storm = designStorms()[2]
storm.rain = [...storm.rain.slice(0, 12), ...Array(3).fill(0)]
storm.mm = sum(storm.rain)
const { run, state } = simulate(mesh, footprints, storm)
const pools = state.losses.drainage!
const { rain, soil, storedBelow, sewer, outflow, surface, relative, clip } = run.budget
const peakPool = sum(pools.total)
const details = {
  pass:
    relative < 1e-9 &&
    clip === 0 &&
    Math.abs(peakPool - sewer) < rain * 1e-9 &&
    pools.capSteps > 0 &&
    pools.maxUse <= 1 + 1e-12 &&
    [rain, soil, storedBelow, sewer, outflow, surface].every((v) => v > 0 && Number.isFinite(v)),
  storm: 'Extreme intensity for 12 min followed by 3 min dry',
  dx: mesh.dx,
  minutes: storm.rain.length,
  steps: run.steps,
  settings: run.candidate,
  inlets: sum(pools.count),
  pools: pools.caps.length,
  limitedSteps: pools.capSteps,
  peakUtilization: pools.maxUse,
  cumulativeInletM3: peakPool,
  budget: run.budget,
}
console.log('B1', details)
assert(details.pass, 'Full drainage budget must close')
writeFileSync('results/budget.json', JSON.stringify(details, null, 2) + '\n')
if (process.argv.includes('--native')) {
  const second = simulate(mesh, footprints, storm, nativeDriver())
  let maxDifference = 0
  for (let i = 0; i < mesh.z.length; i++) {
    maxDifference = Math.max(
      maxDifference,
      Math.abs(state.flow.peak[i] - second.state.flow.peak[i]),
      Math.abs(state.flow.h[i] - second.state.flow.h[i]),
    )
  }
  const loss = Math.abs(run.budget.sewer - second.run.budget.sewer)
  assert(maxDifference < 1e-7 && loss < 1e-7 * rain)
  const result = {
    pass: true,
    steps: second.run.steps,
    dx: mesh.dx,
    maxDifference,
    sewerDifferenceM3: loss,
    relative: second.run.budget.relative,
  }
  console.log('L1 differential', result)
  writeFileSync('results/acceleration-l1.json', JSON.stringify(result, null, 2) + '\n')
}
