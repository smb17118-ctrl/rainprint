/** The screen is in metres from the NW corner. GeoJSON uses longitude and
 * latitude. DXF uses grid easting and northing. Neither implies a survey. */
import registration from '../../results/registration.json' with { type: 'json' }
import { csvRows } from './csv.ts'
import { surveyGroups } from './fieldwork.ts'
import type { Grid, Site } from './site.ts'
import { cellQuantity, totals, kinds, names, type Kind, type Plan } from './practices.ts'

const basis = (x: number) => [2 * (x - 0.5) * (x - 1), 4 * x * (1 - x), 2 * x * (x - 0.5)]
const rounded = (n: number, places = 6) => Number(n.toFixed(places))
export function coordinates(site: Site, x: number, y: number): [number, number] {
  if (site.crs !== registration.source || site.bounds.some((v, i) => v !== registration.bounds[i]))
    throw new Error('Unregistered extent')
  const a = basis(x / (site.nx * site.dx)),
    b = basis(y / (site.ny * site.dx))
  let lon = 0,
    lat = 0
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const [u, v] = registration.points[3 * j + i]
      const w = a[i] * b[j]
      lon += u * w
      lat += v * w
    }
  return [rounded(lon, 8), rounded(lat, 8)]
}
type Allowance = {
  cell: number
  block: number
  kind: Kind
  share: number
  quantity: number
  x: number
  y: number
}
export type Lot = Allowance & { surveyGroup: string; groupCells: number }
export function lots(grid: Grid, plan: Plan): Lot[] {
  const { nx, dx } = grid.site
  const units: Allowance[] = []
  for (const { kind, block, cells, share = 1 } of plan) {
    for (const cell of cells) {
      units.push({
        cell,
        block,
        kind,
        share,
        x: (cell % nx) * dx,
        y: Math.floor(cell / nx) * dx,
        quantity: cellQuantity(grid, kind, cell) * share,
      })
    }
  }
  return surveyGroups(
    grid,
    units.sort((a, b) => a.cell - b.cell),
  )
}
/** A stable short drawing reference, never used for data integrity. */
export function drawingID(items: Lot[]) {
  let sum = 2166136261
  for (const i of items) {
    const key = [i.cell, i.kind, i.block, i.share.toPrecision(12)].join('/') + ';'
    for (let j = 0; j < key.length; j++) sum = Math.imul(sum ^ key.charCodeAt(j), 16777619)
  }
  return 'RP-' + (sum >>> 0).toString(16).padStart(8, '0').toUpperCase()
}

const layer = (i: Lot) => 'RP_' + i.kind.toUpperCase() + (i.share < 1 ? '_PART' : '')
const unit = (k: Kind) => (k === 'sewer' ? 'm' : 'm2')
const bill = (kind: Kind, qty: number) => {
  const e = totals(kind, qty)
  return {
    unit: unit(kind),
    quantity: rounded(qty, 10),
    storage_m3: rounded(e.storage, 9),
    outlet_l_s: rounded(e.outlet * 1000, 9),
    drawdown_h: e.hours ? rounded(e.hours) : null,
    limit_h: e.hours ? e.limit : null,
    extra_trunk_m3_s: rounded(e.conveyance, 9),
    capital_low_usd: rounded(e.capital[0]),
    capital_mid_usd: rounded(e.capital[1]),
    capital_high_usd: rounded(e.capital[2]),
    annual_low_usd: rounded(e.maintenance[0]),
    annual_mid_usd: rounded(e.maintenance[1]),
    annual_high_usd: rounded(e.maintenance[2]),
  }
}
const caution = 'Preliminary screening. Planning-level, order of magnitude. Not for construction.'
export function planCSV(items: Lot[]) {
  const ref = drawingID(items)
  const groups = new Map<
    string,
    {
      block: number
      kind: Kind
      cells: number
      qty: number
      groups: Set<string>
      partial: number
      singles: number
    }
  >()
  for (const i of items) {
    const key = i.block + '-' + i.kind
    const prev = groups.get(key) ?? {
      block: i.block,
      kind: i.kind,
      cells: 0,
      qty: 0,
      groups: new Set<string>(),
      partial: 0,
      singles: 0,
    }
    prev.groups.add(i.surveyGroup)
    if (i.share < 1) prev.partial++
    if (i.groupCells === 1) prev.singles++
    prev.qty += i.quantity
    prev.cells++
    groups.set(key, prev)
  }
  const rows = Array.from(groups.values()).sort(
    (a, b) => a.block - b.block || kinds.indexOf(a.kind) - kinds.indexOf(b.kind),
  )
  if (!rows.length) throw new Error('Empty plan')
  const output = rows.map((r) => ({
    drawing: ref,
    block: r.block,
    practice: names[r.kind],
    cells: r.cells,
    survey_groups: r.groups.size,
    isolated_cells: r.singles,
    partial_cells: r.partial,
    ...bill(r.kind, r.qty),
    basis: caution,
  }))
  return csvRows(output)
}

