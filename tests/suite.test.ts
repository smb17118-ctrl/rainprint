import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import { readFrames, type Frames } from '../src/model/frames.ts'
import type { Run } from '../src/model/simulate.ts'
import type { Suite } from '../src/model/summary.ts'
import { keys } from '../src/model/portfolios.ts'
import { designStorms, INCH } from '../src/model/hydrology.ts'
import { bytes, folder, localSite, json } from '../scripts/local-site.ts'
import { checksum } from '../scripts/weight-fields.ts'
import { shipped } from '../scripts/tag-experiment.ts'

const { grid, storms } = localSite()
const { nx, ny, dx, sensors } = grid.site
const events = [...storms, ...designStorms()]
const options = ['base', ...keys] as const
const suite = json<Suite>('results/suite.json')
const round = (obj: unknown) =>
  JSON.parse(JSON.stringify(obj, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(9)) : v)))
test('Compact replay index is unique and respects the full Hollis size budget', () => {
  const available = new Set(events.map((s) => s.id))
  assert.equal(new Set(suite.stormIds).size, suite.stormIds.length)
  assert.deepEqual(new Set(suite.models.map((m) => m.storm)), new Set(suite.stormIds))
  assert(suite.stormIds.every((s) => available.has(s)))
  assert.equal(new Set(suite.models.map((m) => m.plan + '/' + m.storm)).size, suite.models.length)
  assert(suite.models.every((m) => options.includes(m.plan)))
  const complete = events.every((s) =>
    options.every((plan) => suite.models.some((m) => m.storm === s.id && m.plan === plan)),
  )
  assert.equal(suite.complete, complete)
  if (suite.complete) assert.equal(suite.models.length, events.length * options.length)
  const total = readdirSync(folder).reduce((n, k) => n + statSync(folder + k).size, 0)
  assert(total <= 30_000_000, 'Hollis assets use ' + total + ' bytes')
})

for (const id of suite.stormIds)
  test(id + ' | recorded map cells agree with every displayed hydrograph and paired KPI', () => {
    const storm = events.find((s) => s.id === id)!
    const rows = suite.models.filter((m) => m.storm === id)
    assert.equal(rows[0].plan, 'base')
    let base: Frames | undefined
    for (const record of rows) {
      const key = record.plan + '-' + id
      const raw = bytes(key + '.json'),
        packed = bytes(key + '.gz')
      assert.equal(checksum(raw), record.dataHash, key + ' JSON digest')
      assert.equal(checksum(packed), record.mapHash, key + ' map digest')
      assert.equal(raw.length + packed.length, record.size)
      const run: Run = JSON.parse(raw.toString('utf8'))
      const frame = readFrames(packed, base)
      if (!base) base = frame
      assert.equal(run.storm, id)
      assert.equal(run.dx, dx)
      assert.deepEqual(run.candidate, shipped())
      assert.equal(run.steps, record.steps)
      assert.equal(record.dx, dx)
      assert.equal(frame.length, record.frames)
      assert.deepEqual([frame.nx, frame.ny], [nx, ny])
      assert.equal(frame.time[0], 0)
      assert.equal(frame.time.at(-1), storm.rain.length)
      assert.equal(run.series.length, storm.rain.length + 1)
      assert.equal(run.peakMinute, record.peakMinute)
      assert.equal(run.floodMinute, record.floodMinute)
      assert(frame.time.includes(run.peakMinute))
      assert.deepEqual(run.kpi, round(record.kpi))
      assert.deepEqual(run.budget, round(record.budget))
      assert.deepEqual(run.impact, round(record.impact))
      for (const [level, step] of record.impact.firstContact.entries()) {
        assert(step >= 0 && step <= record.impact.damage[level])
        if (level > 0) assert(step >= record.impact.firstContact[level - 1])
      }
      const transition = record.impact.paired
      if (record.plan === 'base') assert.equal(transition, undefined)
      else {
        assert(transition, 'Missing paired building check')
        let previous = { down: Infinity, up: Infinity, deepDown: Infinity, deepUp: Infinity, inch: 0 }
        assert(transition.changes.length > 0)
        for (const band of transition.changes) {
          assert(band.inch > previous.inch)
          for (const k of ['down', 'up', 'deepDown', 'deepUp'] as const) {
            assert(Number.isInteger(band[k]) && band[k] >= 0 && band[k] <= previous[k])
          }
          assert(band.deepDown <= band.down && band.deepUp <= band.up)
          assert(band.deepDown <= rows[0].kpi.residential && band.deepUp <= record.kpi.residential)
          previous = band
        }
        const a = suite.models.find((m) => m.storm === record.storm && m.plan === 'base')!.kpi
        const b = record.kpi
        const crossings = [...transition.affected, transition.residential, transition.basements]
        const before = [...a.affected, a.residential, a.basements]
        const after = [...b.affected, b.residential, b.basements]
        for (const [index, t] of crossings.entries()) {
          assert.equal(t.dropped + t.persistent, before[index])
          assert.equal(t.added + t.persistent, after[index])
          assert([t.dropped, t.added, t.persistent].every((n) => Number.isInteger(n) && n >= 0))
          if (t.added + t.dropped) assert(t.medianChange != null && t.medianChange > 0)
          else assert.equal(t.medianChange, null)
        }
      }
      assert.deepEqual(run.deepest, round(record.deepest))
      const b = record.budget
      const residual = Math.abs(b.rain - b.soil - b.storedBelow - b.outflow - b.sewer - b.surface)
      assert(b.clip === 0 && b.relative < 1e-9 && residual / b.rain < 1e-9)
      assert(Math.abs(b.rain - storm.mm * 0.001 * nx * ny * dx * dx) / b.rain < 1e-8)
      for (const metric of ['area', 'street', 'volume', 'harmful'] as const)
        assert.equal(Math.max(...run.series.map((m) => m[metric])), run.kpi[metric])
      assert.equal(run.series[run.peakMinute].harmful, run.kpi.harmful)
      assert.equal(run.series[run.floodMinute].area, run.kpi.area)
      for (const [k, s] of sensors.entries()) {
        assert.equal(Math.max(...run.series.map((m) => m.sensor[k])), run.deepest[k])
        for (const [i, t] of frame.time.entries()) {
          // Map depth over the street low point is clipped for the palette.
          // Sensor depth instead uses the measured pavement offset.
          const cm = frame.values[i * nx * ny + s.cell]
          const display = Math.max(0, cm / 100 - s.offsetIn * INCH)
          const expected = Math.min(run.series[t].sensor[k], Math.max(0, 2.55 - s.offsetIn * INCH))
          assert(
            Math.abs(expected - display) <= 0.005001,
            key + ' / ' + s.name + ' / minute ' + t + ' modeled ' + expected + ' map ' + display,
          )
        }
      }
    }
  })
