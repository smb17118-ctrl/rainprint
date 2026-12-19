import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localSite } from '../scripts/local-site.ts'
import { readPlans } from '../scripts/optimize.ts'
import { fieldScope, surveyGroups } from '../src/model/fieldwork.ts'
import { drawingID, lots, planCSV, planGeoJSON } from '../src/model/deliverables.ts'
import type { Kind } from '../src/model/practices.ts'
import { keys } from '../src/model/portfolios.ts'
import fieldwork from '../results/fieldwork.json' with { type: 'json' }

const raster = { site: { nx: 5, ny: 5 }, building: new Uint16Array(25) }
raster.building[0] = raster.building[19] = 32
raster.building[1] = 33
const place = (cell: number, kind: Kind = 'garden', share = 1) => ({ cell, kind, share })
const picks = [
  place(0, 'blue'),
  place(1, 'blue'),
  place(19, 'green'),
  place(4),
  place(5),
  place(7),
  place(8),
  place(13, 'garden', 0.25),
  place(12, 'plaza'),
  place(17),
]

test('A footprint can span practice types. Ground patches join only at edges, with no wrap or diagonal links', () => {
  const marked = surveyGroups(raster, picks)
  assert.deepEqual(
    marked.map((m) => [m.surveyGroup, m.groupCells]),
    [
      ['roof-0', 2],
      ['roof-1', 1],
      ['roof-0', 2],
      ['garden-4', 1],
      ['garden-5', 1],
      ['garden-7', 3],
      ['garden-7', 3],
      ['garden-7', 3],
      ['plaza-12', 1],
      ['garden-17', 1],
    ],
  )
  assert.deepEqual(fieldScope(marked), {
    roofFootprints: 2,
    gardenPatches: 4,
    singleGardens: 3,
    largestGardenCells: 3,
    sewerPatches: 0,
    partialCells: 1,
  })
  assert.deepEqual(surveyGroups(raster, picks.toReversed()).reverse(), marked)
  const lines = [place(4, 'sewer'), place(9, 'sewer'), place(13, 'sewer')]
  assert.equal(fieldScope(surveyGroups(raster, lines)).sewerPatches, 2)
  assert(!('surveyGroup' in picks[0]))
  assert.deepEqual(fieldScope([]), {
    roofFootprints: 0,
    gardenPatches: 0,
    singleGardens: 0,
    largestGardenCells: 0,
    sewerPatches: 0,
    partialCells: 0,
  })
})

test('Reject duplicate or invalid cells and missing roof footprints', () => {
  for (const n of [-1, 0.5, 25, NaN]) assert.throws(() => surveyGroups(raster, [place(n)]), /cell/)
  assert.throws(() => surveyGroups(raster, [...picks, place(4, 'tank')]), /duplicate/)
  assert.throws(() => surveyGroups(raster, [place(7, 'green')]), /footprint/)
})

test('One group can touch two CSV rows without two site checks', () => {
  const units = surveyGroups(raster, [place(12), place(13, 'garden', 0.5)]).map((u, i) => ({
    ...u,
    x: i * 4,
    y: 0,
    block: i + 1,
    quantity: u.share * 16,
  }))
  const rows = planCSV(units)
    .trim()
    .split('\r\n')
    .map((s) => s.split(','))
  const sum = (key: string) =>
    rows.slice(1).reduce((s, row) => s + Number(row[rows[0].indexOf(key)]), 0)
  assert.equal(sum('survey_groups'), 2)
  assert.equal(sum('partial_cells'), 1)
  assert.equal(sum('isolated_cells'), 0)
  assert.equal(sum('quantity'), 24)
  assert.equal(fieldScope(units).gardenPatches, 1)
})

test('The design comparison and GeoJSON refer to the actual released cells in all three drawings', () => {
  const { grid } = localSite()
  const { options } = readPlans()
  const report = readFileSync('docs/DESIGN_RESULTS.md', 'utf8')
  assert.deepEqual(Object.keys(fieldwork).sort(), [...keys].sort())
  for (const { id, plan } of options) {
    const items = lots(grid, plan)
    const summary = fieldwork[id]
    assert.deepEqual(
      {
        ...fieldScope(items),
        drawing: drawingID(items),
        blocks: new Set(items.map((i) => i.block)).size,
        cells: items.length,
      },
      summary,
    )
    assert(report.includes(summary.drawing))
    const geo = JSON.parse(planGeoJSON(grid.site, items))
    assert.equal(geo.features.length, items.length)
    for (const [n, item] of items.entries()) {
      const f = geo.features[n].properties
      assert.equal(f.survey_group, item.surveyGroup)
      assert.equal(f.group_cells, item.groupCells)
      assert.equal(f.cell, item.cell)
    }
    const roofs = new Set(
      items.filter((i) => i.kind === 'green' || i.kind === 'blue').map((i) => grid.building[i.cell]),
    )
    assert.equal(roofs.size, summary.roofFootprints)
  }
})
