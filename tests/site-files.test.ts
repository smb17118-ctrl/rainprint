import assert from 'node:assert/strict'
import test from 'node:test'
import { csvField, csvRows } from '../src/model/csv.ts'
import { localSite } from '../scripts/local-site.ts'
import { readPlans } from '../scripts/optimize.ts'
import { drawingID, lots, siteCSV, coordinates } from '../src/model/deliverables.ts'
import { names, bit, inventory, type Plan } from '../src/model/practices.ts'

test('Quoted CSV fields, blank cells and column order survive export', () => {
  assert.equal(csvField(null), '')
  assert.equal(csvField('a"b, x'), '"a""b, x"')
  assert.equal(csvField('a\nb'), '"a\nb"')
  assert.equal(
    csvRows([
      { a: 0, b: null },
      { b: 1, a: -2 },
    ]),
    'a,b\r\n0,\r\n-2,1\r\n',
  )
  assert.throws(() => csvRows([{ x: 1 }, { y: 2 }]), /Mismatched/)
  assert.throws(() => csvField(NaN))
})
const { grid, footprints } = localSite()
const site = grid.site
const inventoryMap = inventory(grid, footprints)
function parse(text: string) {
  const lines = text.trimEnd().split('\r\n')
  const names = lines.shift()!.split(',')
  return lines.map((line) => {
    const cells = [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map((m) =>
      m[1].replace(/^"|"$/g, '').replaceAll('""', '"'),
    )
    assert.equal(cells.length, names.length)
    return Object.fromEntries(names.map((name, i) => [name, cells[i]]))
  })
}

function inspect(plan: Plan) {
  const list = lots(grid, plan)
  const table = parse(siteCSV(site, list))
  const unique = new Set<string>()
  const used = new Set<number>()
  for (const row of table) {
    const key = row.survey_group + '/' + row.practice
    assert(!unique.has(key))
    unique.add(key)
    assert.equal(row.drawing, drawingID(list))
    const group = list.filter((l) => l.surveyGroup === row.survey_group)
    const work = group.filter((l) => names[l.kind] === row.practice)
    assert.equal(Number(row.group_cells), group.length)
    assert.equal(Number(row.practice_cells), work.length)
    for (const item of work) {
      assert(!used.has(item.cell))
      used.add(item.cell)
    }
    const first = work[0]
    assert.equal(first.cell, Number(row.reference_cell))
    assert.equal(first.cell, Math.min(...work.map((w) => w.cell)))
    const x = first.x + site.dx / 2,
      y = first.y + site.dx / 2
    assert.equal(Number(row.easting_m), site.bounds[0] + x)
    assert.equal(Number(row.northing_m), site.bounds[3] - y)
    assert.deepEqual([Number(row.longitude), Number(row.latitude)], coordinates(site, x, y))
    assert.deepEqual(
      row.blocks.split(' | ').map(Number),
      [...new Set(work.map((w) => w.block))].sort((a, b) => a - b),
    )
    assert.equal(Number(row.partial_cells), work.filter((w) => w.share < 1).length)
    assert(Math.abs(Number(row.quantity) - work.reduce((a, b) => a + b.quantity, 0)) < 1e-7)
    assert(row.checks.length > 10)
    for (const field of ['access_and_permission', 'maintenance_plan', 'review_status', 'field_notes'])
      assert.equal(row[field], '')
  }
  assert.equal(used.size, list.length)
  return table
}
for (const option of readPlans().options)
  test('Field register reconciles ' + option.id + ' to every cell and all cost estimates', () => {
    const rows = inspect(option.plan)
    for (const [i, c] of ['low', 'mid', 'high'].entries()) {
      const sum = (col: string) => rows.reduce((n, r) => n + Number(r[col]), 0)
      assert(Math.abs(sum('capital_' + c + '_usd') - option.cost.capital[i]) < 0.001)
      assert(Math.abs(sum('annual_' + c + '_usd') - option.cost.maintenance[i]) < 0.001)
    }
  })
test('Multiple practices on one roof stay priced separately under the same review group', () => {
  const required = bit('green') | bit('blue')
  const roofs = new Map<number, number>()
  const plan: Plan = []
  for (const [c, mask] of inventoryMap.eligible.entries()) {
    if ((mask & required) !== required || !grid.building[c]) continue
    const prior = roofs.get(grid.building[c])
    if (prior === undefined) {
      roofs.set(grid.building[c], c)
      continue
    }
    plan.push(
      { kind: 'green', block: grid.block[prior], cells: [prior] },
      { kind: 'blue', block: grid.block[c], cells: [c], share: 0.4 },
    )
    break
  }
  assert.equal(plan.length, 2)
  const table = inspect(plan)
  assert.equal(table.length, 2)
  assert.equal(table[0].survey_group, table[1].survey_group)
  assert.notEqual(table[0].practice, table[1].practice)
  assert.throws(() => siteCSV(site, []))
})
