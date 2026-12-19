/** The live gate re-solves both drainage levels. Also audit every published
 * run, including the full-resolution trials on the field machine. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { folder, json } from '../scripts/local-site.ts'
import { designStorms } from '../src/model/hydrology.ts'
import type { Site } from '../src/model/site.ts'
import type { Suite } from '../src/model/summary.ts'
import type { Run } from '../src/model/simulate.ts'
import type { compare } from './gpu-browser.ts'

type Gate = Awaited<ReturnType<typeof compare>>
const site = json<Site>(folder + 'site.json')
const rain = designStorms().find((s) => s.id === 'moderate')!
const checks = ['gpu', 'gpu-l1', 'gpu-4m', 'gpu-4m-adaptive', 'gpu-4m-l1', 'gpu-4m-l1-adaptive']
const gate = (s: string) => json<Gate>('results/' + s + '.json')
for (const name of checks)
  test(name + ' | recompute all published KPI discrepancies and enforce G1', () => {
    const x = gate(name)
    assert.equal(x.storm, rain.id)
    assert.equal(x.mm, rain.mm)
    assert.equal(x.minutes, rain.rain.length)
    assert.equal(x.dx, name.includes('-4m') ? 4 : 16)
    assert.equal(x.independent, !name.includes('-4m') || name.endsWith('-adaptive'))
    assert.equal(x.drainage.level, name.includes('l1') ? 'L1' : 'L0')
    assert.equal(x.nx * x.dx, site.nx * site.dx)
    assert.equal(x.ny * x.dx, site.ny * site.dx)
    assert(x.steps >= (x.minutes * 60) / (x.dx / 4) && x.seconds > 0 && x.renderer.length > 0)
    assert(x.cells > 0 && x.cells <= x.nx * x.ny)
    assert(x.worstCFL > 0 && x.worstCFL <= 1.00001)
    const errors: Record<string, number> = {}
    const check = (key: string, a: number, b: number) => {
      assert(Number.isFinite(a) && a >= 0 && Number.isFinite(b) && b >= 0)
      if (!b) assert.equal(a, 0)
      errors[key] = b ? Math.abs(a - b) / b : 0
    }
    function group(prefix: string, a: number[], b: number[], n: number) {
      assert.equal(a.length, n)
      assert.equal(b.length, n)
      a.forEach((v, i) => check(prefix + i, v, b[i]))
    }
    group('damage', x.impact.damage, x.referenceImpact.damage, 3)
    group('firstContact', x.impact.firstContact, x.referenceImpact.firstContact, 3)
    group('hazard', x.impact.hazard, x.referenceImpact.hazard, 4)
    group('sensor', x.sensor, x.refSensor, site.sensors.length)
    group('buildings', x.gpu.affected, x.cpu.affected, 3)
    for (const k of ['residential', 'basements', 'area', 'street', 'harmful', 'volume'] as const)
      check(k, x.gpu[k], x.cpu[k])
    assert.deepEqual(x.errors, errors)
    assert.equal(x.maxKpi, Math.max(...Object.values(errors)))
    assert(Number.isFinite(x.mapError) && x.mapError >= 0 && x.mapError <= 0.02)
    assert(Number.isFinite(x.volumeError) && x.volumeError >= 0 && x.volumeError <= 0.005)
    assert(x.maxKpi <= 0.02)
    assert.equal(x.clipped, 0)
    assert.equal(x.pass, true)
  })
test('The two full-grid G1 clocks use the same reference as the published inlet replay', () => {
  const r = json<Suite>('results/suite.json').models.find(
    (s) => s.storm === rain.id && s.plan === 'base',
  )!
  const actual = json<Run>(folder + 'base-' + rain.id + '.json')
  const scheduled = gate('gpu-4m-l1')
  assert.equal(scheduled.steps, r.steps)
  for (const t of [scheduled, gate('gpu-4m-l1-adaptive')]) {
    assert.deepEqual(t.cpu, r.kpi)
    assert.deepEqual(t.referenceImpact, r.impact)
    assert.deepEqual(t.drainage, actual.candidate)
    assert.deepEqual(t.refSensor, scheduled.refSensor)
    // Every one-minute reference sample is an output of a solver step.
    assert(t.refSensor.every((depth, i) => depth >= r.deepest[i]))
    assert.equal(t.dx, r.dx)
    // In this constant-rain event the volume maximum is at the end.
    assert.equal(r.kpi.volume, r.budget.surface)
    assert.equal(t.volumeError, t.errors.volume)
  }
})
