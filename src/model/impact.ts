import data from '../../results/damage.json' with { type: 'json' }
import P from './parameters.json' with { type: 'json' }
import type { ExposureIndex } from './hydrology.ts'
import { INCH } from './hydrology.ts'
import { hazardAreas } from './hazard.ts'

export type Triple = [number, number, number]
export type Impact = { damage: Triple; hazard: number[] }
const { curves, entry, cpi, exchange } = P.impact
if (!curves.value.endsWith('/damage.json')) throw new Error('Missing JRC source')
const toUSD = (exchange.value * cpi.value[1]) / cpi.value[0]
const floor = entry.value.map((h) => h * INCH)
export function lossFraction(depth: number, residential: boolean) {
  if (depth <= 0) return 0
  const d = data.depthM,
    values = residential ? data.uses.residential.fractions : data.uses.commercial.fractions
  for (let i = 1; i < d.length; i++) {
    if (depth <= d[i]) {
      const f = (depth - d[i - 1]) / (d[i] - d[i - 1])
      return values[i - 1] * (1 - f) + values[i] * f
    }
  }
  return values[values.length - 1]
}

export function damage(index: ExposureIndex, peak: ArrayLike<number>): Triple {
  const { footprints, building, cells } = index
  const depths = new Float64Array(footprints.length)
  for (let j = 0; j < cells.length; j++) {
    const b = building[j] - 1
    depths[b] = Math.max(depths[b], peak[cells[j]])
  }
  const loss: Triple = [0, 0, 0]
  for (let b = 0; b < depths.length; b++) {
    const d = depths[b]
    if (!Number.isFinite(d)) throw new Error('Non-finite exposure')
    const [flags, , , area] = footprints[b]
    if (!(flags & 1) || d <= floor[2]) continue
    const residential = Boolean(flags & 2)
    const value = area * toUSD * (residential ? data.uses.residential : data.uses.commercial).maximum
    for (let k = 0; k < 3; k++) loss[k] += value * lossFraction(d - floor[k], residential)
  }
  return loss
}
export function impacts(
  index: ExposureIndex,
  peak: ArrayLike<number>,
  hazard: Float32Array,
  openArea: Float64Array,
): Impact {
  if (peak.length !== hazard.length || peak.length !== index.perimeter.length)
    throw new Error('Impact mesh mismatch')
  return { damage: damage(index, peak), hazard: hazardAreas(hazard, openArea) }
}

/** Differences are paired by scenario. Return lower and upper bounds plus
 * the effect at the middle entry assumption, which need not be the median. */
export function avoided(before: Triple, after: Triple): Triple {
  const delta = before.map((n, i) => n - after[i])
  return [Math.min(...delta), delta[1], Math.max(...delta)]
}
