import P from './parameters.json' with { type: 'json' }

// Defra FD2321/TR2 tables 7.1–7.2. Urban debris class. Inputs are depth
// in metres and the two components of discharge per unit width in m²/s.
const data = P.hazard
const [moderate, significant, extreme] = data.thresholds.value
export function urbanHazard(h: number, hu: number, hv: number) {
  if (h < P.dry.value) return 0
  const q = Math.sqrt(hu * hu + hv * hv)
  const debris =
    h >= data.debrisDepth.value || q / h > data.debrisSpeed.value ? data.debrisUrban.value : 0
  return q + data.still.value * h + debris
}
export function hazardClass(rating: number) {
  if (rating < moderate) return 0
  if (rating < significant) return 1
  if (rating <= extreme) return 2
  return 3
}
export function sampleHazard(
  out: Float32Array,
  h: ArrayLike<number>,
  hu: ArrayLike<number>,
  hv: ArrayLike<number>,
) {
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(out[i], urbanHazard(h[i], hu[i], hv[i]))
  }
}
// Render-target readbacks interleave the three state channels and storage.
export function sampleRGBAHazard(out: Float32Array, state: Float32Array) {
  for (let i = 0; i < out.length; i++) {
    const j = i * 4
    out[i] = Math.max(out[i], urbanHazard(state[j], state[j + 1], state[j + 2]))
  }
}
export function hazardAreas(hazard: Float32Array, openArea: Float64Array) {
  const tally = [0, 0, 0, 0]
  if (hazard.length !== openArea.length) throw new Error('Hazard raster size mismatch')
  for (let i = 0; i < hazard.length; i++) {
    const h = hazard[i]
    if (!Number.isFinite(h) || h < 0) throw new Error('Invalid hazard rating')
    if (h > 0) tally[hazardClass(h)] += openArea[i]
  }
  return tally
}
