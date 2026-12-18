import type { Flow, FluxObserver } from './flow.ts'
import type { LossObserver } from './hydrology.ts'

export const fate = { storage: -1, sewer: -2, edge: -3, waiting: -4 } as const
export const seed0 = 0x9e3779b9
const unit = 1 / 4294967296
export function advanceSeed(s: number) {
  s ^= s << 13
  s ^= s >>> 17
  return (s ^ (s << 5)) >>> 0
}

/**
 * One particle of each stratum starts in each rain cell. Immutable origin
 * is the particle ID modulo the number of cells. Positions are cell IDs
 * or absorbing fates. A compact active list omits unreleased and lost tags.
 */
export class Particles implements FluxObserver, LossObserver {
  size: number
  batches: number
  volume: number
  seed: number
  positions: Int32Array
  active: Uint32Array
  count = 0
  released = 0
  soil: Float64Array
  sewer: Float64Array
  dirty = false
  constructor(size: number, batches: number, rainVolume: number, seed = seed0) {
    if (
      !Number.isInteger(size) ||
      !Number.isInteger(batches) ||
      size < 1 ||
      batches < 1 ||
      !(rainVolume > 0) ||
      !(seed >>> 0)
    )
      throw new Error('Invalid tagging design')
    this.size = size
    this.batches = batches
    this.volume = rainVolume / (size * batches)
    this.seed = seed >>> 0
    this.positions = new Int32Array(size * batches).fill(fate.waiting)
    this.active = new Uint32Array(size * batches)
    this.soil = new Float64Array(size)
    this.sewer = new Float64Array(size)
  }
  release(id: number) {
    if (this.positions[id] !== fate.waiting) throw new Error('Duplicate or invalid release')
    this.active[this.count++] = id
    this.positions[id] = id % this.size
    this.released++
  }
  releaseBatch() {
    if (this.released % this.size !== 0) throw new Error('Partial batch')
    const first = this.released
    for (let c = 0; c < this.size; c++) this.release(first + c)
  }
  // The solver can report several sequential withdrawals. They are disjoint
  // shares of the pre-loss column, with no movement between withdrawals.
  remove(c: number, _before: number, soil: number, sewer: number) {
    this.soil[c] += soil
    this.sewer[c] += sewer
    this.dirty = true
  }
  transport(flow: Flow, dt: number) {
    this.move(flow.nx, flow.h, flow.fx.mass, flow.fy.mass, dt / flow.dx)
    if (this.dirty) {
      this.soil.fill(0)
      this.sewer.fill(0)
      this.dirty = false
    }
  }
  move(nx: number, h: Float64Array, fx: Float64Array, fy: Float64Array, scale: number) {
    const { positions, active, count, size, soil, sewer, dirty } = this
    let seed = this.seed,
      kept = 0
    // One uniform draw partitions storage, sewer, four outgoing faces and
    // staying. Compare sampled depths directly to avoid division in dry cells.
    for (let j = 0; j < count; j++) {
      const id = active[j],
        c = positions[id]
      const a = dirty ? soil[c] : 0,
        b = dirty ? sewer[c] : 0
      seed = advanceSeed(seed)
      let u = seed * unit * (h[c] + a + b)
      let next = c
      if (u < a) next = fate.storage
      else if ((u -= a) < b) next = fate.sewer
      else {
        u -= b
        const y = (c / nx) | 0,
          i = c + y
        const west = Math.max(0, -fx[i]) * scale
        if (u < west) next = c === y * nx ? fate.edge : c - 1
        else if ((u -= west) < Math.max(0, fx[i + 1]) * scale)
          next = c + 1 === (y + 1) * nx ? fate.edge : c + 1
        else if ((u -= Math.max(0, fx[i + 1]) * scale) < Math.max(0, -fy[c]) * scale)
          next = c < nx ? fate.edge : c - nx
        else if ((u -= Math.max(0, -fy[c]) * scale) < Math.max(0, fy[c + nx]) * scale)
          next = c + nx >= size ? fate.edge : c + nx
      }
      positions[id] = next
      if (next >= 0) active[kept++] = id
    }
    this.seed = seed
    this.count = kept
  }
}

/** Stratify release time by cumulative rain, not by elapsed time. A random
 * permutation staggers the releases of the individual cells within a
 * stratum. Each release represents the same rain volume, including roof rain.
 */
export function stormTags(size: number, dx: number, batches: number, totalMm: number, seed = seed0) {
  const tags = new Particles(size, batches, totalMm * 0.001 * dx * dx * size, seed)
  const order = Uint32Array.from({ length: size }, (_, c) => c)
  let s = advanceSeed(seed ^ 0xa5a5a5a5) || 1
  const rand = () => (s = advanceSeed(s)) * unit
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1))
    const tmp = order[k]
    order[k] = order[j]
    order[j] = tmp
  }
  const offset = Array.from({ length: batches }, () => Math.floor(rand() * size))
  const phase = rand()
  const particles = batches * size
  let cumulative = 0
  function supply(depth: number) {
    if (!Number.isFinite(depth) || depth < 0) throw new Error('Invalid rain')
    if (!depth) return
    cumulative += depth
    const stop = Math.min(particles, Math.floor(((cumulative * 1000) / totalMm) * particles + phase))
    while (tags.released < stop) {
      const seq = tags.released,
        batch = (seq / size) | 0
      tags.release(batch * size + order[(seq + offset[batch]) % size])
    }
  }
  return { tags, supply }
}
