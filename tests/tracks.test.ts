import { strict as assert } from 'node:assert'
import test from 'node:test'
import { readTracks, traceAt, shadeBlocks, cellPoint } from '../src/model/tracks.ts'
import { census } from '../scripts/spot-census.ts'
import { concentration, harmfulSources, sourceToFate, sourceClass } from '../src/model/rainprint.ts'
import { packTracks, selectPaths } from '../scripts/pack-tracks.ts'
import { localSite } from '../scripts/local-site.ts'
import { prepare } from '../src/model/hydrology.ts'
import type { Run } from '../src/model/simulate.ts'
import { Particles } from '../src/model/particles.ts'
import { localOrder } from '../src/model/sampling.ts'

const { grid } = localSite()
const { nx, ny, dx } = grid.site
test('recorded trajectories retain sources when a trace starts late, exits or jumps', () => {
  const dest = grid.site.sensors[0].cell
  const far = dest + 5 * nx - 48
  const origins = new Uint32Array([far, dest + 8, dest, dest + 1, 40])
  const times = [0, 3, 7, 12, 20]
  const states = [
    [-4, -4, -4, -4, -4],
    [far, -4, -1, dest + 1, 40],
    [dest + 1, dest + 2, -1, dest + 1, 41],
    [dest, dest + 1, -1, -2, 40],
    [-3, dest, -1, -2, 40],
  ].map((row) => Int32Array.from(row))
  const raw = packTracks(nx, ny, times, origins, states)
  const data = readTracks(raw)
  assert.equal(data.sample, 5)
  assert.deepEqual([...data.start], [1, 2, 1, 1])
  assert.deepEqual([...data.origin], [far, dest + 8, dest + 1, 40])
  assert.deepEqual(
    [...data.locations],
    [far, dest + 1, dest, dest + 2, dest + 1, dest, dest + 1, dest + 1, 40, 41, 40, 40],
  )
  const point = cellPoint(dest, nx, dx)
  const clicked = traceAt(data, grid, 10, point)
  assert.equal(clicked.minute, 12)
  assert.equal(clicked.samples, 2)
  assert.equal(clicked.paths.length, 2)
  assert.equal(
    clicked.blocks.reduce((n, b) => n + b.count, 0),
    clicked.samples,
  )
  assert.equal(
    clicked.byCover.reduce((n, v) => n + v, 0),
    clicked.samples,
  )
  assert.equal(traceAt(data, grid, 0, point).samples, 0)
  assert.throws(() => readTracks(raw.subarray(0, 8)))
  states[4][3] = dest
  assert.throws(() => packTracks(nx, ny, times, origins, states), /Discontinuous/)
})
test('source query reports a representative area and never borrows a faraway tag', () => {
  const dest = grid.site.sensors[0].cell
  const point = cellPoint(dest, nx, dx)
  const origins = new Uint32Array(60).fill(dest + 3)
  const state = new Int32Array(60).fill(dest + 8)
  state[59] = dest + 80
  const data = readTracks(packTracks(nx, ny, [0, 1], origins, [new Int32Array(60).fill(-4), state]))
  const query = traceAt(data, grid, 1, point)
  assert.equal(query.radius, 40)
  assert.equal(query.samples, 59)
  assert.equal(query.median, 12)
  const heat = new Uint8Array(grid.cover.length)
  shadeBlocks(
    grid,
    query.blocks.map((b) => ({ block: b.block, value: b.count })),
    heat,
  )
  assert.equal(heat[dest + 3], 255)
  assert(heat.some((n) => !n))
})
test('ranking uses block intensity and includes all mapped area', () => {
  const a = concentration([
    { block: 1, area: 3, amount: 5, byCover: [] },
    { block: 2, area: 1, amount: 4, byCover: [] },
    { block: 3, area: 6, amount: 1, byCover: [] },
  ])
  assert.deepEqual(a.curve, [
    { area: 0, amount: 0 },
    { area: 0.1, amount: 0.4 },
    { area: 0.4, amount: 0.9 },
    { area: 1, amount: 1 },
  ])
  assert.deepEqual(a.half, a.curve[2])
  assert.equal(concentration([{ block: 1, area: 10, amount: 0, byCover: [] }]).half, null)
})
test('rain sources, harmful volume and sinks each count a tag once', () => {
  const m = prepare(grid)
  const n = grid.cover.length,
    positions = new Int32Array(n).fill(-2)
  const mask = new Uint8Array(n)
  const wet = grid.site.sensors[0].cell
  mask[wet] = 1
  positions[0] = positions[n - 1] = wet
  positions[11] = -1
  positions[40] = -3
  const { pass, footprint } = harmfulSources(m, positions, mask, 0.2)
  assert.deepEqual(pass, [0, n - 1])
  assert.equal(footprint.total, 0.4)
  assert.equal(footprint.fullArea, n * dx * dx)
  const run = {
    budget: {
      rain: n * 0.2,
      soil: 0.15,
      storedBelow: 0.05,
      surface: 0.4,
      sewer: (n - 4) * 0.2,
      outflow: 0.2,
    },
  } as Run
  const ledger = sourceToFate(m, positions, 0.2, run)
  assert.equal(ledger.largestFraction, 0)
  assert(Math.abs(ledger.matrix.flat().reduce((a, b) => a + b, 0) - run.budget.rain) < 1e-8)
})
test('sampling and stable locality sort preserve tag identity', () => {
  const ids = selectPaths(5000, 250)
  assert.equal(new Set(ids).size, 250)
  assert.deepEqual(selectPaths(5000, 250), ids)
  assert(ids.every((n, i) => n < 5000 && (i === 0 || n > ids[i - 1])))
  const p = new Particles(3, 2, 90)
  for (let i = 5; i >= 0; i--) p.release(i)
  const copy = p.positions.slice()
  localOrder(p)()
  assert.deepEqual(p.positions, copy)
  assert.deepEqual([...p.active], [3, 0, 4, 1, 5, 2])
})

test('the sensor recount includes a boundary cell, tracks the origin and excludes losses and a cell outside', () => {
  const m = prepare(grid)
  const n = nx * ny
  const point = grid.site.sensors[0].cell
  const at = cellPoint(point, nx, dx)
  const paths = readTracks(
    packTracks(nx, ny, [0, 3], Uint32Array.of(point), [Int32Array.of(-4), Int32Array.of(point)]),
  )
  const q = traceAt(paths, grid, 3, at)
  assert.equal(q.radius, 96)
  const state = new Int32Array(n).fill(-1)
  state[point] = point
  state[point + 4] = point + 24
  state[point + 5] = point + 25
  state[point + 8] = point
  state[point + 9] = -3
  const all = census(m, state, q)
  assert.equal(all.samples, 3)
  assert.equal(all.median, 16)
  const expected = [0, 0, 0]
  for (const c of [point, point + 4, point + 8]) expected[sourceClass(grid.cover[c])]++
  assert.deepEqual(all.byCover, expected)
  assert.equal(traceAt(paths, grid, 3, at, [all]).samples, 3)
  assert.equal(traceAt(paths, grid, 3, at, [{ ...all, radius: 40 }]).samples, 1)
  assert.equal(traceAt(paths, grid, 0, at, [all]).samples, 0)
  state[point] = n
  assert.throws(() => census(m, state, q), /beyond mesh/)
})
