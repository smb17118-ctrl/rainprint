import { advanceSeed } from './particles.ts'
import {
  cost,
  cellQuantity,
  bit,
  fit,
  price,
  nature,
  type Inventory,
  type Kind,
  type Plan,
  type Group,
  estimate,
} from './practices.ts'
import type { Grid } from './site.ts'
import P from './parameters.json' with { type: 'json' }

export type Weights = { origin: Float64Array; visited: Float64Array }
export type Rule = 'all' | 'on' | 'past' | 'pipe'
export const rules: Rule[] = ['all', 'on', 'past']
export type Ranking = Record<Rule, Plan>
const setup = P.optimization
export const budgets = setup.budgets.value
function eligibleGroups(inv: Inventory, type: Kind) {
  const choices = new Map<number, number[]>()
  const key = bit(type)
  for (let i = 0; i < inv.eligible.length; i++) {
    if (!(inv.eligible[i] & key)) continue
    const block = inv.grid.block[i]
    let list = choices.get(block)
    if (!list) choices.set(block, (list = []))
    list.push(i)
  }
  return choices
}

/** Rank placements in the unchanged storm. These proxy scores are only
 * for shortlisting. The objective comes from solving every proposal. */
export function rank(inv: Inventory, weights: Weights, rule: Rule): Plan {
  const { grid } = inv
  const { origin, visited } = weights
  if (visited.length !== grid.ground.length || origin.length !== visited.length)
    throw new Error('Weight dimensions')
  const choices = rule === 'pipe' ? ['sewer' as const] : nature
  const rows: { group: Group; score: number }[] = []
  for (const kind of choices) {
    const cap = P.practice[kind].storage.value * 0.001 * grid.site.dx ** 2
    const signal = (c: number) => {
      const opportunity =
        rule === 'on' ? origin[c] : rule === 'past' ? Math.max(0, visited[c] - origin[c]) : visited[c]
      return kind === 'sewer' ? opportunity : Math.min(opportunity, cap)
    }
    const perUnit = (c: number) => signal(c) / cellQuantity(grid, kind, c)
    for (const [block, cells] of eligibleGroups(inv, kind)) {
      const group = { kind, block, cells }
      const amount = cells.reduce((s, c) => s + signal(c), 0)
      if (!amount) continue
      cells.sort((a, b) => perUnit(b) - perUnit(a) || a - b)
      rows.push({ group, score: amount / price(grid, group) })
    }
  }
  return rows
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.group.block - b.group.block ||
        choices.indexOf(a.group.kind) - choices.indexOf(b.group.kind),
    )
    .map((r) => r.group)
}

export function rankings(inv: Inventory, weights: Weights): Ranking {
  return {
    all: rank(inv, weights, 'all'),
    on: rank(inv, weights, 'on'),
    past: rank(inv, weights, 'past'),
    pipe: rank(inv, weights, 'pipe'),
  }
}

export function extend(grid: Grid, accepted: Plan, order: Plan, limit: number): Plan {
  const used = new Uint8Array(grid.ground.length)
  const plan = accepted.slice()
  for (const g of plan) for (const c of g.cells) used[c] = 1
  let left = limit - cost(grid, plan)
  for (const g of order) {
    if (left < 0.00001) break
    const cells = g.cells.filter((c) => !used[c])
    if (!cells.length) continue
    const additions = fit(grid, { ...g, cells }, left)
    for (const group of additions) {
      for (const c of group.cells) used[c] = 1
      plan.push(group)
      left -= price(grid, group)
    }
  }
  return plan
}

/** Keep just enough of each ranking for a complete live proposal plus a
 * second budget of headroom when previously selected surfaces overlap. */
export function shortlist(grid: Grid, orders: Ranking, limit: number) {
  const partial: Ranking = { all: [], on: [], past: [], pipe: [] }
  for (const rule of rules) {
    let money = 0
    for (const g of orders[rule]) {
      partial[rule].push(g)
      money += price(grid, g)
      if (money >= 2 * limit) break
    }
  }
  return partial
}

export type StepTrial = {
  rule: Rule
  amount: number
  harmful: number
  gain: number
  perDollar: number
  id: string
}
export type Step = {
  index: number
  cost: number
  harmful: number
  trials: StepTrial[]
  winner: Rule | null
}
export type Portfolio = { plan: Plan; harmful: number; steps: Step[] }
export type Outcome = { id: string; harmful: number }
export type Solver = (plan: Plan) => Promise<Outcome>

