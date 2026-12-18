import { thresholds, type Mesh, type ExposureIndex } from './hydrology.ts'

export function frameMetrics(mesh: Mesh, idx: ExposureIndex, h: ArrayLike<number>) {
  let area = 0,
    street = 0,
    harmful = 0,
    volume = 0
  const { openArea, roads, dx } = mesh
  for (let c = 0; c < h.length; c++) {
    const depth = h[c]
    volume += depth
    if (depth >= thresholds[0]) area += openArea[c]
    if (depth >= thresholds[1]) {
      street += roads[c]
      if (idx.perimeter[c]) harmful += openArea[c] * depth
    }
  }
  return { area, street, harmful, volume: volume * dx * dx }
}
export function exposure(idx: ExposureIndex, h: ArrayLike<number>) {
  const { building, cells, footprints } = idx
  const depths = new Float64Array(footprints.length)
  for (let j = 0; j < cells.length; j++) {
    const k = building[j] - 1
    depths[k] = Math.max(depths[k], h[cells[j]])
  }
  const affected = [0, 0, 0]
  let residential = 0,
    basements = 0
  for (let j = 0; j < depths.length; j++) {
    const d = depths[j]
    const flags = footprints[j][0]
    if (!(flags & 1) || d < thresholds[0]) continue
    affected[0]++
    if (d >= thresholds[1]) {
      affected[1]++
      if (flags & 2) residential++
      if (flags & 4) basements++
      if (d >= thresholds[2]) affected[2]++
    }
  }
  return { affected, residential, basements }
}
export function score(mesh: Mesh, idx: ExposureIndex, maxDepth: ArrayLike<number>) {
  return { ...exposure(idx, maxDepth), ...frameMetrics(mesh, idx, maxDepth) }
}
export type Score = ReturnType<typeof score>
