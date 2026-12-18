import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { G, Flow, Faces, face, openEdges } from '../src/model/flow.ts'
import { nse, regression } from '../src/model/statistics.ts'
import { runUntil } from './fixtures.ts'

test('invalid input is rejected before mutating storage', () => {
  assert.throws(() => new Flow(0, 1, 1))
  const g = new Flow(4, 4, 2)
  assert.throws(() => g.advance(-1))
  assert.throws(() => g.step(NaN, 0))
  assert.equal(g.volume(), 0)
})
test('constant states yield physical mass and momentum flux', () => {
  const f = new Faces(1)
  face(f, 0, 100, 2, 3, 4, 100, 2, 3, 4)
  assert.equal(f.mass[0], 6)
  assert(Math.abs(f.tangent[0] - 24) < 1e-12)
  assert(Math.abs(f.left[0] - (18 + 2 * G)) < 1e-12)
  assert.equal(f.left[0], f.right[0])
})
test('stationary wet/dry step balances pressure from either side', () => {
  const f = new Faces(2)
  face(f, 0, 1, 0.1, 0, 0, 5, 0, 0, 0)
  face(f, 1, 5, 0, 0, 0, 1, 0.1, 0, 0)
  assert.equal(f.mass[0], 0)
  assert.equal(f.mass[1], 0)
  assert(Math.abs(f.left[0] - G * 0.005) < 1e-13)
  assert.equal(f.right[1], f.left[0])
})
test('open boundaries on four sides lose exactly the exported volume', () => {
  const g = new Flow(13, 9, 4, openEdges)
  g.h.fill(0.2)
  const start = g.volume()
  runUntil(g, 40)
  assert(g.outflow > 0)
  assert(Math.abs(g.volume() + g.outflow - start) < 1e-9)
})
test('CFL detects energetic initial conditions and cap on a dry grid', () => {
  const g = new Flow(2, 2, 4)
  assert.equal(g.stableDt(), 1)
  g.h[0] = 1
  g.hu[0] = 10
  assert.equal(g.stableDt(), 1 / (10 + Math.sqrt(G)))
})
test('series comparisons separate constant or missing observations', () => {
  assert.equal(nse([0, 1, 2], [0, 1, 2]), 1)
  assert.equal(nse([0, 0], [2, 3]), null)
  assert.throws(() => nse([1, 2], [1]))
  assert.deepEqual(regression([0, 1, 2], [3, 5, 7]), { slope: 2, intercept: 3, r2: 1 })
})
