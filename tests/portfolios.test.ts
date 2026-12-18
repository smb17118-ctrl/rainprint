import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { json, localSite } from '../scripts/local-site.ts'
import { readPlans } from '../scripts/optimize.ts'
import {
  cost,
  estimate,
  inventory,
  validatePlan,
  type Plan,
  type Estimate,
} from '../src/model/practices.ts'
import { greedy, type Step, type Portfolio } from '../src/model/optimize.ts'
import { keys, optionNames } from '../src/model/portfolios.ts'
import P from '../src/model/parameters.json' with { type: 'json' }

const { grid, footprints } = localSite()
const inv = inventory(grid, footprints)
const data = readPlans()
const setup = P.optimization
const meta = json<{
  storm: string
  dx: number
  baseline: number
  eligibleCells: typeof inv.options
  steps: Step[]
  options: Array<{
    hash: string
    cells: number
    groups: number
    cost: Estimate
    avoided: number
    harmful: number
  }>
}>('results/optimizer.json')
const hash = (p: Plan) => createHash('sha256').update(JSON.stringify(p)).digest('hex')

test('Saved siting bundle matches the experiment, eligibility masks and bills of quantities', () => {
  assert.equal(data.storm, meta.storm)
  assert.equal(data.dx, grid.site.dx * setup.factor.value)
  assert.equal(data.dx, meta.dx)
  assert.equal(data.baseline, meta.baseline)
  assert.deepEqual(inv.options, meta.eligibleCells)
  assert.deepEqual(
    data.options.map((o) => o.id),
    keys,
  )
  for (const [i, a] of data.options.entries()) {
    const m = meta.options[i]
    validatePlan(inv, a.plan)
    assert.equal(a.label, optionNames[a.id])
    assert.equal(a.plan.length, m.groups)
    assert.equal(
      a.plan.reduce((s, g) => s + g.cells.length, 0),
      m.cells,
    )
    assert.equal(hash(a.plan), m.hash)
    assert.deepEqual(estimate(grid, a.plan), a.cost)
    assert.deepEqual(a.cost, m.cost)
    assert(Math.abs(a.cost.capital[1] - setup.budgets.value[Math.min(i, 1)]) < 0.01)
    assert.equal(a.harmful, m.harmful)
    assert.equal(m.avoided, meta.baseline - a.harmful)
    assert(a.harmful >= 0)
    assert.equal(
      a.cost.lines.every((line) => line.kind === 'sewer'),
      a.id === 'grey',
    )
  }
})

test('Replaying the verified objective for each proposal recovers the exact budgets, site choices and greedy path', async () => {
  const scores = new Map(meta.steps.flatMap((s) => s.trials.map((t) => [t.id, t.harmful] as const)))
  let portfolio: Portfolio = { plan: [], harmful: data.baseline, steps: [] }
  for (const [i, budget] of setup.budgets.value.entries()) {
    portfolio = await greedy(grid, portfolio, data.shortlist, budget, async (plan) => {
      validatePlan(inv, plan)
      assert(cost(grid, plan) <= budget + 0.01)
      const id = hash(plan)
      const harmful = scores.get(id)
      assert(harmful !== undefined, 'A proposed plan lacks a recorded full simulation')
      return { id, harmful }
    })
    const a = data.options[i]
    assert.deepEqual(portfolio.plan, a.plan)
    assert.equal(portfolio.harmful, a.harmful)
    assert.deepEqual(portfolio.steps, a.steps)
  }
  assert.deepEqual(portfolio.steps, meta.steps)
  assert.equal(meta.steps.length, setup.budgets.value[1] / setup.increment.value)
  for (const step of meta.steps) {
    assert.equal(step.trials.length, setup.trials.value)
    const best = Math.max(...step.trials.map((t) => t.perDollar))
    const winner = step.trials.find((t) => t.rule === step.winner)
    assert(winner && best > 0 && winner.perDollar === best)
    assert.equal(step.harmful, winner.harmful)
  }
})
