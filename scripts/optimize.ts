import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import {
  inventory,
  price,
  cost,
  estimate,
  physicalEdits,
  validatePlan,
  type Plan,
} from '../src/model/practices.ts'
import { prepare } from '../src/model/hydrology.ts'
import { simulate } from '../src/model/simulate.ts'
import { sum } from '../src/model/statistics.ts'
import {
  budgets,
  extend,
  rankings,
  shortlist,
  greedy,
  exhaustive,
  randomPlacer,
  type Solver,
  type Outcome,
  type Portfolio,
} from '../src/model/optimize.ts'
import {
  optionNames,
  keys,
  type Alternative,
  type Key,
  type PortfolioFile,
  type ComparisonSet,
} from '../src/model/portfolios.ts'
import { localSite, json, folder } from './local-site.ts'
import { atPeak, checksum, loadWeights } from './weight-fields.ts'
import { tagRoot, shipped } from './tag-experiment.ts'
import { saveJSON, observed } from './fit.ts'
import { trial, readExperiment } from './batch.ts'
import { nativeDriver } from './accelerator.ts'
import { featured } from '../src/data.ts'
import P from '../src/model/parameters.json' with { type: 'json' }

const setup = P.optimization
const factor = setup.factor.value
const caseDir = '.cache/planning/'
export const bundle = folder + 'plans.gz'
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const indexPath = 'results/optimizer.json'
const comparePath = 'results/placements.json'
export function readPlans(): PortfolioFile {
  const b = readFileSync(bundle)
  const meta = json<{ bundle: string }>(indexPath)
  if (checksum(b) !== meta.bundle) throw new Error('Stale plan data')
  return JSON.parse(gunzipSync(b).toString('utf8'))
}
function problem() {
  const { grid, footprints } = localSite()
  const inv = inventory(grid, footprints)
  const model = shipped()
  const storm = observed(featured)
  const base = trial(featured, 1, model)
  const original = readExperiment(base)
  const root = tagRoot(base)
  if (!existsSync(root + 'visited.bin'))
    console.log('Building field at full reference peak', atPeak(base))
  const weights = loadWeights(root)
  const signals = [weights.origin, weights.visited].map((a) => checksum(new Uint8Array(a.buffer)))
  const order = rankings(inv, weights)
  const spec = digest({
    event: storm.id,
    model,
    grid: json<{ processed: unknown }>('results/inputs.json').processed,
    clock: original.steps,
    signals,
    parameters: [P.practice, P.siting, setup],
    engine: 'l1-screen-v1',
  })
  const path = caseDir + spec + '/'
  mkdirSync(path, { recursive: true })
  const hooks = process.env.RAINPRINT_NATIVE === '1' ? nativeDriver(true) : {}
  const solve: Solver = async (plan) => {
    validatePlan(inv, plan)
    const id = digest(plan)
    const file = path + id + '.json'
    if (existsSync(file)) {
      const saved = json<Outcome & { spec: string }>(file)
      if (saved.id !== id || saved.spec !== spec || !Number.isFinite(saved.harmful))
        throw new Error('Stale design case')
      return { id, harmful: saved.harmful }
    }
    const mesh = prepare(grid, factor, model, physicalEdits(grid, plan), storm.id)
    const { run } = simulate(mesh, footprints, storm, hooks)
    assert(run.budget.relative < 1e-9 && run.budget.clip === 0 && Number.isFinite(run.kpi.harmful))
    const result = { id, harmful: run.kpi.harmful }
    saveJSON(file, {
      spec,
      ...result,
      plan,
      steps: run.steps,
      kpi: run.kpi,
      peak: run.peakMinute,
      budget: run.budget,
    })
    return result
  }
  return { spec, signals, model, grid, inv, order, solve, original }
}
export async function design() {
  const { grid, inv, solve, model, spec, order, signals, original } = problem()
  const base = await solve([])
  assert(base.harmful > 0)
  const dx = grid.site.dx * factor
  let portfolio: Portfolio = { plan: [], harmful: base.harmful, steps: [] }
  const options: Alternative[] = []
  const add = (id: Key, p: Portfolio) => {
    validatePlan(inv, p.plan)
    const e = estimate(grid, p.plan)
    options.push({
      id,
      label: optionNames[id],
      plan: p.plan,
      cost: e,
      harmful: p.harmful,
      steps: p.steps,
    })
    console.log(
      id,
      Math.round(e.capital[1]),
      'USD',
      e.storage,
      'm3',
      base.harmful - p.harmful,
      'avoided on screen',
    )
  }
  console.log('Screen baseline', dx, 'm', base.harmful)
  for (const [i, budget] of budgets.entries()) {
    const last = portfolio.steps.at(-1)
    if (!last || last.winner)
      portfolio = await greedy(
        grid,
        portfolio,
        order,
        budget,
        solve,
        () => true,
        (s, p) => {
          console.log(
            'Step',
            s.index,
            'chosen',
            s.winner,
            s.cost,
            'harmful',
            s.harmful,
            'groups',
            p.plan.length,
          )
          saveJSON(caseDir + 'path.json', p)
        },
      )
    assert(cost(grid, portfolio.plan) <= budget + 0.01)
    add(keys[i], portfolio)
  }
  const target = cost(grid, portfolio.plan)
  assert(target > 0, 'No beneficial block set. Report the failed screen and inspect the experiment.')
  const pipe = extend(grid, [], order.pipe, target)
  const comparison = await solve(pipe)
  assert(Math.abs(cost(grid, pipe) - target) < 0.01)
  add('grey', { plan: pipe, harmful: comparison.harmful, steps: [] })
  const summary: PortfolioFile = {
    storm: featured,
    dx,
    baseline: base.harmful,
    options,
    shortlist: shortlist(grid, order, budgets[1]),
  }
  const bytes = gzipSync(JSON.stringify(summary), { level: 9 })
  writeFileSync(bundle, bytes)
  saveJSON(indexPath, {
    spec,
    model,
    storm: featured,
    dx,
    tags: signals,
    referenceMinute: original.peakMinute,
    baseline: base.harmful,
    eligibleCells: inv.options,
    options: options.map(({ plan, steps, ...o }) => ({
      ...o,
      groups: plan.length,
      cells: sum(plan.map((g) => g.cells.length)),
      avoided: base.harmful - o.harmful,
      hash: digest(plan),
    })),
    steps: portfolio.steps,
    bundle: checksum(bytes),
    bytes: bytes.length,
  })
  console.log('Saved', bytes.length, 'bytes')
}
export async function controls() {
  const data = readPlans()
  const { grid, inv, solve, spec, order } = problem()
  const meta = json<{ spec: string }>(indexPath)
  assert.equal(meta.spec, spec)
  const base = await solve([])
  assert.equal(data.baseline, base.harmful)
  const target = data.options.find((p) => p.id === 'showcase')!
  const confirmed = await solve(target.plan)
  assert.equal(confirmed.harmful, target.harmful)
  const actual = base.harmful - target.harmful
  const next = randomPlacer(inv, target.plan)
  const samples = []
  for (let i = 0; i < setup.replicates.value; i++) {
    const plan = next()
    validatePlan(inv, plan)
    const total = cost(grid, plan)
    const amounts = estimate(grid, plan)
    for (let j = 0; j < 3; j++) assert(Math.abs(amounts.capital[j] - target.cost.capital[j]) < 0.01)
    const sim = await solve(plan)
    samples.push({ index: i + 1, cost: total, ...sim, avoided: base.harmful - sim.harmful })
    if ((i + 1) % 10 === 0) console.log('Placements', i + 1, '/', setup.replicates.value)
  }
  assert.equal(new Set(samples.map((s) => s.id)).size, samples.length)
  const values = samples.map((s) => s.avoided).sort((a, b) => a - b)
  const n = values.length
  const mean = sum(values) / n
  const median = (values[(n - 1) >> 1] + values[n >> 1]) / 2
  const small = await exhaustive(grid, order.all, base, solve)
  const result: ComparisonSet = {
    count: n,
    target: actual,
    mean,
    median,
    best: values[n - 1],
    worst: values[0],
    beaten: values.filter((v) => actual > v).length,
    ties: values.filter((v) => actual === v).length,
    meanImprovement: actual - mean,
    fraction: small.fraction,
  }
  saveJSON(comparePath, {
    spec,
    storm: data.storm,
    dx: data.dx,
    baseline: base.harmful,
    seed: setup.seed.value,
    portfolio: target.cost.capital[1],
    result,
    samples,
    small,
  })
  console.log(result, 'Feasible subsets', small.cases.length)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv.includes('--controls')) await design()
  if (!process.argv.includes('--design')) await controls()
}
