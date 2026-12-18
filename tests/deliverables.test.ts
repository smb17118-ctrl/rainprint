import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localSite } from '../scripts/local-site.ts'
import {
  coordinates,
  drawingID,
  lots,
  planCSV,
  planDXF,
  planGeoJSON,
} from '../src/model/deliverables.ts'
import { bit, inventory, kinds, validatePlan, estimate, type Plan } from '../src/model/practices.ts'
import controls from '../results/registration.json' with { type: 'json' }

const { grid, footprints } = localSite()
const { site } = grid
const inv = inventory(grid, footprints)
const used = new Set<number>()
const selected: Plan = kinds.flatMap((kind, k) => {
  const groups: Plan = []
  for (const share of [1, 0.35]) {
    const target = Math.round((grid.block.length * (k + 1)) / (kinds.length + 1))
    const c = inv.eligible.findIndex((f, i) => i >= target && !!(bit(kind) & f) && !used.has(i))
    assert(c > 0)
    used.add(c)
    groups.push({ kind, block: grid.block[c], cells: [c], share })
  }
  return groups
})
validatePlan(inv, selected)
const items = lots(grid, selected)
const costs = estimate(grid, selected)
const reference = drawingID(items)

test('Coordinate controls cover the grid, corner and sensor checks bound the inverse error', () => {
  assert.equal(controls.vertices, (site.nx + 1) * (site.ny + 1))
  assert(controls.maxRoundTripM < 0.002)
  const d = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 85000, (a[1] - b[1]) * 111300)
  for (const [i, p] of site.lonLatCorners.entries()) {
    assert(
      d(coordinates(site, (i % 2) * site.nx * site.dx, Math.floor(i / 2) * site.ny * site.dx), p) <
        0.002,
    )
  }
  for (const s of site.sensors) assert(d(coordinates(site, s.x, s.y), [s.lon, s.lat]) < 0.015)
  assert.throws(() => coordinates({ ...site, crs: 'EPSG:4326' }, 0, 0))
})

test('GeoJSON polygons are closed counterclockwise and priced by quantity including partial cells', () => {
  const files = JSON.parse(planGeoJSON(site, items))
  assert.equal(files.name, reference)
  assert.equal(files.features.length, items.length)
  let total = 0
  for (const f of files.features) {
    const ring: number[][] = f.geometry.coordinates[0]
    assert.equal(f.geometry.type, 'Polygon')
    assert.equal(ring.length, 5)
    assert.deepEqual(ring[0], ring[4])
    let area = 0
    for (let i = 0; i < 4; i++) area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    assert(area > 0)
    assert(f.properties.quantity > 0)
    assert.equal(f.properties.layer.endsWith('_PART'), f.properties.share < 1)
    total += f.properties.capital_mid_usd
  }
  assert(Math.abs(total - costs.capital[1]) < 0.01)
  assert.equal(drawingID(lots(grid, selected.slice().reverse())), reference)
  assert.notEqual(drawingID(items.slice(1)), reference)
})

test('CAD polylines close on metre edges and match cell layers and offsets', () => {
  const text = planDXF(site, items)
  assert(text.includes(reference))
  const fields = text.trim().split('\r\n')
  assert.equal(fields.length % 2, 0)
  const values = fields.filter((_, i) => i % 2 === 1)
  assert.equal(values.at(-1), 'EOF')
  assert.equal(values[values.indexOf('$INSUNITS') + 1], '6')
  const handles = values.filter((v, i) => fields[i * 2] === '5')
  assert.equal(handles.length, new Set(handles).size)
  const start = values.indexOf('ENTITIES')
  const vertices = values.flatMap((v, i) => (i > start && v === 'LWPOLYLINE' ? [i] : []))
  assert.equal(vertices.length, items.length)
  for (const [k, i] of vertices.entries()) {
    const item = items[k]
    const get = (code: number) =>
      values.slice(i, i + 16).filter((v, j) => Number(fields[(i + j) * 2]) === code)
    assert.equal(get(70)[0], '1')
    assert.equal(get(90)[0], '4')
    assert(get(8)[0].startsWith('RP_' + item.kind.toUpperCase()))
    const x = site.bounds[0] + item.x,
      y = site.bounds[3] - item.y
    assert.deepEqual(get(10).map(Number), [x, x + site.dx, x + site.dx, x])
    assert.deepEqual(get(20).map(Number), [y - site.dx, y - site.dx, y, y])
  }
})

test('Quantity schedule reconciles all capital and annual cost bounds with the priced plan', () => {
  const [head, ...data] = planCSV(items).trim().split('\r\n')
  const columns = head.split(',')
  const sum = (field: string) =>
    data.map((s) => +s.split(',')[columns.indexOf(field)]).reduce((a, b) => a + b, 0)
  for (const [i, label] of ['low', 'mid', 'high'].entries()) {
    assert(Math.abs(sum('capital_' + label + '_usd') - costs.capital[i]) < 0.01)
    assert(Math.abs(sum('annual_' + label + '_usd') - costs.maintenance[i]) < 0.01)
  }
  assert(Math.abs(sum('storage_m3') - costs.storage) < 0.0001)
  assert(Math.abs(sum('extra_trunk_m3_s') - costs.conveyance) < 0.0001)
  assert.equal(sum('cells'), items.length)
  assert(data.every((s) => s.includes(reference) && s.includes('Not for construction.')))
  assert.throws(() => planCSV([]))
  assert.throws(() => planDXF(site, []))
})
