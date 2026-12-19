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
