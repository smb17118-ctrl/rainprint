import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exposureWindow } from '../src/model/window-exposure.ts'
import { json, folder } from '../scripts/local-site.ts'
import type { Suite } from '../src/model/summary.ts'
import type { Run } from '../src/model/simulate.ts'
const series = (...values: number[]) => values.map((harmful) => ({ harmful }))
test('Peak rank can differ from integrated exposure and the sign can change after a peak', () => {
  const base = series(0, 120, 30, 10)
  const short = exposureWindow(base, series(0, 100, 10, 0))
  const long = exposureWindow(base, series(0, 80, 90, 60))
  assert.equal(short.volumeHours, 110 / 60)
  assert.equal(long.volumeHours, 200 / 60)
  assert.equal(long.minutes, 3)
  assert.equal(long.atBasePeak, 40)
  assert.equal(long.atPlanPeak, -60)
  assert.equal(long.largestIncrease, 60)
  assert.equal(long.increaseMinute, 2)
  assert.equal(long.endVolume, 60)
  assert.equal(short.increaseMinute, null)
  assert.equal(short.largestIncrease, 0)
  assert(exposureWindow(base, base).volumeHours < long.volumeHours)
})
test('Equal elevations retain the first time and missing or bad minutes fail', () => {
  const h = series(120, 120, 60, 60),
    f = series(110, 115, 80, 80)
  const q = exposureWindow(h, f)
  assert.equal(q.atBasePeak, 10)
  assert.equal(q.atPlanPeak, 5)
  assert.equal(q.increaseMinute, 2)
  assert.equal(exposureWindow(h, h).volumeHours, (60 + 120 + 60 + 30) / 60)
  for (const no of [
    [],
    series(0),
    series(1, 2, NaN, 4),
    series(1, Infinity, 1, 2),
    series(1, -1, 2, 3),
  ]) {
    assert.throws(() => exposureWindow(h, no))
    assert.throws(() => exposureWindow(no, h))
  }
})
test('The public minute records recover each reference integral, peak shift and largest adverse change', () => {
  const suite = json<Suite>('results/suite.json')
  const read = (storm: string, plan: string) => json<Run>(folder + plan + '-' + storm + '.json')
  // Public records contain nine significant digits. Allow only that rounding.
  const close = (expected: number, actual: number, scale: number) =>
    assert(Math.abs(expected - actual) <= Math.max(1, scale) * 1.1e-8, expected + ' vs ' + actual)
  for (const m of suite.models) {
    const run = read(m.storm, m.plan),
      base = read(m.storm, 'base')
    const peak = suite.models.find((r) => r.storm === m.storm && r.plan === 'base')!.kpi.harmful
    const a = run.series.map((r) => r.harmful)
    const b = base.series.map((r) => r.harmful)
    const stats = m.window
    assert.equal(stats.minutes, a.length - 1)
    const integral = (a.reduce((u, v) => u + v, 0) - (a[0] + a.at(-1)!) / 2) / 60
    close(integral, stats.volumeHours, integral)
    close(a.at(-1)!, stats.endVolume, m.kpi.harmful)
    const scale = Math.max(m.kpi.harmful, peak)
    const saving = b.map((x, i) => x - a[i])
    close(saving[base.peakMinute], stats.atBasePeak, scale)
    close(saving[run.peakMinute], stats.atPlanPeak, scale)
    const delta = peak - m.kpi.harmful
    assert(stats.atBasePeak >= delta - 1e-8 && stats.atPlanPeak <= delta + 1e-8)
    close(Math.max(0, -Math.min(...saving)), stats.largestIncrease, scale)
    if (stats.increaseMinute !== null) {
      close(-saving[stats.increaseMinute], stats.largestIncrease, scale)
      assert(stats.largestIncrease > 0)
    } else assert.equal(stats.largestIncrease, 0)
  }
})
