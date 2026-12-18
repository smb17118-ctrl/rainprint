import { existsSync, readFileSync } from 'node:fs'
import { controlFigure, designReport } from '../scripts/design-report.ts'
import type { Suite } from '../src/model/summary.ts'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { json, localSite } from '../scripts/local-site.ts'
import { readPlans } from '../scripts/optimize.ts'
import { cost, estimate, inventory, validatePlan, type Plan } from '../src/model/practices.ts'
import { randomPlacer, exhaustive, type Outcome } from '../src/model/optimize.ts'
import { type ComparisonSet } from '../src/model/portfolios.ts'
import P from '../src/model/parameters.json' with { type: 'json' }

const { grid, footprints } = localSite()
const inv = inventory(grid, footprints)
const data = readPlans()
const setup = P.optimization
type Runs = {
  spec: string
  storm: string
  dx: number
  seed: number
  baseline: number
  portfolio: number
  samples: Array<Outcome & { index: number; cost: number; avoided: number }>
  result: ComparisonSet
  small: Awaited<ReturnType<typeof exhaustive>>
}
const p = json<Runs>('results/placements.json')
const digest = (plan: Plan) => createHash('sha256').update(JSON.stringify(plan)).digest('hex')
const almost = (a: number, b: number, tolerance = 1e-8) =>
  assert(Math.abs(a - b) < tolerance, a + ' vs ' + b)

test('All matched controls can be regenerated in order from the public seed and the costed sites', () => {
  const target = data.options.find((o) => o.id === 'showcase')!
  assert.equal(p.spec, json<{ spec: string }>('results/optimizer.json').spec)
  assert.equal(p.storm, data.storm)
  assert.equal(p.dx, data.dx)
  assert.equal(p.baseline, data.baseline)
  assert.equal(p.seed, setup.seed.value)
  assert.equal(p.portfolio, target.cost.capital[1])
  assert.equal(p.samples.length, setup.replicates.value)
  assert.equal(p.result.count, p.samples.length)
  const next = randomPlacer(inv, target.plan, p.seed)
  const ids = new Set<string>()
  for (const [i, t] of p.samples.entries()) {
    assert.equal(t.index, i + 1)
    const plan = next()
    validatePlan(inv, plan)
    assert.equal(digest(plan), t.id)
    assert(!ids.has(t.id))
    ids.add(t.id)
    almost(t.cost, cost(grid, plan), 0.01)
    almost(t.cost, p.portfolio, 0.01)
    for (const line of estimate(grid, plan).lines) {
      const expected = target.cost.lines.find((s) => s.kind === line.kind)!
      for (const j of [0, 1, 2]) almost(line.capital[j], expected.capital[j], 0.01)
    }
    assert(Number.isFinite(t.harmful) && t.harmful >= 0)
    assert.equal(t.avoided, p.baseline - t.harmful)
  }
  const actual = p.baseline - target.harmful
  const values = p.samples.map((t) => t.avoided).sort((a, b) => a - b)
  const n = values.length,
    avg = values.reduce((a, b) => a + b, 0) / n
  almost(avg, p.result.mean)
  almost(actual - avg, p.result.meanImprovement)
  assert.equal(p.result.target, actual)
  assert.equal(p.result.median, (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2)
  assert.equal(p.result.beaten, values.filter((x) => x < actual).length)
  assert.equal(p.result.ties, values.filter((x) => x === actual).length)
  assert.equal(p.result.best, values[n - 1])
  assert.equal(p.result.worst, values[0])
})

test('The reported optimum includes every affordable subset of the disjoint block problem', async () => {
  const { options, cases, budget, greedy, optimum } = p.small
  assert.equal(new Set(options.map((o) => o.block)).size, setup.subset.value)
  almost(options.reduce((s, o) => s + o.amount, 0) / 2, budget)
  const feasible: number[] = []
  for (let mask = 0; mask < 2 ** options.length; mask++) {
    const total = options.reduce((sum, o, i) => sum + (mask & (1 << i) ? o.amount : 0), 0)
    if (total > budget + 0.001) continue
    feasible.push(mask)
    const candidate = cases.find((c) => c.mask === mask)!
    almost(candidate.cost, total)
    almost(candidate.gain, p.baseline - candidate.harmful)
    assert(candidate.gain <= optimum.gain)
  }
  assert.deepEqual(
    cases.map((c) => c.mask),
    feasible,
  )
  assert.equal(cases[0].id, digest([]))
  const recovered = await exhaustive(
    grid,
    data.shortlist.all,
    { id: cases[0].id, harmful: p.baseline },
    async (plan) => {
      validatePlan(inv, plan)
      const id = digest(plan)
      const c = cases.find((v) => v.id === id)
      assert(c)
      return { id, harmful: c.harmful }
    },
  )
  assert.deepEqual(recovered, p.small)
  assert.equal(p.result.fraction, optimum.gain > 0 ? greedy.gain / optimum.gain : null)
})

test('The public placement figure and design report use exactly the tested results', () => {
  const svg = controlFigure()
  assert.equal(svg.match(/<circle /g)?.length, p.result.count)
  assert.equal(svg.match(/<path fill="none" d="M/g)?.length, 2)
  assert.equal(readFileSync('docs/media/placement.svg', 'utf8').replaceAll('\r\n', '\n'), svg)
  const suite = existsSync('results/suite.json') ? json<Suite>('results/suite.json') : undefined
  assert.equal(
    readFileSync('docs/DESIGN_RESULTS.md', 'utf8').replaceAll('\r\n', '\n'),
    designReport(suite),
  )
})
