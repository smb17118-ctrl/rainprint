import assert from 'node:assert/strict'
import { test } from 'node:test'
import { priceCases, millionDollars } from '../src/model/price-cases.ts'
import { json } from '../scripts/local-site.ts'
import { readPlans } from '../scripts/optimize.ts'
import { budgetRows } from '../src/model/budget-rows.ts'
import type { Suite } from '../src/model/summary.ts'
import type { Triple } from '../src/model/impact.ts'
import { featured } from '../src/data.ts'

const schedule = { capital: [1e6, 2e6, 3e6] as Triple, maintenance: [600, 800, 950] as Triple }
test('Price parity keeps scope fixed and separates capital from annual costs', () => {
  const z = priceCases(30, 20, schedule, schedule)
  assert.equal(z.ratio, 1.5)
  assert.equal(z.pair[0].surface.perMillion, 30)
  assert.equal(z.pair[1].sewer.perMillion, 10)
  assert.equal(z.pair[2].surface.annual, 950)
  assert.equal(priceCases(30, 0, schedule, schedule).ratio, null)
  assert.equal(priceCases(0, 0, schedule, schedule).ratio, null)
  assert.equal(priceCases(-10, -5, schedule, schedule).pair[1].surface.perMillion, -5)
  assert.throws(() => priceCases(10, 5, { ...schedule, capital: [1, 0, 3] }, schedule))
  assert.throws(() => priceCases(1, 0, schedule, { ...schedule, maintenance: [1, -1, 9] }))
  assert.throws(() => priceCases(1, NaN, schedule, schedule))
})
test('Re-price every storm directly from the practice bills on each option', () => {
  const plans = readPlans()
  const a = plans.options.find((o) => o.id === 'showcase')!.cost
  const b = plans.options.find((o) => o.id === 'grey')!.cost
  const rows = budgetRows(json<Suite>('results/suite.json'))
  assert(rows.some((m) => m.id === featured))
  let changes = 0
  for (const m of rows) {
    const { pair, ratio } = priceCases(m.surface, m.sewer, a, b)
    const calls = pair.map((r, i) => {
      for (const k of ['surface', 'sewer'] as const) {
        const source = k === 'surface' ? a : b
        const cap = source.lines.reduce((n, l) => n + l.capital[i], 0)
        const care = source.lines.reduce((n, l) => n + l.maintenance[i], 0)
        assert(Math.abs((r[k].perMillion * cap) / millionDollars - m[k]) < 1e-8)
        assert(Math.abs(r[k].annual - care) < 1e-7)
      }
      if (ratio !== null) {
        assert(Math.abs(m.surface / (ratio * r.sewer.capital) - m.sewer / r.sewer.capital) < 1e-12)
      } else assert(m.surface <= 0 || m.sewer <= 0)
      return Math.sign(r.surface.perMillion - r.sewer.perMillion)
    })
    if (calls.includes(1) && calls.includes(-1)) changes++
  }
  assert(changes > 0, 'The documented pricing sensitivity must be demonstrated')
})
