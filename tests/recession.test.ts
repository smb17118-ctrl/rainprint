import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { folder, json } from '../scripts/local-site.ts'
import {
  checkContinuation,
  columns,
  followUpMinutes,
  type RecessionFile,
} from '../scripts/recession-study.ts'
import { analyze, forDisplay, resultsPath } from '../scripts/recession-results.ts'
import { release } from '../scripts/recession-report.ts'
import { designStorms } from '../src/model/hydrology.ts'
import type { Run } from '../src/model/simulate.ts'

const file = json<RecessionFile>(resultsPath)
const events = analyze(file)
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, [a, b].join(' vs '))
test('Follow all four design storms and all four fixed layouts with the original inputs', () => {
  assert.equal(followUpMinutes, 120)
  assert.equal(events.length, 4)
  assert.deepEqual(
    events.map((e) => e.storm.id),
    designStorms().map((s) => s.id),
  )
  assert.deepEqual(file.columns, columns)
  assert.equal(new Set(file.runs.map((r) => r.raster)).size, file.runs.length)
  assert.equal(new Set(file.runs.map((r) => r.replay)).size, file.runs.length)
  for (const { storm, rain, minutes, layouts } of events) {
    assert.equal(rain, 60)
    assert.equal(minutes, 180)
    assert.deepEqual(
      layouts.map((l) => l.run.plan),
      ['base', 'starter', 'showcase', 'grey'],
    )
    for (const { run, errors } of layouts) {
      assert.equal(run.storm, storm.id)
      assert.equal(run.dx, 4)
      assert.equal(run.samples.length, 181)
      assert(run.renderer.length && Number.isInteger(run.wetCells))
      assert(run.worstCFL > 0 && run.worstCFL <= 1.00001 && run.clipped === 0)
      assert(errors.raster <= 0.02 && errors.primary <= 0.02 && errors.exposure <= 0.02)
      assert(errors.terminal <= 0.005 && errors.volume <= 0.005)
      for (const [exposure, surface, ...depths] of run.samples) {
        assert(exposure >= 0 && exposure <= surface)
        assert.equal(depths.length, 4)
        for (const d of depths) assert(Number.isFinite(d) && d >= 0)
      }
    }
  }
})
test('Re-derive the peak minutes, integrated quantities and CPU departures from minute records', () => {
  for (const { layouts } of events)
    for (const { run, first, all, primary, street, gap, errors } of layouts) {
      const path = folder + run.plan + '-' + run.storm + '.json'
      const cpu = json<Run>(path)
      for (const [until, column, result] of [
        [60, 0, first],
        [180, 0, all],
        [180, 2, primary],
        [60, 2, street],
      ] as const) {
        let peak = 0,
          t = 0,
          area = 0
        for (let i = 1; i <= until; i++) {
          const v = run.samples[i][column]
          const last = run.samples[i - 1][column]
          if (v > peak) {
            peak = v
            t = i
          }
          area += (v + last) / 120
        }
        assert.equal(result.minute, t)
        assert.equal(result.peak, peak)
        assert.equal(result.end, run.samples[until][column])
        close(result.hours, area)
      }
      assert(all.peak >= first.peak)
      assert(primary.peak >= street.peak)
      const departures = cpu.series.map((v, t) => Math.abs(v.harmful - run.samples[t][0]))
      close(Math.max(...departures), gap)
      close(gap / cpu.kpi.harmful, errors.exposure)
    }
})
test('Keep the compact display, comparison, and vector graphic tied to the full archive', () => {
  for (const [file, value] of release(events)) assert.equal(readFileSync(file, 'utf8'), value, file)
  const live = forDisplay(events)
  assert.equal(live[2].id, 'extreme', 'The README uses the extreme storm at index 2')
  const extreme = live[2]
  assert(extreme.surface.firstHours < extreme.sewer.firstHours)
  assert(extreme.surface.hours > extreme.sewer.hours)
  assert(extreme.base.minute > extreme.rain)
  assert(extreme.base.siteAtExposurePeak < extreme.base.siteAtRainEnd)
  assert(extreme.base.peak > extreme.base.atRainEnd)
  for (const e of events) {
    const shown = live.find((r) => r.id === e.storm.id)!
    const integrate = (plan: typeof e.showcase, through: number) => {
      const v = plan.run.samples.slice(0, through + 1).map((r) => r[0])
      return (v.reduce((sum, x) => sum + x, 0) - v.at(-1)! / 2) / 60
    }
    const order = (t: number) => Math.sign(integrate(e.grey, t) - integrate(e.showcase, t))
    const first = order(e.rain),
      last = order(e.minutes)
    if (first * last < 0) {
      assert(shown.reversal !== null && shown.reversal > e.rain && shown.reversal <= e.minutes)
      assert.notEqual(order(shown.reversal - 1), last)
      for (let m = shown.reversal; m <= e.minutes; m++) assert.equal(order(m), last)
    } else assert.equal(shown.reversal, null)
    assert.equal(shown.base.atRainEnd, e.base.run.samples[e.rain][0])
    assert.equal(shown.base.siteAtRainEnd, e.base.run.samples[e.rain][1])
    assert.equal(shown.base.siteAtExposurePeak, e.base.run.samples[e.base.all.minute][1])
    for (const [entry, source] of [
      [shown.base, e.base],
      [shown.surface, e.showcase],
      [shown.sewer, e.grey],
    ] as const) {
      assert.equal(entry.peak, source.all.peak)
      assert.equal(entry.minute, source.all.minute)
      assert.equal(entry.end, source.all.end)
      assert.equal(entry.first, source.first.peak)
      close(entry.hours, source.all.hours)
      close(entry.firstHours, source.first.hours)
    }
  }
})
test('Reject a faulty time window, invalid values, stability faults and departures from the first hour', () => {
  const run = events[0].base.run
  const cpu = json<Run>(folder + run.plan + '-' + run.storm + '.json')
  for (const override of [
    { samples: run.samples.slice(1) },
    { clipped: 1 },
    { following: 119 },
    { worstCFL: 1.02 },
    { depthError: 0.03 * run.referenceColumn },
  ])
    assert.throws(() => checkContinuation({ ...run, ...override }, cpu))
  for (const [minute, col, value] of [
    [1, 0, cpu.kpi.harmful],
    [60, 1, 0],
    [10, 2, cpu.deepest[0] * 2],
    [120, 0, -1],
    [180, 3, NaN],
    [120, 5, Infinity],
  ]) {
    const samples = structuredClone(run.samples)
    samples[minute][col] = value
    assert.throws(() => checkContinuation({ ...run, samples }, cpu))
  }
})
