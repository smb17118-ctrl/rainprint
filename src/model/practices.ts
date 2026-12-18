import P from './parameters.json' with { type: 'json' }
import type { Treatment } from './hydrology.ts'
import { Surface, type Grid, type Footprint } from './site.ts'
import type { Triple } from './impact.ts'

export type Kind = keyof typeof P.practice
export const kinds = Object.keys(P.practice) as Kind[]
export const nature: Kind[] = ['green', 'blue', 'permeable', 'garden', 'plaza']
export const grey: Kind[] = ['tank', 'sewer']
export const names: Record<Kind, string> = {
  green: 'Green roof',
  blue: 'Blue roof',
  permeable: 'Permeable pavement',
  garden: 'Curb rain garden',
  plaza: 'Cloudburst plaza',
  tank: 'Subsurface storage',
  sewer: 'Sewer upgrade',
}
export const context: Record<Kind, string> = {
  green: 'Plant a large roof to hold rain in a growing medium. Verify structure and waterproofing.',
  blue: 'Store rain above a large roof behind a controlled drain. Check loads and overflow.',
  permeable: 'Replace paving or a curb lane with a porous surface over stone. Test soil and utilities.',
  garden:
    'Capture gutter flows at an outer street edge. Check setbacks, clear walking width and utilities.',
  plaza:
    'Reserve a shallow depression on park or paved land. Check access, grades, drainage and safe overflow.',
  tank: 'Install buried storage under pavement or a street. Check groundwater, conflicts and excavation.',
  sewer:
    'Add trunk capacity along a street centerline. Assumes a free downstream connection within the same drainage pool.',
}
export type Group = { kind: Kind; block: number; cells: number[]; share?: number }
export type Plan = Group[]
const filter = P.siting
export const fullPipeFlow =
  (((Math.PI * filter.pipeDiameter.value ** 2) / 4) *
    (filter.pipeDiameter.value / 4) ** (2 / 3) *
    Math.sqrt(filter.pipeSlope.value)) /
  filter.pipeN.value
export const bit = (kind: Kind) => 1 << kinds.indexOf(kind)
const pair = (a: Kind, b: Kind) => bit(a) | bit(b)
export type Inventory = { grid: Grid; eligible: Uint8Array; options: Record<Kind, number> }

export function inventory(grid: Grid, footprints: Footprint[]): Inventory {
  const { site, ground, cover, building, length, inlets } = grid
  const { nx, ny, dx } = site
  const eligible = new Uint8Array(ground.length)
  const reserved = new Uint8Array(eligible.length)
  for (const [cell] of site.existing) reserved[cell] = 1
  const options = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<Kind, number>
  const cross = [-1, 1, -nx, nx]
  const roofs = pair('blue', 'green')
  for (let i = 0; i < eligible.length; i++) {
    const f = cover[i]
    if (i < nx || i >= nx * (ny - 1) || i % nx === 0 || i % nx === nx - 1 || reserved[i]) continue
    if (f === Surface.roof) {
      const b = footprints[building[i] - 1]
      if (b && b[0] & 1 && b[3] >= filter.minRoof.value) eligible[i] = roofs
      continue
    }
    if (f === Surface.yard || f === Surface.rail) continue
    const street = f === Surface.street
    if (street && length[i]) eligible[i] |= bit('sewer')
    if (inlets[i]) continue
    const west = ground[i - 1],
      east = ground[i + 1],
      north = ground[i - nx],
      south = ground[i + nx]
    const slope = (Math.hypot(east - west, south - north) * 0.001) / (dx * 2)
    const open = slope <= filter.surfaceSlope.value
    if (street || f === Surface.paved) {
      eligible[i] |= bit('tank')
      if (open && !length[i]) eligible[i] |= bit('permeable')
    }
    if (open && (f === Surface.park || f === Surface.paved)) eligible[i] |= bit('plaza')
    if (
      street &&
      open &&
      !length[i] &&
      cross.some((d) => cover[i + d] !== Surface.street) &&
      !cross.some((d) => building[i + d])
    ) {
      eligible[i] |= bit('garden')
    }
  }
  for (const kind of kinds) {
    const flag = bit(kind)
    for (let i = 0; i < eligible.length; i++) if (eligible[i] & flag) options[kind]++
  }
  return { grid, eligible, options }
}
export function validatePlan(inv: Inventory, plan: Plan) {
  const used = new Uint8Array(inv.eligible.length)
  for (const group of plan) {
    const { kind, cells, block, share = 1 } = group
    if (
      !kinds.includes(kind) ||
      !Number.isFinite(share) ||
      !(share > 0 && share <= 1) ||
      !cells.length ||
      !block
    )
      throw new Error('Invalid plan line')
    const flag = bit(kind)
    for (const c of cells) {
      if (
        !Number.isInteger(c) ||
        c < 0 ||
        c >= used.length ||
        !(inv.eligible[c] & flag) ||
        inv.grid.block[c] !== block
      )
        throw new Error('Ineligible ' + kind + ' at ' + c)
      if (used[c]) throw new Error('Overlapping interventions')
      used[c] = 1
    }
  }
  return used
}

