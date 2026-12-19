import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { assess, type Study, type Records } from '../scripts/observational.ts'
import { validationReport } from '../scripts/report.ts'
import { candidateKey, mainIds, controlIds, candidates, searchFactor } from '../src/model/protocol.ts'
import { folds, pairs, pool, type SearchResult } from '../src/model/validation.ts'
import { peakCheck } from '../src/model/peak-check.ts'
import { observed } from '../scripts/fit.ts'
import { json, folder, localSite } from '../scripts/local-site.ts'
import { profiles, profileFigure } from '../src/view/profiles.ts'
import { Units } from '../src/view/format.ts'
import type { Run } from '../src/model/simulate.ts'

const data = json<Records>('results/validation-inputs.json')
const study = json<Study>('results/validation.json')
const search = json<{
  grid: SearchResult[]
  byLevel: { level: string; heldOut: ReturnType<typeof pool> }[]
}>('results/search.json')
const round = (x: unknown) =>
  JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(12)) : v)))
test('recompute all validation records from the recorded hydrographs', () => {
  const actual = assess(data)
  assert.deepEqual(round(actual), round(study))
  assert.equal(actual.budgetsPass, true)
  assert.equal(actual.dx, 4)
  assert.equal(actual.calibration.pooled.count, 15)
  assert.equal(actual.held.pooled.count, 15)
  assert.deepEqual(
    actual.checks.pairs.map((p) => p.storm).filter((v, i, a) => a.indexOf(v) === i),
    controlIds,
  )
  assert.equal(new Set(data.map((d) => d.name)).size, data.length)
  for (const entry of data) {
    const storm = observed(entry.values.storm)
    assert(entry.steps >= storm.rain.length)
    assert(entry.budget.rain > 0 && entry.budget.clip === 0)
    assert.equal(entry.values.depth.length, storm.observations.length)
    for (const h of entry.values.depth) {
      assert.equal(h.length, storm.rain.length + 1)
      assert(h.every((v) => v >= 0 && Number.isFinite(v)))
    }
  }
})
test('all choices use exactly the prescribed training rows with equal storm weights', () => {
  const coarse = data.filter((e) => e.forcing === 'radar' && e.values.dx === study.dx * searchFactor)
  assert.equal(coarse.length, candidates.length * mainIds.length)
  const lookup = (candidate: string, id: string) =>
    pairs(
      observed(id),
      coarse.find((e) => candidateKey(e.values.candidate) === candidate && e.values.storm === id)!
        .values,
    )
  const grid = candidates.map((candidate) => ({
    candidate,
    losses: Object.fromEntries(
      mainIds.map((id) => [id, pool(lookup(candidateKey(candidate), id)).loss]),
    ),
  }))
  assert.deepEqual(
    round(grid),
    round(search.grid.map(({ candidate, losses }) => ({ candidate, losses }))),
  )
  const all = folds(grid)
  assert.deepEqual(all.calibration.candidate, study.shipped)
  for (const f of study.folds) {
    const fold = all.folds.find((v) => v.heldOut === f.heldOut)!
    assert.deepEqual(
      fold.train,
      mainIds.filter((id) => id !== f.heldOut),
    )
    assert.deepEqual(fold.candidate, f.candidate)
    assert(Math.abs(fold.loss - f.loss) < 1e-12)
    const score = grid.map((r) => ({
      c: r.candidate,
      v: fold.train.reduce((n, id) => n + r.losses[id], 0) / fold.train.length,
    }))
    assert(score.every((s) => s.v >= f.loss - 1e-12))
    for (const o of [f.calibrated, f.withheld]) {
      assert.deepEqual(
        o.ensemble.map((s) => s.variant),
        ['radar', 'low', 'high', 'gauge'],
      )
      assert(o.ensemble.every((s) => s.peak.length === study.sensors.length))
    }
  }
  for (const by of search.byLevel) {
    const records = folds(grid.filter((r) => r.candidate.level === by.level)).folds.flatMap((f) =>
      lookup(candidateKey(f.candidate), f.heldOut),
    )
    assert.deepEqual(round(pool(records)), round(by.heldOut))
  }
})
test('published replays match calibration and generated validation is current', () => {
  for (const fold of study.folds) {
    const run = json<Run>(folder + 'base-' + fold.heldOut + '.json')
    assert.deepEqual(run.candidate, study.shipped)
    assert.equal(run.dx, study.dx)
    for (const [k, profile] of fold.calibrated.depth.entries()) {
      assert.equal(run.series.length, profile.length)
      assert(run.series.every((s, i) => Math.abs(s.sensor[k] - profile[i]) < 1e-8))
    }
  }
  assert.equal(validationReport(), readFileSync('docs/VALIDATION.md', 'utf8').replaceAll('\r\n', '\n'))
})
test('all observed and missing hydrographs agree in the app and the report', () => {
  const { storms } = localSite()
  const svg = profileFigure(study, storms)
  assert.equal(svg, readFileSync('docs/media/validation.svg', 'utf8').replaceAll('\r\n', '\n'))
  for (const mode of ['calibrated', 'withheld'] as const) {
    for (const metric of [false, true]) {
      const u = new Units()
      u.metric = metric
      const rows = profiles(study, storms, mode, u)
      const cells = rows.flatMap((r) => r.cells)
      assert.equal(cells.length, mainIds.length * study.sensors.length)
      assert.equal(cells.filter((c) => c.scored).length, study.held.pooled.count)
      for (const row of rows) {
        const storm = storms.find((s) => s.id === row.id)!
        for (const c of row.cells) {
          const p = storm.observations[c.k]
          assert(c.description.includes(p ? u.d(p.peakIn * 0.0254, 2) : 'Excluded'))
          assert.equal(c.drawing.includes('No data'), !p)
          assert(!/NaN|Infinity/.test(c.drawing))
        }
      }
    }
  }
})
test('missing, stale or duplicated simulation evidence fails closed', () => {
  assert.throws(() => assess(data.slice(1)), /Wrong validation record/)
  assert.throws(() => assess([...data, data[0]]), /Duplicate/)
  assert.throws(
    () => assess([{ ...data[0], budget: { ...data[0].budget, clip: 1 } }, ...data.slice(1)]),
    /Volume inconsistency/,
  )
})

test('each typical peak comes from the other storms at that sensor', () => {
  const comparison = peakCheck(study.held.pairs)
  assert.deepEqual(comparison, json('results/peak-check.json'))
  assert.equal(comparison.pooled.count, study.held.pooled.count)
  assert(Math.abs(comparison.pooled.modelMae - study.held.pooled.mae) < 1e-12)
  for (const r of comparison.rows) {
    const same = mainIds
      .filter((id) => id !== r.storm)
      .flatMap((id) => {
        const obs = observed(id).observations[r.sensor]
        return obs ? [obs.peakIn * 0.0254] : []
      })
      .sort((a, b) => a - b)
    assert.deepEqual(
      same,
      r.training.map((p) => p.measured),
    )
    assert.equal(r.median, same.length === 3 ? same[1] : (same[0] + same[1]) / 2)
  }
})
