import test from 'node:test'
import assert from 'node:assert/strict'
import { Particles, fate, stormTags } from '../src/model/particles.ts'
import { Flow } from '../src/model/flow.ts'
import { flowFor, prepare } from '../src/model/hydrology.ts'
import { localSite } from '../scripts/local-site.ts'

test('each temporal stratum deposits an equal tag in every rain cell', () => {
  const n = 346,
    depth = 0.01,
    dx = 4
  const { tags, supply } = stormTags(n, dx, 5, depth * 1000)
  supply(0)
  assert.equal(tags.count, 0)
  supply(0.001)
  assert.equal(tags.count, n / 2)
  assert(tags.positions.includes(fate.waiting))
  supply(0.001)
  assert.equal(tags.count, n)
  assert(tags.positions.slice(0, n).every((v, i) => v === i))
  supply(0.008)
  assert.equal(tags.released, tags.positions.length)
  assert(tags.positions.every((c, i) => c === i % n))
  assert(Math.abs(tags.released * tags.volume - depth * dx * dx * n) < 1e-10)
  assert.throws(() => tags.release(0), /Duplicate/)
})
test('one uniform draw apportions two sinks, all four faces and retained water without replacement', () => {
  // A probability of 0.2 has a 5.7e-4 standard error with this sample.
  const n = 500000,
    nx = 3,
    size = 9,
    c = 4
  const p = new Particles(size, n, n * size)
  for (let i = 0; i < n; i++) p.release(i * size + c)
  const model = new Flow(nx, 3, 1)
  model.h[c] = 0.7
  model.fx.mass[5] = -0.1
  model.fx.mass[6] = 0.15
  model.fy.mass[4] = -0.05
  model.fy.mass[7] = 0.2
  p.remove(c, 1, 0.2, 0)
  p.remove(c, 0.8, 0, 0.1)
  p.transport(model, 1)
  const counts = new Map<number, number>()
  for (let i = c; i < n * size; i += size)
    counts.set(p.positions[i], (counts.get(p.positions[i]) ?? 0) + 1)
  for (const [target, expected] of [
    [fate.storage, 0.2],
    [fate.sewer, 0.1],
    [3, 0.1],
    [5, 0.15],
    [1, 0.05],
    [7, 0.2],
    [4, 0.2],
  ]) {
    assert(Math.abs(counts.get(target)! / n - expected) < 0.004)
  }
  assert.equal(n - p.count, counts.get(fate.storage)! + counts.get(fate.sewer)!)
  assert(!p.dirty && p.soil[c] === 0 && p.sewer[c] === 0)
})
test('positive distance from each open edge matters and edge exits cannot come back', () => {
  const p = new Particles(9, 1, 9)
  p.releaseBatch()
  const f = new Flow(3, 3, 1)
  f.h.fill(1)
  f.fx.mass[0] = -1
  f.fx.mass[7] = 1
  f.fy.mass[1] = -1
  f.fy.mass[10] = 1
  p.transport(f, 1)
  assert.deepEqual([...p.positions], [-3, -3, 2, 3, 4, -3, 6, -3, 8])
  assert.equal(p.count, 5)
  p.transport(f, 1)
  assert.equal(p.count, 5)
})
test('tagged open Hollis screen accounts for inlet capture, bucket storage and boundary exits', () => {
  const { grid } = localSite()
  const mesh = prepare(grid, 8, { level: 'L1', capacity: 38.1, clog: 0.5 })
  const { flow, losses } = flowFor(mesh)
  const depth = 0.025
  const { tags, supply } = stormTags(flow.size, flow.dx, 16, 1000 * depth)
  flow.observer = losses.observer = tags
  const end = 600
  while (flow.seconds < end) {
    const dt = Math.min(flow.stableDt(), end - flow.seconds)
    supply((dt * depth) / end)
    flow.step(dt, depth / end)
  }
  assert.equal(tags.released, tags.positions.length)
  const counts = [0, 0, 0, 0]
  for (const pos of tags.positions) counts[pos < 0 ? -pos : 0]++
  const volumes = counts.map((n) => n * tags.volume)
  const actual = [flow.volume(), losses.infiltrated, losses.sewer, flow.outflow]
  assert.equal(counts[0], tags.count)
  for (let k = 0; k < 4; k++) {
    assert(actual[k] > 0)
    assert(Math.abs(volumes[k] - actual[k]) / flow.rainVolume < 0.008)
  }
  assert(flow.clip === 0)
  assert(Math.abs(volumes.reduce((a, b) => a + b, 0) / flow.rainVolume - 1) < 1e-10)
})
