import { mainIds, controlIds } from './protocol.ts'
import type { Suite } from './summary.ts'

export type BudgetRow = {
  id: string
  group: 'Recorded storms' | 'Additional checks' | 'Design storms'
  dx: number
  surface: number
  sewer: number
}

// Show only a matched baseline, surface plan and sewer alternative.
// Keep the small controls separate from the storms that informed selection.
export function budgetRows(suite: Suite): BudgetRow[] {
  const rows: BudgetRow[] = []
  const groups = ['Recorded storms', 'Additional checks', 'Design storms'] as const
  for (const group of groups)
    for (const id of suite.stormIds) {
      const kind = mainIds.includes(id) ? groups[0] : controlIds.includes(id) ? groups[1] : groups[2]
      if (group !== kind) continue
      const models = suite.models.filter((r) => r.storm === id)
      const baseline = models.find((r) => r.plan === 'base')
      const surface = models.find((r) => r.plan === 'showcase')
      const sewer = models.find((r) => r.plan === 'grey')
      if (!baseline || !surface || !sewer) continue
      if (surface.dx !== baseline.dx || sewer.dx !== baseline.dx)
        throw Error('Mismatched reference grids')
      const a = baseline.kpi.harmful - surface.kpi.harmful
      const b = baseline.kpi.harmful - sewer.kpi.harmful
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw Error('Invalid exposure comparison')
      rows.push({ id, group, dx: baseline.dx, surface: a, sewer: b })
    }
  return rows
}

// Distinguish a lower value from a genuine improvement on existing conditions.
// A rounded tie must remain a tie at the precision shown to the reader.
export function lowerOption(
  base: number,
  surface: number,
  sewer: number,
  format: (v: number) => string,
) {
  if (![base, surface, sewer].every(Number.isFinite)) throw Error('Invalid matched outcome')
  const best = Math.min(surface, sewer)
  if (best >= base || format(best) === format(base)) return 'Neither'
  if (format(surface) === format(sewer)) return 'Tie'
  return surface < sewer ? 'Surface' : 'Sewer'
}

// A missed measurement leaves no local baseline water to remove. Check the
// modeled peak itself so a unit change or rounding cannot trigger this flag.
export function sensorOption(
  base: number,
  surface: number,
  sewer: number,
  format: (v: number) => string,
  observedPeakIn?: number,
) {
  const result = lowerOption(base, surface, sewer, format)
  return base === 0 && observedPeakIn !== undefined && observedPeakIn > 0 ? 'Unresolved' : result
}

/** Compare nested, independently simulated layouts. The second difference
 * is conditional on keeping the first stage in place. Never add isolated
 * interventions together as if the hydraulics were linear. */
export function phaseEffect(suite: Suite, storm: string) {
  const found = suite.models.filter((row) => row.storm === storm)
  const base = found.find((r) => r.plan === 'base')
  const start = found.find((r) => r.plan === 'starter')
  const finish = found.find((r) => r.plan === 'showcase')
  if (!base || !start || !finish) return
  if (base.dx !== start.dx || base.dx !== finish.dx) throw Error('Mismatched stage grids')
  const first = base.kpi.harmful - start.kpi.harmful
  const added = start.kpi.harmful - finish.kpi.harmful
  const total = base.kpi.harmful - finish.kpi.harmful
  if (![first, added, total].every(Number.isFinite)) throw Error('Invalid staged exposure')
  return { first, added, total, share: total > 0 && first >= 0 && added >= 0 ? first / total : null }
}
