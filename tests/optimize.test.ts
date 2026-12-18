import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { localSite } from '../scripts/local-site.ts'
import {
  cost,
  estimate,
  inventory,
  groupCells,
  bit,
  validatePlan,
  type Plan,
} from '../src/model/practices.ts'
import {
  extend,
  exhaustive,
  randomPlacer,
  greedy,
  type Ranking,
  type Solver,
} from '../src/model/optimize.ts'
const { grid, footprints } = localSite()
const inv = inventory(grid, footprints)
const getGroups = (type: 'blue' | 'garden') =>
  groupCells(
    grid,
    type,
    inv.eligible.reduce<number[]>((a, v, i) => {
      if (v & bit(type)) a.push(i)
      return a
    }, []),
  )
const order = [...getGroups('blue'), ...getGroups('garden')]
const toId = (p: Plan) => p.map((g) => g.kind + g.block + g.cells.length).join('-')
test('Placement null model spends the exact practice and scenario budgets', () => {
  const a = extend(grid, [], order, 1200000)
  const b = extend(grid, a, getGroups('garden'), 2000000)
  assert(Math.abs(cost(grid, b) - 2e6) < 0.01)
  validatePlan(inv, b)
  assert.equal(estimate(grid, b).lines.length, 2)
  const next = randomPlacer(inv, b)
  const ids = new Set()
  for (let j = 0; j < 7; j++) {
    const random = next()
    validatePlan(inv, random)
    ids.add(toId(random))
    const target = estimate(grid, b)
    const x = estimate(grid, random)
    assert.equal(x.lines.length, target.lines.length)
    for (const [i, line] of x.lines.entries())
      assert(Math.abs(line.quantity - target.lines[i].quantity) < 1e-6)
    for (let i = 0; i < 3; i++) assert(Math.abs(target.capital[i] - x.capital[i]) < 0.01)
  }
  assert.equal(ids.size, 7)
  assert.equal(toId(randomPlacer(inv, b)()), [...ids][0])
})
test('Only positive, complete trials can advance the greedy path', async () => {
  const orders: Ranking = { all: order, on: order.slice().reverse(), past: [], pipe: [] }
  const start = { harmful: 10000, plan: [], steps: [] }
  // A unit-test objective for decision logic only. Published runs always
  // solve the full shallow-water equations for the specified site.
  const solves: string[] = []
  const solve: Solver = async (plan) => {
    const id = toId(plan)
    solves.push(id)
    return { harmful: 10000 - cost(grid, plan) * 0.001, id }
  }
  const p = await greedy(grid, start, orders, 1e6, solve)
  assert.equal(p.steps.length, 2)
  assert.equal(solves.length, 4)
  assert(p.steps.every((t) => t.trials.length === 2 && t.winner))
  assert(solves.includes(toId(p.plan)))
  const unchanged = await greedy(grid, start, orders, 1e6, async () => ({
    harmful: 10005,
    id: 'reject',
  }))
  assert.equal(unchanged.steps[0].winner, null)
  assert.equal(unchanged.plan.length, 0)
  const stopped = await greedy(grid, start, orders, 1e6, solve, () => false)
  assert.deepEqual(stopped, start)
})
test('All and only affordable subsets are counted in the small comparison', async () => {
  const options = order.map((g) => ({ ...g, cells: [g.cells[0]] }))
  const e = await exhaustive(grid, options, { id: '', harmful: 100 }, async (plan) => ({
    id: toId(plan),
    harmful: 100 - plan.length,
  }))
  assert.equal(e.options.length, 6)
  assert.equal(e.cases.length, 1 + 6 + 15 + 20)
  assert.equal(e.fraction, 1)
  assert.equal(e.optimum.gain, 3)
})
