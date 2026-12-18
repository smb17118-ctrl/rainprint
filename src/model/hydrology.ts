import { Flow, openEdges, type LossModel } from './flow.ts'
import { Drainage } from './drainage.ts'
import type { Grid, Storm, Footprint } from './site.ts'
import { Surface } from './site.ts'
import P from './parameters.json' with { type: 'json' }

export const MM_H = 1 / 3_600_000
export const INCH = 0.0254
export const thresholds = P.thresholds.value.map((v) => v * INCH)
export type Candidate = { level: 'L0' | 'L1' | 'L2'; capacity: number; clog?: number; pipeMm?: number }
export const defaultCandidate: Candidate = { level: 'L0', capacity: P.defaultCapacity.value }
export type Treatment = {
  cells: number[]
  storage: number
  intake: number
  release: number
  roughness?: number
  sewerMmH?: number
}

export function designStorms(): Storm[] {
  return P.designStorms.value.map((v, i) => ({
    id: ['limited', 'moderate', 'extreme', 'ida'][i],
    start: '',
    kind: 'design',
    rain: Array(60).fill((v * 25.4) / 60),
    mm: v * 25.4,
    gauges: {},
    gaugeStation: null,
    gaugeRain: null,
    observations: [null, null, null, null],
  }))
}
export function coarseCell(fine: number, width: number, factor: number) {
  return Math.floor((fine % width) / factor) + Math.floor(fine / (width * factor)) * (width / factor)
}

export type Mesh = {
  grid: Grid
  factor: number
  nx: number
  ny: number
  dx: number
  z: Float64Array
  n: Float64Array
  cap: Float64Array
  intake: Float64Array
  release: Float64Array
  connected: Float64Array
  drains: Float64Array
  inlets: Uint16Array
  lookup: Uint32Array
  sensorCells: number[]
  openArea: Float64Array
  roads: Float64Array
  roof: Uint8Array
  candidate: Candidate
}

const materials = [
  P.cover.yard,
  P.cover.roof,
  P.cover.street,
  P.cover.paved,
  P.cover.park,
  P.cover.rail,
]

/** Aggregate the complete domain. No clipping to a convenient test tile.
 * Each fine cell contributes area, capture rates, road length and public inlets.
 * A cell containing a mapped street retains its low channel when coarsened. */
export function prepare(
  grid: Grid,
  factor = 1,
  candidate: Candidate = defaultCandidate,
  treatments: Treatment[] = [],
  date = '9999-12-31',
): Mesh {
  const { site, ground, cover } = grid
  if (!(factor >= 1 && Number.isInteger(factor)) || site.nx % factor || site.ny % factor)
    throw new Error('Invalid grid factor')
  const nx = site.nx / factor,
    ny = site.ny / factor,
    dx = site.dx * factor,
    count = nx * ny,
    portion = 1 / (factor * factor)
  const field = () => new Float64Array(count)
  const z = field(),
    n = field(),
    cap = field(),
    intake = field(),
    release = field(),
    connected = field(),
    drains = field()
  const inlets = new Uint16Array(count),
    lookup = new Uint32Array(ground.length)
  const roof = new Uint8Array(count),
    roofFraction = field(),
    openArea = field(),
    roads = field()
  const gutter = field().fill(Infinity)
  const interventions = new Map<number, Treatment>()
  for (const edit of treatments) for (const cell of edit.cells) interventions.set(cell, edit)
  const mapped = new Map<number, { storage: number; intake: number; release: number }>()
  for (const [f, type, area, installed] of site.existing) {
    if (!area || installed > date) continue
    const e = P.existing,
      ratio = area / site.dx ** 2
    const storage = (type.includes('Roof') ? e.roof.value : e.storage.value) * ratio
    const prev = mapped.get(f)
    mapped.set(f, {
      storage: storage + (prev?.storage ?? 0),
      intake: e.intake.value * ratio + (prev?.intake ?? 0),
      release: storage / e.drainHours.value + (prev?.release ?? 0),
    })
  }
  for (let f = 0; f < ground.length; f++) {
    const c = (lookup[f] = coarseCell(f, site.nx, factor))
    const type = cover[f],
      land = materials[type],
      e = mapped.get(f),
      t = interventions.get(f)
    const sealed = type === Surface.roof || type === Surface.street || type === Surface.paved
    const level = ground[f] * 0.001
    z[c] += level * portion
    n[c] += (t?.roughness ?? land.n.value) * portion
    cap[c] += ((land.capacity.value + (e?.storage ?? 0) + (t?.storage ?? 0)) * portion) / 1000
    const rate = t?.intake ?? e?.intake ?? land.intake.value
    // When a coarse pixel contains both soil and hardscape, use finite soil
    // intake plus rapid depression filling, not an unbounded infiltration sink.
    intake[c] += (factor > 1 ? Math.min(rate, P.coarseIntake.value) : rate) * MM_H * portion
    release[c] += (land.percolation.value + (e?.release ?? 0) + (t?.release ?? 0)) * MM_H * portion
    if (sealed) connected[c] += portion
    drains[c] +=
      ((candidate.level === 'L0' && sealed ? candidate.capacity : 0) + (t?.sewerMmH ?? 0)) *
      MM_H *
      portion
    inlets[c] += grid.inlets[f]
    if (type === Surface.roof) roofFraction[c] += portion
    else openArea[c] += site.dx ** 2
    if (type === Surface.street) gutter[c] = Math.min(level, gutter[c])
    roads[c] += grid.length[f] * 0.01
  }
  for (let i = 0; i < count; i++) {
    if (gutter[i] < Infinity) z[i] = gutter[i]
    else if (roofFraction[i] >= 0.5 && inlets[i] === 0) {
      z[i] += P.hydraulicRoofHeight.value
      roof[i] = 1
    }
  }
  return {
    grid,
    factor,
    nx,
    ny,
    dx,
    z,
    n,
    cap,
    intake,
    release,
    connected,
    drains,
    inlets,
    lookup,
    sensorCells: site.sensors.map((s) => lookup[s.cell]),
    openArea,
    roads,
    roof,
    candidate,
  }
}

