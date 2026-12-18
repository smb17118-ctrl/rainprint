import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { localSite } from '../scripts/local-site.ts'
import {
  kinds,
  inventory,
  bit,
  estimate,
  validatePlan,
  physicalEdits,
  fit,
  price,
  fullPipeFlow,
  type Group,
  groupCells,
} from '../src/model/practices.ts'
import { prepare, flowFor } from '../src/model/hydrology.ts'
import { sum } from '../src/model/statistics.ts'
import P from '../src/model/parameters.json' with { type: 'json' }
import { Surface } from '../src/model/site.ts'

const { grid, footprints } = localSite()
const inv = inventory(grid, footprints)
const cutoff = 1e-8
const first = kinds.map((kind) => {
  const c = inv.eligible.findIndex((v) => Boolean(v & bit(kind)))
  const line: Group = { kind, cells: [c], block: grid.block[c] }
  return line
})
test('Every practice has eligible cells, excluding existing works and incompatible surfaces', () => {
  assert.equal(kinds.length, 7)
  for (const k of kinds) assert(inv.options[k] > 0, k)
  for (const [i] of grid.site.existing) assert.equal(inv.eligible[i], 0)
  for (let i = 0; i < inv.eligible.length; i++) {
    const flags = inv.eligible[i],
      s = grid.cover[i]
    if (flags & (bit('green') | bit('blue')))
      assert(s === Surface.roof && footprints[grid.building[i] - 1][3] >= P.siting.minRoof.value)
    if (flags & bit('garden')) assert(s === Surface.street && !grid.length[i] && !grid.inlets[i])
    if (flags & bit('sewer')) assert(grid.length[i] > 0 && s === Surface.street)
    if (s === Surface.rail) assert.equal(flags, 0)
  }
  assert.throws(() => validatePlan(inv, [first[0], first[0]]), /Overlapping/)
  assert.throws(() => validatePlan(inv, [{ ...first[0], kind: 'sewer' }]), /Ineligible/)
  assert.throws(() => validatePlan(inv, [{ ...first[0], share: NaN }]), /Invalid/)
  console.log('Eligible Hollis cells', inv.options)
})
test('Sizing and costing use the same area or length as the hydraulic edit', () => {
  for (const part of first) {
    validatePlan(inv, [part])
    const detail = estimate(grid, [part])
    assert(detail.lines[0].meets)
    assert(detail.capital[1] === price(grid, part))
    assert(detail.capital[0] < detail.capital[1] && detail.capital[1] < detail.capital[2])
    assert(detail.maintenance[0] > 0 && detail.maintenance[0] < detail.maintenance[2])
    const treatment = physicalEdits(grid, [part])[0]
    assert(Math.abs(detail.storage - treatment.storage * grid.site.dx ** 2 * 0.001) < cutoff)
    assert(Math.abs(detail.outlet - (treatment.release * grid.site.dx ** 2) / 3600000) < cutoff)
    const max = price(grid, part) * 0.26
    const subset = fit(grid, part, max)
    validatePlan(inv, subset)
    const partial = estimate(grid, subset)
    assert(Math.abs(partial.capital[1] - max) < cutoff)
    assert(Math.abs(detail.conveyance * 0.26 - partial.conveyance) < cutoff)
    assert(Math.abs(detail.storage * 0.26 - partial.storage) < cutoff)
  }
})
test('A sewer treatment raises only pooled capacity at L1', () => {
  const plan = groupCells(grid, 'sewer', [first[kinds.indexOf('sewer')].cells[0]])
  const edits = physicalEdits(grid, plan)
  const c = { level: 'L1' as const, capacity: 44.45, clog: 0.75 }
  const a = prepare(grid, 8, c)
  const b = prepare(grid, 8, c, edits)
  assert.deepEqual(a.cap, b.cap)
  assert.deepEqual(a.inlets, b.inlets)
  assert.deepEqual(a.intake, b.intake)
  assert(fullPipeFlow > 0)
  const limit = (m: typeof a) => sum(flowFor(m).losses.drainage!.caps) * m.dx ** 2
  assert(Math.abs(limit(b) - limit(a) - estimate(grid, plan).conveyance) < cutoff)
})