export function cellQuantity(grid: Grid, kind: Kind, c: number) {
  return kind === 'sewer' ? grid.length[c] * 0.01 : grid.site.dx ** 2
}
export function quantity(grid: Grid, g: Group) {
  let total = 0
  for (const c of g.cells) total += cellQuantity(grid, g.kind, c)
  return total * (g.share ?? 1)
}
export function price(grid: Grid, g: Group) {
  return quantity(grid, g) * P.practice[g.kind].capital.value[1]
}
export function cost(grid: Grid, p: Plan) {
  return p.reduce((s, g) => s + price(grid, g), 0)
}
export function physicalEdits(grid: Grid, plan: Plan): Treatment[] {
  const changes: Treatment[] = []
  for (const line of plan) {
    const { kind, cells, share = 1 } = line
    const p = P.practice[kind]
    if (kind === 'sewer') {
      for (const c of cells) {
        const q = (share * cellQuantity(grid, kind, c) * fullPipeFlow) / filter.link.value
        changes.push({
          cells: [c],
          storage: 0,
          intake: P.cover.street.intake.value,
          release: 0,
          sewerMmH: (q * 3600000) / grid.site.dx ** 2,
        })
      }
    } else {
      const storage = share * p.storage.value
      changes.push({ cells, storage, intake: p.intake.value, release: storage / p.drawdown.value })
    }
  }
  return changes
}
export function totals(kind: Kind, q: number) {
  const p = P.practice[kind]
  const capital = p.capital.value.map((v) => v * q) as Triple
  const maintenance = capital.map((v, i) => (v * p.maintenance.value[i]) / 100) as Triple
  const storage = (p.storage.value * q) / 1000
  const targetHours = p.drawdown.value
  const outlet = storage ? storage / (targetHours * 3600) : 0
  const hours = outlet > 0 ? storage / outlet / 3600 : 0
  const conveyance = kind === 'sewer' ? (q * fullPipeFlow) / filter.link.value : 0
  const limit = p.drawdown.range[1]
  const meets = hours <= limit + 1e-10
  return { kind, quantity: q, capital, maintenance, storage, outlet, hours, limit, meets, conveyance }
}
export function estimate(grid: Grid, plan: Plan) {
  const tally = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<Kind, number>
  for (const g of plan) tally[g.kind] += quantity(grid, g)
  const lines = kinds.filter((k) => tally[k] > 0).map((k) => totals(k, tally[k]))
  const capital: Triple = [0, 0, 0],
    maintenance: Triple = [0, 0, 0]
  let storage = 0,
    conveyance = 0,
    outlet = 0
  for (const line of lines) {
    line.capital.forEach((v, i) => {
      capital[i] += v
      maintenance[i] += line.maintenance[i]
    })
    storage += line.storage
    conveyance += line.conveyance
    outlet += line.outlet
  }
  return {
    lines,
    capital,
    maintenance,
    storage,
    conveyance,
    outlet,
    vegetated: tally.green + tally.garden,
    permeable: tally.permeable,
    area: lines.reduce((s, v) => s + (v.kind === 'sewer' ? 0 : v.quantity), 0),
    blocks: new Set(plan.map((g) => g.block)).size,
  }
}
export type Estimate = ReturnType<typeof estimate>

/** Store full cells before any budget-limited fraction. Full groups have
 * one type and one tax block. A partial group is never mistaken for a
 * constructible alignment or a hydraulically independent subcell. */
export function fit(grid: Grid, g: Group, budget: number) {
  const selected: Plan = []
  if (!(budget > 0) || !g.cells.length) return selected
  if (price(grid, g) <= budget + 1e-6) return [g]
  let left = budget
  const cells: number[] = []
  for (const cell of g.cells) {
    const unit = cellQuantity(grid, g.kind, cell) * P.practice[g.kind].capital.value[1]
    const share = Math.min(g.share ?? 1, left / unit)
    if (share < 1 - 1e-10) {
      if (share > 1e-9) selected.push({ ...g, cells: [cell], share })
      break
    }
    cells.push(cell)
    left -= unit
    if (left < 1e-6) break
  }
  if (cells.length) selected.unshift({ ...g, cells })
  return selected
}

export function groupCells(grid: Grid, kind: Kind, selection: Iterable<number>): Plan {
  const bins = new Map<number, number[]>()
  for (const c of selection) {
    const id = grid.block[c]
    let list = bins.get(id)
    if (!list) bins.set(id, (list = []))
    list.push(c)
  }
  return [...bins].map(([block, cells]) => ({ kind, block, cells }))
}
