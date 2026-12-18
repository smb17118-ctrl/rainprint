import P from './parameters.json' with { type: 'json' }
import type { Flow } from './flow.ts'
import type { Grid } from './site.ts'
import type { Mesh, LossObserver } from './hydrology.ts'

type Catchments = { labels: Uint16Array; nx: number; ny: number; factor: number; sags: number[] }
const cached = new WeakMap<Grid, Catchments>()

function neighbors(nx: number, ny: number) {
  const offsets = [-nx - 1, -nx, -nx + 1, -1, 1, nx - 1, nx, nx + 1]
  return (cell: number, visit: (other: number, invDistance: number) => void) => {
    const x = cell % nx
    for (let i = 0; i < 8; i++) {
      const q = cell + offsets[i]
      if (q < 0 || q >= nx * ny || Math.abs((q % nx) - x) > 1) continue
      visit(q, i === 0 || i === 2 || i === 5 || i === 7 ? Math.SQRT1_2 : 1)
    }
  }
}

/** Priority flood treating the domain boundary and optional sag cells as
 * open. The parent records the first discovered path across a flat. */
function flood(z: Float64Array, nx: number, ny: number, seeds: number[]) {
  const n = nx * ny,
    filled = z.slice(),
    heap = new Int32Array(n),
    order = new Int32Array(n)
  const parent = new Int32Array(n).fill(-1)
  const labels = new Uint16Array(n)
  const adjacent = neighbors(nx, ny)
  let size = 0,
    index = 0
  const less = (a: number, b: number) => (filled[a] === filled[b] ? a < b : filled[a] < filled[b])
  function push(k: number) {
    let i = size++
    while (i) {
      const p = (i - 1) >> 1
      if (!less(k, heap[p])) break
      heap[i] = heap[p]
      i = p
    }
    heap[i] = k
  }
  function outlet(k: number, id: number) {
    parent[k] = k
    labels[k] = id
    push(k)
  }
  for (let x = 0; x < nx; x++) {
    outlet(x, 0)
    outlet((ny - 1) * nx + x, 1)
  }
  for (let y = 1; y < ny - 1; y++) {
    outlet(y * nx, 2)
    outlet(y * nx + nx - 1, 3)
  }
  seeds.forEach((k, i) => outlet(k, i + 4))
  while (size > 0) {
    const k = heap[0],
      tail = heap[--size]
    let j = 0
    while (2 * j + 1 < size) {
      let child = 2 * j + 1
      if (child + 1 < size && less(heap[child + 1], heap[child])) child++
      if (!less(heap[child], tail)) break
      heap[j] = heap[child]
      j = child
    }
    heap[j] = tail
    order[index++] = k
    adjacent(k, (q) => {
      if (parent[q] !== -1) return
      filled[q] = Math.max(z[q], filled[k])
      parent[q] = k
      push(q)
    })
  }
  if (index !== n) throw new Error('Incomplete flood order')
  for (const k of order) {
    if (k === parent[k]) continue
    let best = 0,
      next = parent[k]
    adjacent(k, (q, scale) => {
      const grad = (filled[k] - filled[q]) * scale
      if (grad > best) {
        next = q
        best = grad
      }
    })
    labels[k] = labels[next]
  }
  return { filled, labels }
}

export function catchments(grid: Grid): Catchments {
  const previous = cached.get(grid)
  if (previous) return previous
  const { site, ground } = grid
  const ratio = P.search.factor.value
  const factor =
    site.nx % ratio || site.ny % ratio || site.nx < 3 * ratio || site.ny < 3 * ratio ? 1 : ratio
  const nx = site.nx / factor,
    ny = site.ny / factor
  if (nx < 3 || ny < 3) throw new Error('Invalid catchment mesh')
  const z = new Float64Array(nx * ny)
  for (let k = 0; k < ground.length; k++) {
    const p = Math.floor((k % site.nx) / factor) + Math.floor(k / (site.nx * factor)) * nx
    z[p] += (ground[k] * 0.001) / (factor * factor)
  }
  const { filled } = flood(z, nx, ny, [])
  const adjacent = neighbors(nx, ny),
    queue = new Int32Array(nx * ny)
  const eligible = new Uint8Array(nx * ny)
  for (let i = 0; i < eligible.length; i++) eligible[i] = +(filled[i] - z[i] >= P.search.sagDepth.value)
  const sags: number[] = []
  for (let k = 0; k < eligible.length; k++) {
    if (!eligible[k]) continue
    eligible[k] = 0
    queue[0] = k
    let low = k,
      count = 1
    for (let i = 0; i < count; i++) {
      const c = queue[i]
      if (z[c] < z[low]) low = c
      adjacent(c, (q) => {
        if (eligible[q]) {
          eligible[q] = 0
          queue[count++] = q
        }
      })
    }
    if (count * (site.dx * factor) ** 2 >= P.search.sagArea.value) sags.push(low)
  }
  const { labels } = flood(z, nx, ny, sags)
  const pools = { labels, nx, ny, factor, sags }
  cached.set(grid, pools)
  return pools
}

