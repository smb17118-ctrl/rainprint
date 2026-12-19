import { perimeterDepths, type ExposureChange } from './metrics.ts'
import data from '../../results/damage.json' with { type: 'json' }
import P from './parameters.json' with { type: 'json' }
import type { ExposureIndex } from './hydrology.ts'
import { INCH } from './hydrology.ts'
import { hazardAreas } from './hazard.ts'

export type Triple = [number, number, number]
export type Loss = { damage: Triple; firstContact: Triple }
export type Impact = Loss & { hazard: number[]; paired?: ExposureChange }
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

/** Split each original JRC loss into the step on first entry and the
 * remaining depth effect. The total keeps the same curve and summation. */
export function lossParts(index: ExposureIndex, peak: ArrayLike<number>): Loss {
  const { footprints } = index
  const depths = perimeterDepths(index, peak)
  const loss: Triple = [0, 0, 0]
  const firstContact: Triple = [0, 0, 0]
  for (let b = 0; b < depths.length; b++) {
    const d = depths[b]
    if (!Number.isFinite(d)) throw new Error('Non-finite exposure')
    const [flags, , , area] = footprints[b]
    if (!(flags & 1) || d <= floor[2]) continue
    const residential = Boolean(flags & 2)
    const use = residential ? data.uses.residential : data.uses.commercial
    const value = area * toUSD * use.maximum
    for (let k = 0; k < floor.length; k++) {
      if (d <= floor[k]) continue
      loss[k] += value * lossFraction(d - floor[k], residential)
      firstContact[k] += value * use.fractions[0]
    }
  }
  return { damage: loss, firstContact }
}
export function damage(index: ExposureIndex, peak: ArrayLike<number>): Triple {
  return lossParts(index, peak).damage
}

/** Always pair the same opening height. Sorting before subtraction would
 * destroy both the sign of a penalty and the meaning of the middle case. */
export function lossChange(before: Loss, after: Loss) {
  return entry.value.map((inch, i) => {
    const total = before.damage[i] - after.damage[i]
    const contact = before.firstContact[i] - after.firstContact[i]
    const depth = total - contact
    return { inch, total, contact, depth, contactLarger: Math.abs(contact) > Math.abs(depth) }
  })
}
export function impacts(
  index: ExposureIndex,
  peak: ArrayLike<number>,
  hazard: Float32Array,
  openArea: Float64Array,
): Impact {
  if (peak.length !== hazard.length || peak.length !== index.perimeter.length)
    throw new Error('Impact mesh mismatch')
  return { ...lossParts(index, peak), hazard: hazardAreas(hazard, openArea) }
}

/** Differences are paired by scenario. Return lower and upper bounds plus
 * the effect at the middle entry assumption, which need not be the median. */
export function avoided(before: Triple, after: Triple): Triple {
  const delta = before.map((n, i) => n - after[i])
  return [Math.min(...delta), delta[1], Math.max(...delta)]
}
