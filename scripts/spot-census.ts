/** Recount all model tags in a fixed query circle. This pass uses the raw
 * one-minute states, independently of path thinning and delta encoding. */
import assert from 'node:assert/strict'
import type { Mesh } from '../src/model/hydrology.ts'
import { blankSources, sourceClass, rainCell } from '../src/model/rainprint.ts'
import type { SpotCensus, TraceQuery } from '../src/model/tracks.ts'

export function census(mesh: Mesh, state: Int32Array, q: TraceQuery): SpotCensus {
  const { nx, ny, dx, grid } = mesh
  const { target, radius, minute } = q
  assert(q.dx === dx && state.length > 0 && state.length % (nx * ny) === 0)
  const byCover = blankSources()
  const originCounts = new Map<number, number>()
  const distance: number[] = []
  for (let p = 0; p < state.length; p++) {
    const c = state[p]
    if (c < 0) continue
    if (c >= nx * ny) throw Error('Tag beyond mesh')
    const ex = ((c % nx) + 0.5) * dx - target.x
    if (Math.abs(ex) > radius) continue
    const ey = (Math.floor(c / nx) + 0.5) * dx - target.y
    if (ex * ex + ey * ey > radius * radius) continue
    const source = rainCell(mesh, p)
    const block = grid.block[source]
    byCover[sourceClass(grid.cover[source])]++
    originCounts.set(block, (originCounts.get(block) ?? 0) + 1)
    const x = ((source % grid.site.nx) + 0.5) * grid.site.dx
    const y = (Math.floor(source / grid.site.nx) + 0.5) * grid.site.dx
    distance.push(Math.hypot(x - target.x, y - target.y))
  }
  const samples = distance.length
  const blocks = [...originCounts]
    .map(([block, count]) => ({ block, count }))
    .sort((a, b) => b.count - a.count || a.block - b.block)
  distance.sort((a, b) => a - b)
  const median = samples ? (distance[(samples - 1) >> 1] + distance[samples >> 1]) / 2 : null
  assert(q.samples <= samples)
  assert(q.byCover.every((n, k) => n <= byCover[k]))
  assert(q.blocks.every(({ block, count }) => count <= (originCounts.get(block) ?? 0)))
  return { target: { x: target.x, y: target.y }, radius, minute, samples, byCover, blocks, median }
}