export interface LossObserver {
  remove(cell: number, before: number, soil: number, sewer: number): void
}

export class Buckets implements LossModel {
  mesh: Mesh
  drainage: Drainage | null
  direct: Float64Array
  water: Float64Array
  infiltrated = 0
  percolated = 0
  sewer = 0
  observer?: LossObserver
  constructor(mesh: Mesh) {
    this.mesh = mesh
    this.water = new Float64Array(mesh.nx * mesh.ny)
    if (mesh.candidate.level === 'L2') throw new Error('Surcharge storage unavailable')
    this.drainage = mesh.candidate.level === 'L1' ? new Drainage(mesh) : null
    this.direct = this.drainage ? new Float64Array(this.water.length) : mesh.drains
  }
  remove(flow: Flow, dt: number) {
    const { h, hu, hv, size, dx } = flow
    const { cap, intake, release } = this.mesh
    const drains = this.direct
    const { water, observer } = this
    let infiltrated = 0,
      percolated = 0,
      sewer = 0
    for (let k = 0; k < size; k++) {
      const out = Math.min(water[k], release[k] * dt)
      water[k] -= out
      percolated += out
      const prev = h[k]
      if (prev === 0) continue
      const take = Math.min(prev, Math.max(0, cap[k] - water[k]), intake[k] * dt)
      water[k] += take
      const capture = Math.min(prev - take, drains[k] * dt)
      if (take + capture > 0) {
        const left = prev - take - capture
        h[k] = left
        hu[k] *= left / prev
        hv[k] *= left / prev
        observer?.remove(k, prev, take, capture)
        infiltrated += take
        sewer += capture
      }
    }
    this.infiltrated += infiltrated * dx * dx
    this.percolated += percolated * dx * dx
    this.sewer += sewer * dx * dx
    if (this.drainage) this.sewer += this.drainage.remove(flow, dt, observer)
  }
}

export function flowFor(mesh: Mesh) {
  const flow = new Flow(mesh.nx, mesh.ny, mesh.dx, openEdges)
  flow.z.set(mesh.z)
  flow.n.set(mesh.n)
  const losses = new Buckets(mesh)
  flow.losses = losses
  return { flow, losses }
}

export function readSensors(mesh: Mesh, h: ArrayLike<number>) {
  return mesh.sensorCells.map((k, i) => Math.max(0, h[k] - INCH * mesh.grid.site.sensors[i].offsetIn))
}

export type ExposureIndex = {
  building: Uint16Array
  cells: Uint32Array
  perimeter: Uint8Array
  footprints: Footprint[]
}
export function exposureIndex(mesh: Mesh, footprints: Footprint[]): ExposureIndex {
  const { grid, lookup } = mesh
  const { building, site } = grid
  const ids: number[] = [],
    cells: number[] = []
  const perimeter = new Uint8Array(mesh.nx * mesh.ny)
  for (let f = 0; f < building.length; f++) {
    if (!building[f]) continue
    const id = building[f]
    for (const delta of [-site.nx, site.nx, -1, 1]) {
      const k = f + delta
      if (
        k < 0 ||
        k >= building.length ||
        building[k] ||
        (Math.abs(delta) === 1 && Math.floor(f / site.nx) !== Math.floor(k / site.nx))
      )
        continue
      ids.push(id)
      cells.push(lookup[k])
      if (footprints[id - 1][0] & 1) perimeter[lookup[k]] = 1
    }
  }
  return { building: Uint16Array.from(ids), cells: Uint32Array.from(cells), perimeter, footprints }
}
