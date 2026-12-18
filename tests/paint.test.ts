import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { Drawing } from '../src/model/paint.ts'
import { bit, inventory, validatePlan, estimate, kinds } from '../src/model/practices.ts'
import { centerOf } from '../src/view/map.ts'
import { localSite } from '../scripts/local-site.ts'
const { grid, footprints } = localSite()
const inv = inventory(grid, footprints)
test('Painting, replacing, erasing and undoing respect the mask and unique quantities', () => {
  const overlay = new Uint8Array(grid.ground.length)
  const d = new Drawing(inv)
  for (const k of kinds) {
    d.brush = k
    d.render(overlay)
    const c = inv.eligible.findIndex((v) => Boolean(v & bit(k)))
    const a = centerOf(grid, c)
    d.move(a, overlay)
    d.move({ x: a.x + 16, y: a.y + 32 }, overlay)
    d.finish()
    assert(d.length > 0 && d.undoable)
    validatePlan(inv, d.plan())
    const first = estimate(grid, d.plan())
    assert(first.capital[1] > 0)
    d.brush = 'erase'
    d.move(a, overlay)
    d.finish()
    assert(estimate(grid, d.plan()).capital[1] < first.capital[1])
    d.undo()
    assert.deepEqual(estimate(grid, d.plan()), first)
    d.clear()
    assert.equal(d.length, 0)
    d.undo()
    assert.deepEqual(estimate(grid, d.plan()), first)
    d.undo()
  }
  assert(!d.length && !d.undoable)
})
