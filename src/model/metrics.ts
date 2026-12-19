import { INCH, thresholds, type Mesh, type ExposureIndex } from './hydrology.ts'
import P from './parameters.json' with { type: 'json' }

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
export function perimeterDepths(idx: ExposureIndex, h: ArrayLike<number>) {
  const { building, cells, footprints } = idx
  const depths = new Float64Array(footprints.length)
  for (let j = 0; j < cells.length; j++) {
    const k = building[j] - 1
    depths[k] = Math.max(depths[k], h[cells[j]])
  }
  return depths
}

export function exposure(idx: ExposureIndex, h: ArrayLike<number>) {
  const { footprints } = idx
  const depths = perimeterDepths(idx, h)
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

/** Same footprints on the same grid. A net count can hide a transfer of
 * exposure. Keep both directions and how far the crossing buildings moved. */
export function exposureChange(
  idx: ExposureIndex,
  before: ArrayLike<number>,
  after: ArrayLike<number>,
) {
  if (before.length !== idx.perimeter.length || after.length !== before.length)
    throw Error('Expected paired peak rasters')
  const a = perimeterDepths(idx, before),
    b = perimeterDepths(idx, after)
  function cross(limit: number, mask: number) {
    let dropped = 0,
      added = 0,
      persistent = 0
    const shifts: number[] = []
    for (let i = 0; i < a.length; i++) {
      if ((idx.footprints[i][0] & mask) !== mask) continue
      if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) throw Error('Non-finite perimeter maximum')
      const was = a[i] >= limit,
        now = b[i] >= limit
      if (was && now) persistent++
      if (was === now) continue
      if (was) dropped++
      else added++
      shifts.push(Math.abs(a[i] - b[i]))
    }
    shifts.sort((x, y) => x - y)
    const n = shifts.length
    const medianChange = n ? (shifts[n >> 1] + shifts[(n - 1) >> 1]) / 2 : null
    return { dropped, added, persistent, medianChange }
  }
  // Compare each main residential footprint to itself irrespective of
  // whether it changed threshold class. Perimeter maxima may differ in time.
  const changes = P.impact.peakChange.value.map((inch) => {
    const limit = inch * INCH
    let down = 0,
      up = 0,
      deepDown = 0,
      deepUp = 0
    for (let i = 0; i < a.length; i++) {
      if ((idx.footprints[i][0] & 3) !== 3) continue
      const delta = b[i] - a[i]
      if (delta <= -limit) {
        down++
        if (a[i] >= thresholds[1]) deepDown++
      } else if (delta >= limit) {
        up++
        if (b[i] >= thresholds[1]) deepUp++
      }
    }
    return { inch, down, up, deepDown, deepUp }
  })
  return {
    changes,
    affected: thresholds.map((t) => cross(t, 1)),
    residential: cross(thresholds[1], 3),
    basements: cross(thresholds[1], 5),
  }
}
export type ExposureChange = ReturnType<typeof exposureChange>
