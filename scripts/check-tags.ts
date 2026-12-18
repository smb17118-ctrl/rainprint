import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { nativeDriver, particleDriver } from './accelerator.ts'
import { stormTags, type Particles } from '../src/model/particles.ts'
import {
  prepare,
  designStorms,
  exposureIndex,
  flowFor,
  type Candidate,
} from '../src/model/hydrology.ts'
import { localSite } from './local-site.ts'

const { grid, footprints } = localSite()
const check = (candidate: Candidate) => {
  const mesh = prepare(grid, 4, candidate)
  const a = flowFor(mesh),
    b = flowFor(mesh)
  const storm = designStorms()[2],
    idx = exposureIndex(mesh, footprints)
  const duration = 600
  const rate = storm.rain[0] / 60000
  const observe = () => stormTags(a.flow.size, mesh.dx, 8, rate * duration * 1000)
  const first = observe(),
    second = observe()
  const originalMove = first.tags.move.bind(first.tags)
  const accelerated = particleDriver()
  let positionsCompared = 0
  first.tags.move = (nx, h, fx, fy, scale) => {
    const ref = first.tags
    const temp = second.tags
    temp.seed = ref.seed
    temp.count = ref.count
    temp.active.set(ref.active.subarray(0, ref.count))
    temp.positions.set(ref.positions)
    temp.soil.set(ref.soil)
    temp.sewer.set(ref.sewer)
    originalMove(nx, h, fx, fy, scale)
    accelerated(temp, nx, h, fx, fy, scale)
    assert.equal(temp.seed, ref.seed)
    assert.equal(temp.count, ref.count)
    assert.deepEqual(temp.active.subarray(0, ref.count), ref.active.subarray(0, ref.count))
    assert.deepEqual(temp.positions, ref.positions)
    positionsCompared += ref.released
  }
  a.flow.observer = a.losses.observer = first.tags
  const third = observe()
  b.flow.observer = b.losses.observer = third.tags
  const step = nativeDriver().step!
  while (a.flow.seconds < duration) {
    const dt = Math.min(a.flow.stableDt(), duration - a.flow.seconds)
    first.supply(dt * rate)
    third.supply(dt * rate)
    a.flow.step(dt, rate)
    step({ ...b, mesh, idx, storm }, dt, rate)
  }
  assert.equal(first.tags.released, first.tags.positions.length)
  const census = (p: Particles) => {
    const n = [0, 0, 0, 0]
    for (const c of p.positions) n[c < 0 ? -c : 0]++
    return n
  }
  const reference = census(first.tags),
    native = census(third.tags)
  const samples = first.tags.released
  let different = 0
  for (let i = 0; i < samples; i++)
    different += Number(first.tags.positions[i] !== third.tags.positions[i])
  const maxFateFraction = Math.max(...reference.map((v, i) => Math.abs(v - native[i]) / samples))
  assert(maxFateFraction < 0.005)
  const budget = Math.abs(a.flow.volume() - b.flow.volume()) / a.flow.rainVolume
  assert(budget < 1e-9)
  return {
    candidate,
    steps: a.flow.steps,
    samples,
    positionsCompared,
    identicalGivenSameFluxes: true,
    reference,
    native,
    different,
    maxFateFraction,
    budget,
  }
}
const tests = [
  check({ level: 'L0', capacity: 12 }),
  check({ level: 'L1', capacity: 44.45, clog: 0.75 }),
]
console.log(tests)
writeFileSync(
  'results/acceleration-tags.json',
  JSON.stringify(
    {
      pass: true,
      storm: 'First 10 min of extreme design rain',
      dx: 16,
      order: ['surface', 'storage', 'sewer', 'exit'],
      tests,
    },
    null,
    2,
  ) + '\n',
)
