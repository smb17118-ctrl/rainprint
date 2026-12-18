import { fit, observed } from './fit.ts'
import { trial, batch, type Forcing } from './batch.ts'
import { controlIds, mainIds, candidateKey, searchFactor } from '../src/model/protocol.ts'
import { designStorms } from '../src/model/hydrology.ts'

export const variants: Forcing[] = ['radar', 'low', 'high', 'gauge']
export function finalCases(picks: Awaited<ReturnType<typeof fit>>) {
  const selected = picks.calibration.candidate
  const sorted = mainIds.slice().sort((a, b) => observed(b).rain.length - observed(a).rain.length)
  const calibration = sorted.map((id) => trial(id, 1, selected))
  const withheld = picks.folds
    .filter((f) => candidateKey(f.candidate) !== candidateKey(selected))
    .map((f) => trial(f.heldOut, 1, f.candidate))
  const checks = controlIds.map((id) => trial(id, 1, selected))
  const sensitivity = picks.folds.flatMap((f) =>
    variants.flatMap((v) => [
      trial(f.heldOut, searchFactor, f.candidate, v),
      trial(f.heldOut, searchFactor, selected, v),
    ]),
  )
  return {
    calibration,
    withheld,
    checks,
    sensitivity,
    design: designStorms().map((s) => trial(s.id, 1, selected)),
  }
}
export async function finalists() {
  const picks = await fit()
  const { calibration, withheld, checks, sensitivity } = finalCases(picks)
  await batch(
    [...calibration, ...withheld, ...checks, ...sensitivity],
    'Finalists, independent checks and sensitivity',
  )
  return picks
}
export async function designs() {
  const picks = await fit()
  await batch(finalCases(picks).design, 'Design storms')
}
