import type { Study } from '../../scripts/observational.ts'
import type { Storm } from './site.ts'
import { eventWindow } from './event-time.ts'
import { INCH } from './hydrology.ts'
import { candidateKey, tolerances } from './protocol.ts'
import { sample } from './validation.ts'

export type Comparison = 'withheld' | 'calibrated'
export type EvidenceFile = 'peaks' | 'observations' | 'minutes'

type Value = string | number | boolean | null
function encode(v: Value) {
  if (v === null) return ''
  if (typeof v === 'number' && !Number.isFinite(v)) throw Error('Invalid field measurement')
  const cell = String(v)
  return /[",\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell
}

/** All sites, one protocol. Keep the unobserved slot in the peak register.
 * Emit no invented dry samples in gaps. Observation times are irregular. */
export function observationFile(study: Study, storms: Storm[], mode: Comparison, kind: EvidenceFile) {
  const held = mode === 'withheld'
  const group = held ? study.held : study.calibration
  const protocol = held ? 'held-out' : 'calibration'
  const peak = kind === 'peaks'
  const names = [
    'protocol',
    'event_id',
    'window_start_utc',
    'window_end_utc',
    'window_start_new_york',
    'window_end_new_york',
    'training_events',
    'setting',
    'mesh_m',
    'sensor_number',
    'street',
  ]
  const fields = peak
    ? [
        'profile_status',
        'samples',
        'observed_peak_m',
        'model_peak_m',
        'error_m',
        'error_percent',
        'observed_peak_utc',
        'model_peak_utc',
        'timing_error_min',
        'rmse_m',
        'nse',
        'peak_tolerance_percent',
        'peak_hit',
        'time_tolerance_min',
        'time_hit',
      ]
    : kind === 'minutes'
      ? ['profile_status', 'time_utc', 'elapsed_minutes', 'model_m', 'previous_minute_rain_mm']
      : [
          'time_utc',
          'elapsed_seconds',
          'floodnet_inches',
          'observed_m',
          'interpolated_model_m',
          'error_m',
        ]
  const rows: Value[][] = [[...names, ...fields]]
  for (const fold of study.folds) {
    const storm = storms.find((s) => s.id === fold.heldOut)
    if (!storm) throw Error('Missing observation window')
    const iso = (seconds: number) =>
      new Date(Date.parse(storm.start) + Math.round(seconds * 1000)).toISOString()
    const w = eventWindow(storm)!
    const train = held ? fold.train : study.folds.map((f) => f.heldOut)
    const setting = candidateKey(held ? fold.candidate : study.shipped)
    for (const [k, name] of study.sensors.entries()) {
      const stats = group.pairs.find((p) => p.storm === storm.id && p.sensor === k)
      const id = [
        protocol,
        storm.id,
        w.startUTC,
        w.endUTC,
        w.from,
        w.to,
        train.join(' | '),
        setting,
        study.dx,
        k + 1,
        name,
      ]
      const obs = storm.observations[k]
      const depth = fold[mode].depth[k]
      if (
        depth.length !== storm.rain.length + 1 ||
        (obs && (!stats || stats.setting !== setting || stats.samples !== obs.seconds.length))
      )
        throw Error('Mismatched flood profile')
      if (!obs && stats) throw Error('Unexpected score without a profile')
      if (kind === 'minutes') {
        depth.forEach((h, i) =>
          rows.push([
            ...id,
            obs ? 'paired' : 'no_qc_profile',
            iso(i * 60),
            i,
            h,
            i ? storm.rain[i - 1] : null,
          ]),
        )
        continue
      }
      if (!obs) {
        if (peak) rows.push([...id, 'no_qc_profile', ...Array<null>(fields.length - 1).fill(null)])
        continue
      }
      if (!stats) throw Error('Missing score for paired observations')
      if (peak) {
        rows.push([
          ...id,
          'paired',
          stats.samples,
          stats.measured,
          stats.model,
          stats.difference,
          100 * stats.relative,
          iso(stats.observedMinute * 60),
          stats.modelMinute === null ? null : iso(stats.modelMinute * 60),
          stats.timing,
          stats.rmse,
          stats.nse,
          tolerances.relativePeak * 100,
          stats.depthTarget,
          tolerances.timingMinutes,
          stats.timeTarget,
        ])
      } else {
        obs.seconds.forEach((s, j) => {
          const observed = obs.depthIn[j] * INCH
          const modeled = sample(depth, s / 60)
          rows.push([...id, iso(s), s, obs.depthIn[j], observed, modeled, modeled - observed])
        })
      }
    }
  }
  return {
    name: 'rainprint-hollis-' + protocol + '-' + kind + '.csv',
    text: rows.map((r) => r.map(encode).join(',')).join('\r\n') + '\r\n',
  }
}