const grate = P.inlet
export const perimeter = grate.length.value + 2 * grate.width.value
export const opening = grate.length.value * grate.width.value * grate.opening.value
export const weir = grate.cw.value * Math.sqrt(2 * P.gravity.value) * perimeter
export const orifice = grate.co.value * Math.sqrt(2 * P.gravity.value) * opening
/** HEC-22 equations 7.14 and 7.15. Use the limiting flow at transition. */
export function rating(h: number, clog: number) {
  return h <= 0 ? 0 : Math.sqrt(h) * Math.min(weir * h, orifice) * (1 - clog)
}

export class Drainage {
  readonly cells: Uint32Array
  readonly pool: Uint16Array
  readonly caps: Float64Array
  readonly demand: Float64Array
  readonly scales: Float64Array
  readonly requests: Float64Array
  readonly count: Uint16Array
  readonly total: Float64Array
  readonly inverseArea: number
  readonly clog: number
  readonly group: Uint16Array
  maxUse = 0
  capSteps = 0
  constructor(mesh: Mesh) {
    const { candidate, grid, dx, connected, drains, inlets, nx, factor } = mesh
    const basins = catchments(grid)
    const n = 4 + basins.sags.length
    this.inverseArea = 1 / (dx * dx)
    this.clog = candidate.clog ?? 0.5
    if (this.clog < 0 || this.clog > 1 || candidate.capacity < 0) throw new Error('Invalid drainage')
    this.caps = new Float64Array(n)
    this.demand = new Float64Array(n)
    this.scales = new Float64Array(n)
    this.total = new Float64Array(n)
    const cells: number[] = [],
      pool: number[] = [],
      count: number[] = []
    this.group = new Uint16Array(inlets.length)
    for (let c = 0; c < inlets.length; c++) {
      const i = Math.floor((((c % nx) + 0.5) * factor) / basins.factor)
      const j = Math.floor(((Math.floor(c / nx) + 0.5) * factor) / basins.factor)
      const id = basins.labels[i + j * basins.nx]
      this.group[c] = id
      // Caps are depth-equivalent per second, in units of a simulation cell.
      this.caps[id] += (connected[c] * candidate.capacity) / 3600000 + drains[c]
      if (inlets[c]) {
        cells.push(c)
        pool.push(id)
        count.push(inlets[c])
      }
    }
    this.cells = Uint32Array.from(cells)
    this.pool = Uint16Array.from(pool)
    this.count = Uint16Array.from(count)
    this.requests = new Float64Array(cells.length)
  }
  remove(flow: Flow, dt: number, observer?: LossObserver) {
    const { h, hu, hv } = flow
    const { cells, pool, count, demand, caps, scales, requests, clog, inverseArea, total } = this
    demand.fill(0)
    for (let j = 0; j < cells.length; j++) {
      const depth = h[cells[j]]
      const d = depth > 0 ? Math.min(depth, rating(depth, clog) * count[j] * dt * inverseArea) : 0
      requests[j] = d
      demand[pool[j]] += d
    }
    let active = false
    for (let p = 0; p < caps.length; p++) {
      const limit = caps[p] * dt
      if (demand[p] > limit) active = true
      scales[p] = demand[p] > limit ? limit / demand[p] : 1
      if (limit > 0) this.maxUse = Math.max(this.maxUse, (demand[p] * scales[p]) / limit)
      total[p] += (demand[p] * scales[p]) / inverseArea
    }
    if (active) this.capSteps++
    let captured = 0
    for (let j = 0; j < cells.length; j++) {
      const c = cells[j],
        d = requests[j] * scales[pool[j]]
      if (d <= 0) continue
      const prev = h[c],
        scale = 1 - d / prev
      h[c] -= d
      hu[c] *= scale
      hv[c] *= scale
      observer?.remove(c, prev, 0, d)
      captured += d
    }
    return captured / inverseArea
  }
}
