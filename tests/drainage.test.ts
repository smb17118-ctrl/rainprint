import test from 'node:test'
import { strict as assert } from 'node:assert'
import { localSite } from '../scripts/local-site.ts'
import { prepare, flowFor } from '../src/model/hydrology.ts'
import { rating, catchments } from '../src/model/drainage.ts'
import { sum } from '../src/model/statistics.ts'

test('HEC-22 limits capture by weir and submerged opening and scales blockage', () => {
  const g = 9.81,
    W = 0.6096,
    L = 0.9144
  const shallow = 0.01,
    deep = 1.2
  assert(Math.abs(rating(shallow, 0) - 0.37 * Math.sqrt(2 * g) * (2 * W + L) * shallow ** 1.5) < 1e-13)
  assert(Math.abs(rating(deep, 0) - 0.67 * (W * L * 0.8) * Math.sqrt(2 * g * deep)) < 1e-13)
  assert.equal(rating(deep, 0.5), rating(deep, 0) / 2)
  assert.equal(rating(deep, 1), 0)
  assert.equal(rating(-1, 0), 0)
})
test('all mapped inlets survive grouping and distinct pools enforce independent caps', () => {
  const { grid } = localSite()
  const pools = catchments(grid)
  assert(pools.sags.length > 1)
  for (const [j, i] of pools.sags.entries()) assert.equal(pools.labels[i], j + 4)
  const mesh = prepare(grid, 4, { level: 'L1', clog: 0.25, capacity: 12 })
  const { flow, losses } = flowFor(mesh)
  const d = losses.drainage!
  assert.equal(sum(d.count), sum(grid.inlets))
  flow.h.fill(0.8)
  flow.hu.fill(0.08)
  const v = flow.volume()
  const taken = d.remove(flow, 0.3)
  assert(Math.abs(v - flow.volume() - taken) < 1e-5)
  for (let i = 0; i < d.caps.length; i++) assert(d.total[i] <= d.caps[i] * 0.3 * mesh.dx ** 2 + 1e-10)
  for (const c of d.cells) assert(Math.abs(flow.hu[c] / flow.h[c] - 0.1) < 1e-10)
  assert(taken > 0 && d.capSteps === 1)
  assert(Math.abs(sum(d.caps) - (sum(mesh.connected) * 12) / 3600000) < 1e-11)
})