export async function greedy(
  grid: Grid,
  start: Portfolio,
  orders: Ranking,
  limit: number,
  solve: Solver,
  continueSearch = () => true,
  notify?: (step: Step, portfolio: Portfolio) => void,
) {
  let current: Portfolio = { ...start, steps: start.steps.slice() }
  while (continueSearch()) {
    const spent = cost(grid, current.plan)
    const next = Math.min(limit, spent + setup.increment.value)
    if (next - spent < 0.00001) break
    let best: { plan: Plan; trial: StepTrial } | undefined
    const trials: StepTrial[] = []
    for (const rule of rules.slice(0, setup.trials.value)) {
      if (!continueSearch()) break
      const plan = extend(grid, current.plan, orders[rule], next)
      const amount = cost(grid, plan)
      if (amount <= spent + 0.00001) continue
      const { id, harmful } = await solve(plan)
      // A live run may be cancelled at a solve boundary. Never accept a
      // package based on a partial hydrograph.
      if (!Number.isFinite(harmful) || harmful < 0) throw new Error('Invalid objective')
      const gain = current.harmful - harmful
      const trial = { id, rule, amount, harmful, gain, perDollar: gain / (amount - spent) }
      trials.push(trial)
      if (trial.perDollar > 0 && (!best || trial.perDollar > best.trial.perDollar))
        best = { trial, plan }
    }
    const step: Step = {
      index: current.steps.length + 1,
      cost: best?.trial.amount ?? spent,
      harmful: best?.trial.harmful ?? current.harmful,
      trials,
      winner: best?.trial.rule ?? null,
    }
    current = {
      plan: best?.plan ?? current.plan,
      harmful: step.harmful,
      steps: [...current.steps, step],
    }
    notify?.(step, current)
    if (!best) break
  }
  return current
}

export function randomPlacer(inv: Inventory, target: Plan, seed = setup.seed.value) {
  const { grid } = inv
  const groups = estimate(grid, target)
    .lines.map((line) => {
      const kind = line.kind
      return {
        kind,
        budget: line.capital[1],
        blocks: [...eligibleGroups(inv, kind)].map(([block, cells]) => ({ kind, block, cells })),
      }
    })
    .sort((a, b) => inv.options[a.kind] - inv.options[b.kind])
  let state = seed
  const shuffle = <T>(values: T[]) => {
    const a = values.slice()
    for (let i = a.length - 1; i > 0; i--) {
      state = advanceSeed(state)
      const j = Math.floor((state / 4294967296) * (i + 1))
      const old = a[i]
      a[i] = a[j]
      a[j] = old
    }
    return a
  }
  return () => {
    let plan: Plan = []
    for (const { blocks, budget } of groups) {
      const before = cost(grid, plan)
      const order = shuffle(blocks)
      let left = budget
      const used = new Uint8Array(grid.ground.length)
      for (const g of plan) for (const c of g.cells) used[c] = 1
      for (const g of order) {
        if (left < 0.00001) break
        const cells = shuffle(g.cells.filter((c) => !used[c]))
        if (!cells.length) continue
        const additions = fit(grid, { ...g, cells }, left)
        for (const part of additions) left -= price(grid, part)
        plan.push(...additions)
      }
      if (Math.abs(cost(grid, plan) - before - budget) > 0.01)
        throw new Error('Cannot match practice budget')
    }
    return plan
  }
}
export async function exhaustive(grid: Grid, order: Plan, base: Outcome, solve: Solver) {
  const options: Plan = [],
    seen = new Set<number>()
  for (const g of order) {
    if (seen.has(g.block)) continue
    options.push(g)
    seen.add(g.block)
    if (options.length === setup.subset.value) break
  }
  if (options.length !== setup.subset.value) throw new Error('Not enough independent blocks')
  const budget = cost(grid, options) / 2
  const cases: { mask: number; cost: number; harmful: number; gain: number; id: string }[] = []
  for (let mask = 0; mask < 1 << options.length; mask++) {
    const selected = options.filter((_, i) => mask & (1 << i))
    const amount = cost(grid, selected)
    if (amount > budget + 0.001) continue
    const result = mask === 0 ? base : await solve(selected)
    cases.push({ mask, cost: amount, ...result, gain: base.harmful - result.harmful })
  }
  const optimum = cases.reduce((a, b) => (a.gain > b.gain ? a : b))
  const path = [0]
  let current = cases[0]
  for (;;) {
    let best = current,
      score = 0
    for (let i = 0; i < options.length; i++) {
      const line = cases.find((s) => s.mask === (current.mask | (1 << i)))
      if (!line || line === current) continue
      const addition = (line.gain - current.gain) / (line.cost - current.cost)
      if (addition > score) {
        best = line
        score = addition
      }
    }
    if (best === current) break
    current = best
    path.push(current.mask)
  }
  return {
    budget,
    options: options.map((g) => ({
      kind: g.kind,
      block: g.block,
      cells: g.cells.length,
      amount: price(grid, g),
    })),
    cases,
    path,
    greedy: current,
    optimum,
    fraction: optimum.gain > 0 ? current.gain / optimum.gain : null,
  }
}
