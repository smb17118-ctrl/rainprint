import type { Packet } from './report.ts'
import { csvRows } from '../model/csv.ts'
import { eventWindow } from '../model/event-time.ts'
import type { ScenarioMetrics } from '../model/summary.ts'
import { pricesFor } from '../model/price-cases.ts'
import type { Storm } from '../model/site.ts'
import { lossChange } from '../model/impact.ts'
import { INCH, thresholds } from '../model/hydrology.ts'
import { exposureWindow } from '../model/window-exposure.ts'

type Datum = Pick<ScenarioMetrics, 'steps' | 'dx' | 'kpi' | 'window' | 'deepest' | 'peakMinute'> & {
  impact?: ScenarioMetrics['impact']
}
type Evaluation = { s: Storm; a: Datum; b: Datum }
/** Keep the report table and machine-readable outcome register on exactly
 * the same evaluated pairs. A live edit supports one window only. */
export function evaluated({ assets, storm, pair }: Packet): Evaluation[] {
  const out: Evaluation[] = []
  if (pair.key && assets.suite) {
    const data = assets.suite.models
    for (const s of assets.storms) {
      const a = data.find((m) => m.storm === s.id && m.plan === 'base')
      const b = data.find((m) => m.storm === s.id && m.plan === pair.key)
      if (a && b) out.push({ s, a, b })
    }
  }
  if (out.length) return out
  const metrics = (r: typeof pair.before): Datum => ({
    ...r,
    window: exposureWindow(pair.before.series, r.series),
    peakMinute: r.series.reduce((best, row, i) => (row.harmful > r.series[best].harmful ? i : best), 0),
  })
  return [{ s: storm, a: metrics(pair.before), b: metrics(pair.after) }]
}

export function runCSV(ref: string, c: Packet) {
  const { assets, k, pair } = c
  // Retain sub-cent shares when present, but avoid displaying numerical
  // round-off in a whole-dollar bid.
  const usd = (amount: number) => {
    const cents = Math.round(amount * 100) / 100
    return Math.abs(amount - cents) < 1e-6 ? cents : amount
  }
  const cost = pair.cost
  return csvRows(
    evaluated(c).map(({ s, a, b }) => {
      const loss = a.impact && b.impact ? lossChange(a.impact, b.impact) : null
      const w = eventWindow(s)
      const obs = s.observations[k]
      const transfer = b.impact?.paired
      const peakCut = a.kpi.harmful - b.kpi.harmful
      const rates = pricesFor(peakCut, cost)
      return {
        drawing: ref,
        plan: pair.key ?? 'edited',
        source: pair.mode,
        mesh_m: a.dx,
        event_id: s.id,
        event_type: s.kind,
        window_start_utc: w?.startUTC,
        window_end_utc: w?.endUTC,
        start_new_york: w?.from,
        end_new_york: w?.to,
        minutes: b.window.minutes,
        rainfall_mm: s.mm,
        street: assets.site.sensors[k].name,
        measured_peak_m: obs ? obs.peakIn * INCH : null,
        baseline_peak_m: a.deepest[k],
        plan_peak_m: b.deepest[k],
        threshold_m: Number(thresholds[1].toFixed(6)),
        baseline_peak_m3: a.kpi.harmful,
        plan_peak_m3: b.kpi.harmful,
        peak_cut_m3: peakCut,
        baseline_peak_minute: a.peakMinute,
        plan_peak_minute: b.peakMinute,
        cut_at_baseline_peak_m3: b.window.atBasePeak,
        cut_at_plan_peak_m3: b.window.atPlanPeak,
        largest_increase_m3: b.window.largestIncrease,
        increase_minute: b.window.increaseMinute,
        baseline_m3_h: a.window.volumeHours,
        plan_m3_h: b.window.volumeHours,
        cut_m3_h: a.window.volumeHours - b.window.volumeHours,
        baseline_residential: a.kpi.residential,
        plan_residential: b.kpi.residential,
        residential_no_longer_exposed: transfer?.residential.dropped,
        residential_newly_exposed: transfer?.residential.added,
        baseline_basement_proxy: a.kpi.basements,
        plan_basement_proxy: b.kpi.basements,
        capital_low_usd: usd(cost.capital[0]),
        capital_mid_usd: usd(cost.capital[1]),
        capital_high_usd: usd(cost.capital[2]),
        annual_low_usd: usd(cost.maintenance[0]),
        annual_mid_usd: usd(cost.maintenance[1]),
        annual_high_usd: usd(cost.maintenance[2]),
        peak_cut_per_million_low_m3: rates[0].perMillion,
        peak_cut_per_million_mid_m3: rates[1].perMillion,
        peak_cut_per_million_high_m3: rates[2].perMillion,
        opening_in: loss?.[1].inch,
        avoided_usd: loss?.[1].total,
        change_at_first_contact_usd: loss?.[1].contact,
        remaining_depth_effect_usd: loss?.[1].depth,
        basis: 'Planning-level USD. Each storm tests the same work. Do not add costs across storms.',
      }
    }),
  )
}
