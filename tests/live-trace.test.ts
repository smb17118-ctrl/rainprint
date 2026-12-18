import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localSite } from '../scripts/local-site.ts'
import { designStorms } from '../src/model/hydrology.ts'
import { replayTrace } from '../src/model/live-trace.ts'
import { sum } from '../src/model/statistics.ts'

test('Client trace uses fractional minute rain, fluxes and conservative losses', () => {
  const { grid } = localSite()
  const s = designStorms()[0],
    minute = 1.25
  const progress: number[] = []
  const input = {
    grid,
    candidate: { level: 'L1' as const, clog: 0.75, capacity: 44.45 },
    storm: s,
    point: grid.site.sensors[0],
    minute,
  }
  const r = replayTrace(input, (n) => progress.push(n))
  assert.equal(r.query.minute, minute)
  assert.equal(r.query.dx, 32)
  assert.equal(progress.at(-1), 100)
  assert(r.steps > 0 && r.released > 0)
  assert(r.relative < 1e-9)
  assert.equal(sum(r.query.byCover), r.query.samples)
  assert.equal(sum(r.query.blocks.map((b) => b.count)), r.query.samples)
  const volume = minute * s.rain[0] * 0.001 * grid.site.nx * grid.site.ny * grid.site.dx ** 2
  assert(Math.abs(r.rain - volume) < 1e-8)
  const dry = replayTrace({ ...input, minute: 0 }, () => {})
  assert.equal(dry.steps, 0)
  assert.equal(dry.query.samples, 0)
})
