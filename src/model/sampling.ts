import type { Particles } from './particles.ts'

// The full grid has a uniform sample in each quartile of accumulated rain.
// Coarse preview grids use more tags in each larger area of support.
export const selectedBatches = (factor: number) => Math.min(32, 4 * factor * factor)

/** Stable counting sort. Group active tags by their *current* cell for the
 * memory hierarchy. This changes which random draw goes to which tag but
 * changes neither location nor weight. Both transport backends use it. */
export function localOrder(p: Particles) {
  const next = new Uint32Array(p.size)
  const sorted = new Uint32Array(p.active.length)
  return () => {
    const { count, active, positions } = p
    if (!count) return
    next.fill(0)
    for (let i = 0; i < count; i++) next[positions[active[i]]]++
    let start = 0
    for (let i = 0; i < next.length; i++) {
      const n = next[i]
      next[i] = start
      start += n
    }
    for (let i = 0; i < count; i++) sorted[next[positions[active[i]]]++] = active[i]
    active.set(sorted.subarray(0, count))
  }
}
