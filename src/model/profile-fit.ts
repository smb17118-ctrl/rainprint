import type { Pair } from './validation.ts'

type Curve = Pick<Pair, 'sse' | 'nse' | 'obsSum' | 'obsSquare' | 'samples'>

/** Descriptive follow-up only. Sum errors against a different observed mean
 * for each sensor-event, removing the between-profile term in pooled NSE.
 * Retain constant profiles in total error, but their own NSE is undefined. */
export function profileFit(rows: readonly Curve[]) {
  let error = 0
  let within = 0
  let scored = 0
  let worse = 0
  for (const p of rows) {
    if (
      !Number.isSafeInteger(p.samples) ||
      p.samples < 1 ||
      ![p.sse, p.obsSquare, p.obsSum].every(Number.isFinite) ||
      p.sse < 0 ||
      p.obsSquare < 0 ||
      (p.nse !== null && !Number.isFinite(p.nse))
    )
      throw new Error('Invalid curve summary')
    const centered = p.obsSquare - p.obsSum ** 2 / p.samples
    if (centered < -1e-12 * Math.max(1, p.obsSquare)) throw new Error('Inconsistent curve moments')
    error += p.sse
    if (p.nse !== null) {
      within += Math.max(0, centered)
      scored++
      if (p.nse < 0) worse++
    }
  }
  return { scored, worse, withinNse: within <= 1e-14 ? null : 1 - error / within }
}
