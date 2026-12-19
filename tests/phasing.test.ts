import test from 'node:test'
import assert from 'node:assert/strict'
import { phaseEffect } from '../src/model/budget-rows.ts'
import type { Suite } from '../src/model/summary.ts'
import { readPlans } from '../scripts/optimize.ts'
import { json } from '../scripts/local-site.ts'
import { featured } from '../src/data.ts'
import { INCH } from '../src/model/hydrology.ts'

const suite = json<Suite>('results/suite.json')
test('Expansion keeps every practice, block, cell and funded share from the starter', () => {
  const { options } = readPlans()
  const cells = (id: string) =>
    new Map(
      options
        .find((p) => p.id === id)!
        .plan.flatMap((g) =>
          g.cells.map((c) => [[g.kind, g.block, c].join('/'), g.share ?? 1] as const),
        ),
    )
  const first = cells('starter')
  const complete = cells('showcase')
  assert(first.size > 0 && first.size < complete.size)
  for (const [id, share] of first) assert((complete.get(id) ?? 0) >= share, id)
})

test('First and additional exposure changes reconcile to the independently simulated total', () => {
  const values = phaseEffect(suite, featured)!
  assert(values && values.share != null)
  const lookup = (name: string, plan: string) =>
    suite.models.find((r) => r.storm === name && r.plan === plan)!
  const shot = lookup(featured, 'starter')
  const may = json<{ may: Record<string, number> }>('results/interface.json').may
  assert.equal(may.starter, shot.kpi.harmful)
  assert.equal(may.starterSensorIn, shot.deepest[0] / INCH)
  assert.equal(may.starterGain, values.first)
  assert.equal(may.starterPercent, 100 * values.share)
  for (const id of suite.stormIds) {
    const v = phaseEffect(suite, id)
    if (!v) {
      assert(!lookup(id, 'starter') || !lookup(id, 'showcase'))
      continue
    }
    const before = lookup(id, 'base').kpi.harmful
    const after = lookup(id, 'showcase').kpi.harmful
    assert.equal(v.first, before - lookup(id, 'starter').kpi.harmful)
    assert.equal(v.added, lookup(id, 'starter').kpi.harmful - after)
    assert(Math.abs(v.first + v.added - (before - after)) < 1e-9)
  }
})
test('No percentage for a zero denominator, reversal or adverse increment', () => {
  const scenarios = structuredClone(suite)
  const set = (start: number, finish: number) => {
    for (const m of scenarios.models.filter((m) => m.storm === featured)) {
      m.kpi.harmful = m.plan === 'base' ? 10 : m.plan === 'starter' ? start : finish
    }
    return phaseEffect(scenarios, featured)!
  }
  assert.deepEqual(set(9, 8), { first: 1, added: 1, total: 2, share: 0.5 })
  assert.equal(set(9, 10).share, null)
  assert.equal(set(9, 11).share, null)
  assert.equal(set(5, 8).share, null)
  assert.equal(set(11, 7).share, null)
  assert.throws(() => set(NaN, 7), /Invalid/)
  scenarios.models.find((m) => m.storm === featured && m.plan === 'starter')!.dx *= 2
  assert.throws(() => phaseEffect(scenarios, featured), /grid/)
  assert.equal(phaseEffect(suite, 'unknown'), undefined)
})