const review: Record<Kind, string> = {
  green: 'Verify structural reserve, waterproofing, roof access, overflow and maintenance route.',
  blue: 'Verify roof load, emergency overflow, drain condition, access and outlet maintenance.',
  permeable: 'Confirm soil intake, groundwater, utility cover, drainage route and cleaning access.',
  garden: 'Confirm gutter inflow, curb grades, utilities, accessible clear width and planting care.',
  plaza: 'Confirm public access, grading, accessible routes, drawdown and emergency overflow.',
  tank: 'Check utilities, groundwater, structural loads, cover and inspection access.',
  sewer: 'Verify downstream capacity, inverts, connection approval and an actual alignment.',
}
/** One field row per survey group and practice. A roof may have more than
 * one practice. Its whole group count must not be added across those rows.
 * A centroid could fall outside the work. Index an actual member cell. */
export function siteCSV(site: Site, items: Lot[]) {
  const ref = drawingID(items)
  const map = new Map<string, Lot[]>()
  for (const item of items) {
    const key = item.surveyGroup + '/' + item.kind
    const bucket = map.get(key) ?? []
    bucket.push(item)
    map.set(key, bucket)
  }
  const groups = [...map.values()].map((g) => g.sort((a, b) => a.cell - b.cell))
  groups.sort(([a], [b]) =>
    a.surveyGroup < b.surveyGroup ? -1 : a.surveyGroup > b.surveyGroup ? 1 : a.cell - b.cell,
  )
  return csvRows(
    groups.map((group) => {
      const first = group[0]
      const x = first.x + site.dx / 2,
        y = first.y + site.dx / 2
      const [lon, lat] = coordinates(site, x, y)
      const blocks = [...new Set(group.map((i) => i.block))].sort((a, b) => a - b)
      const layers = [...new Set(group.map(layer))].sort()
      const n = group.reduce((sum, i) => sum + i.quantity, 0)
      return {
        drawing: ref,
        survey_group: first.surveyGroup,
        practice: names[first.kind],
        blocks: blocks.join(' | '),
        layers: layers.join(' | '),
        group_cells: first.groupCells,
        practice_cells: group.length,
        partial_cells: group.filter((i) => i.share < 1).length,
        reference_cell: first.cell,
        crs: site.crs,
        easting_m: rounded(site.bounds[0] + x, 3),
        northing_m: rounded(site.bounds[3] - y, 3),
        longitude: lon,
        latitude: lat,
        ...bill(first.kind, n),
        checks: review[first.kind],
        access_and_permission: '',
        maintenance_plan: '',
        review_status: '',
        field_notes: '',
        basis: caution,
      }
    }),
  )
}

// Southwest to southeast to northeast to northwest. This is positive
// (counterclockwise) in the exported map coordinate systems.
function corners({ x, y }: Lot, d: number) {
  return [
    [x, y + d],
    [x + d, y + d],
    [x + d, y],
    [x, y],
  ]
}
export function planGeoJSON(site: Site, items: Lot[]) {
  const ref = drawingID(items)
  return JSON.stringify({
    type: 'FeatureCollection',
    name: ref,
    description:
      caution +
      ' Each polygon is a model cell. Share scales quantity. Sewer cells indicate a capacity allowance only.',
    features: items.map((i) => {
      const outer = corners(i, site.dx).map(([x, y]) => coordinates(site, x, y))
      outer.push(outer[0])
      return {
        type: 'Feature',
        id: i.cell,
        properties: {
          drawing: ref,
          cell: i.cell,
          block: i.block,
          practice: names[i.kind],
          layer: layer(i),
          share: i.share,
          survey_group: i.surveyGroup,
          group_cells: i.groupCells,
          ...bill(i.kind, i.quantity),
        },
        geometry: { type: 'Polygon', coordinates: [outer] },
      }
    }),
  })
}

export const aci: Record<Kind, number> = {
  green: 92,
  blue: 151,
  permeable: 32,
  garden: 3,
  plaza: 210,
  tank: 132,
  sewer: 1,
}
/** AC1015 text drawing. Closed model-space cells on named practice layers.
 * A partial-cell allowance always has its own layer. */
