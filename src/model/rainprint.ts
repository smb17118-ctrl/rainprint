import { Surface, type Grid } from './site.ts'
import type { Mesh } from './hydrology.ts'
import type { Run } from './simulate.ts'
import { fate, advanceSeed } from './particles.ts'

export const covers = ['Roofs', 'Streets & paving', 'Pervious & rail'] as const
export const fates = ['Surface', 'Soil & storage', 'Sewer', 'Off map'] as const
export const sourceClass = (s: number) =>
  s === Surface.roof ? 0 : s === Surface.street || s === Surface.paved ? 1 : 2

/** Source assignment is exact on the reference mesh. On aggregated grids,
 * each tag samples one of the constituent rain cells using its own seed.
 * Aggregation cannot resolve a flow path within the larger receiving cell. */
export function rainCell(mesh: Mesh, id: number) {
  const n = mesh.nx * mesh.ny
  const coarse = id % n
  if (mesh.factor === 1) return coarse
  const k = mesh.factor
  const rand = advanceSeed(Math.imul(id + 1, 0x45d9f3b)) >>> 0
  const f = Math.floor((rand / 4294967296) * k * k)
  return (
    (coarse % mesh.nx) * k +
    (f % k) +
    (Math.floor(coarse / mesh.nx) * k + Math.floor(f / k)) * mesh.grid.site.nx
  )
}
export function blankSources() {
  return [0, 0, 0]
}
export type BlockRow = { block: number; area: number; amount: number; byCover: number[] }
export function blockAreas(grid: Grid) {
  const blocks = new Map<number, BlockRow>()
  const cellArea = grid.site.dx ** 2
  for (const block of grid.block) {
    let entry = blocks.get(block)
    if (!entry) {
      entry = { block, area: 0, amount: 0, byCover: blankSources() }
      blocks.set(block, entry)
    }
    entry.area += cellArea
  }
  return blocks
}
export type CurvePoint = { area: number; amount: number }
export function concentration(rows: BlockRow[]) {
  const sorted = rows.slice().sort((a, b) => b.amount / b.area - a.amount / a.area || a.block - b.block)
  const area = sorted.reduce((s, r) => s + r.area, 0)
  const amount = sorted.reduce((s, r) => s + r.amount, 0)
  const curve: CurvePoint[] = [{ area: 0, amount: 0 }]
  let x = 0,
    y = 0
  for (const r of sorted) {
    x += r.area
    y += r.amount
    curve.push({ area: x / area, amount: amount ? y / amount : 0 })
  }
  const half = curve.find((p) => p.amount >= 0.5) ?? null
  return { curve, half, area, amount }
}
export function harmfulSources(mesh: Mesh, positions: Int32Array, mask: Uint8Array, unit: number) {
  const n = mesh.nx * mesh.ny
  if (mask.length !== n || positions.length % n !== 0) throw new Error('Mismatched tag grid')
  const area = mesh.dx ** 2
  const { grid } = mesh
  const blocks = blockAreas(grid)
  const pass: number[] = []
  const byCover = blankSources()
  for (let p = 0; p < positions.length; p++) {
    const c = positions[p]
    if (c < 0 || !mask[c] || mesh.openArea[c] === 0) continue
    const from = rainCell(mesh, p)
    const block = blocks.get(grid.block[from])!
    const kind = sourceClass(grid.cover[from])
    const weight = unit * (mesh.openArea[c] / area)
    block.amount += weight
    block.byCover[kind] += weight
    byCover[kind] += weight
    pass.push(p)
  }
  const contributions = [...blocks.values()].sort((a, b) => b.amount - a.amount || a.block - b.block)
  const { area: fullArea, amount, half } = concentration(contributions)
  return {
    pass,
    footprint: {
      total: amount,
      contributors: pass.length,
      byCover,
      fullArea,
      half,
      blocks: contributions,
    },
  }
}
export function sourceToFate(mesh: Mesh, positions: Int32Array, volume: number, run: Run) {
  const matrix = covers.map(() => Array<number>(fates.length).fill(0))
  const measured = [
    run.budget.surface,
    run.budget.storedBelow + run.budget.soil,
    run.budget.sewer,
    run.budget.outflow,
  ]
  const totals = [0, 0, 0, 0]
  for (let p = 0; p < positions.length; p++) {
    const c = positions[p]
    if (c === fate.waiting || c < fate.edge || c >= mesh.nx * mesh.ny)
      throw new Error('Invalid final fate')
    const k = c < 0 ? -c : 0
    const origin = rainCell(mesh, p)
    matrix[sourceClass(mesh.grid.cover[origin])][k]++
    totals[k]++
  }
  const differences = totals.map((n, i) => (n * volume - measured[i]) / run.budget.rain)
  return {
    matrix: matrix.map((row) => row.map((n) => n * volume)),
    totals: totals.map((n) => n * volume),
    reference: measured,
    fractions: differences,
    largestFraction: Math.max(...differences.map(Math.abs)),
  }
}
export function rainprint(
  mesh: Mesh,
  run: Run,
  peak: Int32Array,
  mask: Uint8Array,
  final: Int32Array,
  unit: number,
) {
  const { pass, footprint } = harmfulSources(mesh, peak, mask, unit)
  const ledger = sourceToFate(mesh, final, unit, run)
  const reference = run.kpi.harmful
  const relative = reference ? (footprint.total - reference) / reference : null
  const summary = {
    storm: run.storm,
    dx: mesh.dx,
    minute: run.peakMinute,
    tags: final.length,
    unit,
    reference,
    relative,
    footprint,
    ledger,
  }
  return { summary, pass }
}
export type Rainprint = ReturnType<typeof rainprint>['summary'] & {
  census?: import('./tracks.ts').SpotCensus[]
}
