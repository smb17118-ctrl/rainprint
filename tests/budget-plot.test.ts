import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { json } from '../scripts/local-site.ts'
import type { Suite } from '../src/model/summary.ts'
import { budgetRows, lowerOption, sensorOption } from '../src/model/budget-rows.ts'
import { budgetPlot } from '../src/view/budget-plot.ts'
import { INCH } from '../src/model/hydrology.ts'
import { equalFigure } from '../scripts/design-report.ts'

const suite = json<Suite>('results/suite.json')
test('Only compare storm pairs on the same grid, against that storm’s baseline', () => {
  const rows = budgetRows(suite)
  const ids = suite.stormIds.filter((id) =>
    ['base', 'showcase', 'grey'].every((k) => suite.models.some((r) => r.storm === id && r.plan === k)),
  )
  assert.deepEqual(rows.map((r) => r.id).sort(), ids.sort())
  assert.equal(rows.length, new Set(ids).size)
  for (const row of rows) {
    const volume = (k: string) =>
      suite.models.find((m) => m.storm === row.id && m.plan === k)!.kpi.harmful
    assert.equal(row.surface, volume('base') - volume('showcase'))
    assert.equal(row.sewer, volume('base') - volume('grey'))
  }
  assert.equal(
    budgetRows({ ...suite, models: suite.models.filter((m) => m.plan !== 'grey') }).length,
    0,
  )
  if (!rows.length) return
  const changed = structuredClone(suite)
  changed.models.find((r) => r.storm === rows[0].id && r.plan === 'grey')!.dx *= 2
  assert.throws(() => budgetRows(changed), /Mismatched/)
  const file = 'docs/media/at-equal-cost.svg'
  assert(existsSync(file))
  assert.equal(equalFigure(suite), readFileSync(file, 'utf8').replaceAll('\r\n', '\n'))
  for (const metric of [true, false]) {
    const chart = budgetPlot(rows, metric)
    assert.equal(chart.match(/<rect /g)?.length, 1 + 2 * rows.length)
    assert(!/Infinity|NaN|undefined/.test(chart))
    assert(chart.includes(metric ? 'm³' : 'gal'))
    for (const row of rows) {
      const group = row.group + ' · UTC start'
      assert.equal(chart.includes(group), row.group !== 'Design storms')
    }
  }
})
test('Equal-cost chart keeps the sign of an adverse result and handles no difference', () => {
  const row = { id: 'moderate', dx: 4, group: 'Design storms' as const, surface: -5, sewer: 5 }
  const metric = budgetPlot([row], true)
  assert(metric.includes('−5.0'))
  const rectangles = [...metric.matchAll(/<rect x="([^"]+)" y="[^"]+" width="([^"]+)"/g)]
  assert.equal(rectangles.length, 2)
  assert.equal(Number(rectangles[0][1]) + Number(rectangles[0][2]), Number(rectangles[1][1]))
  assert.equal(rectangles[0][2], rectangles[1][2])
  assert(!/NaN|Infinity|−0\.0/.test(budgetPlot([{ ...row, surface: 0, sewer: 0 }], true)))
  assert.equal(budgetPlot([], false), '')
})

test('compare against baseline before ranking an apparent improvement', () => {
  const round = (v: number) => v.toFixed(1)
  assert.equal(lowerOption(5, 4, 6, round), 'Surface')
  assert.equal(lowerOption(5, 4, 3, round), 'Sewer')
  assert.equal(lowerOption(5, 4.02, 4.04, round), 'Tie')
  assert.equal(lowerOption(5, 4.98, 6, round), 'Neither')
  assert.equal(lowerOption(5, 5, 6, round), 'Neither')
  assert.equal(lowerOption(5, 7, 6, round), 'Neither')
  assert.throws(() => lowerOption(5, NaN, 6, round), /Invalid matched/)
})

test('A dry simulation cannot evaluate a local reduction where a sensor measured water', () => {
  const round = (v: number) => v.toFixed(2)
  assert.equal(sensorOption(0, 0, 0, round, 2), 'Unresolved')
  assert.equal(sensorOption(0, 0, 0.02, round, 2), 'Unresolved')
  assert.equal(sensorOption(0, 0, 0, round), 'Neither')
  assert.equal(sensorOption(0, 0, 0, round, 0), 'Neither')
  assert.equal(sensorOption(0.001, 0, 0, round, 2), 'Neither')
  assert.equal(sensorOption(0.5, 0.45, 0.4, round, 2), 'Sewer')
  assert.throws(() => sensorOption(0, NaN, 0, round, 2), /Invalid matched/)
})

test('The published comparison distinguishes the May tradeoff from the reversal under extreme design rain', () => {
  // This is the scope of the design claim in the README and submission.
  // Revisit the prose if a change to either model or plan moves the rankings.
  for (const id of ['2026-05-20', 'moderate', 'extreme']) {
    const trio = ['base', 'showcase', 'grey'].map((plan) =>
      suite.models.find((m) => m.storm === id && m.plan === plan)!,
    )
    assert(trio.every(Boolean), 'Missing equal-budget data for ' + id)
    const [base, surface, sewer] = trio
    const overall = lowerOption(base.kpi.harmful, surface.kpi.harmful, sewer.kpi.harmful, (x) =>
      x.toFixed(1),
    )
    const local = lowerOption(base.deepest[0], surface.deepest[0], sewer.deepest[0], (x) =>
      (x / INCH).toFixed(2),
    )
    assert.equal(overall, id === 'extreme' ? 'Sewer' : 'Surface', id + ' volume')
    assert.equal(local, 'Sewer', id + ' local depth')
  }
})