export function planDXF(site: Site, items: Lot[]) {
  const lines: string[] = []
  const tag = (code: number, v: string | number) => {
    lines.push(String(code), String(v))
  }
  const section = (name: string) => {
    tag(0, 'SECTION')
    tag(2, name)
  }
  const end = () => tag(0, 'ENDSEC')
  const handle = (v: number) => v.toString(16).toUpperCase()
  const point = (x: number, y: number) => {
    tag(10, x)
    tag(20, y)
    tag(30, 0)
  }
  const used = new Map<string, number>([['0', 7]])
  for (const i of items) used.set(layer(i), aci[i.kind])
  const [w, , , n] = site.bounds
  const d = site.dx
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity
  for (const i of items) {
    left = Math.min(left, w + i.x)
    right = Math.max(right, w + i.x + d)
    bottom = Math.min(bottom, n - i.y - d)
    top = Math.max(top, n - i.y)
  }
  if (!Number.isFinite(left)) throw new Error('Empty plan')
  tag(999, 'Rainprint ' + drawingID(items) + ' / ' + site.crs + ' / metres / ' + caution)
  section('HEADER')
  tag(9, '$ACADVER')
  tag(1, 'AC1015')
  tag(9, '$INSUNITS')
  tag(70, 6)
  tag(9, '$MEASUREMENT')
  tag(70, 1)
  tag(9, '$LUNITS')
  tag(70, 2)
  tag(9, '$EXTMIN')
  point(left, bottom)
  tag(9, '$EXTMAX')
  point(right, top)
  tag(9, '$HANDSEED')
  tag(5, handle(256 + items.length))
  end()
  section('CLASSES')
  end()
  const entity = (type: string, id: number, owner: number) => {
    tag(0, type)
    tag(5, handle(id))
    tag(330, handle(owner))
  }
  const table = (type: string, id: number, count: number) => {
    tag(0, 'TABLE')
    tag(2, type)
    tag(5, handle(id))
    tag(330, 0)
    tag(100, 'AcDbSymbolTable')
    tag(70, count)
  }
  const record = (type: string, id: number, owner: number, marker: string) => {
    entity(type, id, owner)
    tag(100, 'AcDbSymbolTableRecord')
    tag(100, marker)
  }
  section('TABLES')
  table('LTYPE', 1, 3)
  for (const [j, name] of ['ByBlock', 'ByLayer', 'Continuous'].entries()) {
    record('LTYPE', 2 + j, 1, 'AcDbLinetypeTableRecord')
    tag(2, name)
    tag(70, 0)
    tag(3, '')
    tag(72, 65)
    tag(73, 0)
    tag(40, 0)
  }
  tag(0, 'ENDTAB')
  table('LAYER', 5, used.size)
  let next = 32
  for (const [name, color] of used) {
    record('LAYER', next++, 5, 'AcDbLayerTableRecord')
    tag(2, name)
    tag(70, 0)
    tag(62, color)
    tag(6, 'Continuous')
  }
  tag(0, 'ENDTAB')
  table('BLOCK_RECORD', 6, 2)
  const spaces = ['*Model_Space', '*Paper_Space']
  for (const [j, name] of spaces.entries()) {
    record('BLOCK_RECORD', 7 + j, 6, 'AcDbBlockTableRecord')
    tag(2, name)
  }
  tag(0, 'ENDTAB')
  end()
  section('BLOCKS')
  for (const [j, name] of spaces.entries()) {
    entity('BLOCK', 9 + 2 * j, 7 + j)
    tag(100, 'AcDbEntity')
    if (j) tag(67, 1)
    tag(8, 0)
    tag(100, 'AcDbBlockBegin')
    tag(2, name)
    tag(70, 0)
    point(0, 0)
    tag(3, name)
    tag(1, '')
    entity('ENDBLK', 10 + 2 * j, 7 + j)
    tag(100, 'AcDbEntity')
    if (j) tag(67, 1)
    tag(8, 0)
    tag(100, 'AcDbBlockEnd')
  }
  end()
  section('ENTITIES')
  for (const [index, i] of items.entries()) {
    tag(999, 'Cell ' + i.cell + ' / Block ' + i.block + ' / Share ' + i.share)
    entity('LWPOLYLINE', 256 + index, 7)
    tag(100, 'AcDbEntity')
    tag(8, layer(i))
    tag(100, 'AcDbPolyline')
    tag(90, 4)
    tag(70, 1)
    for (const [x, y] of corners(i, d)) {
      tag(10, w + x)
      tag(20, n - y)
    }
  }
  end()
  tag(0, 'EOF')
  return lines.join('\r\n') + '\r\n'
}
