import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { json, localSite } from '../scripts/local-site.ts'
import type { Study } from '../scripts/observational.ts'
import { observationFile } from '../src/model/observation-files.ts'
import { INCH } from '../src/model/hydrology.ts'

const { storms } = localSite()
const study = json<Study>('results/validation.json')
function readCSV(text: string) {
  const lines = text.trimEnd().split('\r\n')
  const names = lines.shift()!.split(',')
  assert.equal(names.length, new Set(names).size)
  return lines.map((line) => {
    // The checked-in street names contain no commas.
    const row = line.split(',')
    assert.equal(row.length, names.length)
    return Object.fromEntries(names.map((name, i) => [name, row[i]]))
  })
}
for (const mode of ['withheld', 'calibrated'] as const)
  test(mode + ' | export resolves every QC timestamp and reproduces the measured test errors', () => {
    const held = mode === 'withheld'
    const p = held ? study.held : study.calibration
    const peaks = observationFile(study, storms, mode, 'peaks')
    const series = observationFile(study, storms, mode, 'observations')
    assert.notEqual(peaks.name, series.name)
    const data = readCSV(series.text),
      registry = readCSV(peaks.text),
      hydrographs = readCSV(observationFile(study, storms, mode, 'minutes').text)
    assert.equal(data.length, p.pooled.samples)
    assert.equal(registry.length, study.folds.length * study.sensors.length)
    assert.equal(registry.filter((r) => r.profile_status === 'paired').length, p.pooled.count)
    const skipped = registry.filter((r) => r.profile_status !== 'paired')
    assert.equal(skipped.length, 1)
    assert.match(skipped[0].street, /Liberty/)
    assert.equal(skipped[0].event_id, '2026-11-12')
    for (const name of ['samples', 'observed_peak_m', 'model_peak_m', 'peak_hit', 'nse'])
      assert.equal(skipped[0][name], '')
    let checked = 0
    for (const r of registry) {
      assert.equal(r.protocol, held ? 'held-out' : 'calibration')
      assert.equal(r.training_events.split(' | ').includes(r.event_id), !held)
      assert.equal(r.training_events.split(' | ').length, study.folds.length - Number(held))
      const k = Number(r.sensor_number) - 1
      const storm = storms.find((s) => s.id === r.event_id)!
      assert.equal(Date.parse(r.window_start_new_york), Date.parse(storm.start))
      assert.equal(Date.parse(r.window_end_new_york), Date.parse(r.window_end_utc))
      assert.equal(
        Date.parse(r.window_end_utc) - Date.parse(r.window_start_utc),
        storm.rain.length * 60000,
      )
      const o = storm.observations[k]
      const hits = data.filter((v) => v.sensor_number === r.sensor_number && v.event_id === r.event_id)
      const f = study.folds.find((f) => f.heldOut === r.event_id)!
      const curve = hydrographs.filter(
        (v) => v.sensor_number === r.sensor_number && v.event_id === r.event_id,
      )
      assert.equal(curve.length, storm.rain.length + 1)
      for (const [i, m] of curve.entries()) {
        assert.equal(m.profile_status, r.profile_status)
        assert.equal(m.protocol, r.protocol)
        assert.equal(m.setting, r.setting)
        assert.equal(m.street, r.street)
        assert.equal(Number(m.elapsed_minutes), i)
        assert.equal(Number(m.model_m), f[mode].depth[k][i])
        assert.equal(m.previous_minute_rain_mm, i === 0 ? '' : String(storm.rain[i - 1]))
        assert.equal(Date.parse(m.time_utc), Date.parse(storm.start) + i * 60000)
      }
      if (!o) {
        assert.equal(hits.length, 0)
        continue
      }
      const pair = p.pairs.find((q) => q.storm === storm.id && q.sensor === k)!
      assert.equal(r.street, study.sensors[k])
      assert.equal(r.setting, pair.setting)
      assert.equal(Number(r.observed_peak_m), o.peakIn * INCH)
      assert.equal(Number(r.model_peak_m), Math.max(...curve.map((m) => Number(m.model_m))))
      const first = curve.find((m) => Number(m.model_m) > 0 && m.model_m === r.model_peak_m)
      assert.equal(r.model_peak_utc, first?.time_utc ?? '')
      assert.equal(Number(r.error_m), pair.difference)
      assert.equal(Number(r.error_percent), 100 * pair.relative)
      assert.equal(r.nse, pair.nse === null ? '' : String(pair.nse))
      assert.equal(r.peak_hit, String(pair.depthTarget))
      assert.equal(r.time_hit, String(pair.timeTarget))
      assert.equal(r.timing_error_min, pair.timing === null ? '' : String(pair.timing))
      assert.equal(Date.parse(r.observed_peak_utc), Date.parse(storm.start) + o.peakSec * 1000)
      if (pair.modelMinute === null) assert.equal(r.model_peak_utc, '')
      else
        assert.equal(Date.parse(r.model_peak_utc), Date.parse(storm.start) + pair.modelMinute * 60000)
      assert.equal(hits.length, pair.samples)
      let sse = 0
      for (const [i, x] of hits.entries()) {
        assert.equal(x.setting, r.setting)
        assert.equal(x.protocol, r.protocol)
        assert.equal(Date.parse(x.time_utc) - Date.parse(r.window_start_utc), o.seconds[i] * 1000)
        assert.equal(Number(x.observed_m), o.depthIn[i] * INCH)
        const sec = Number(x.elapsed_seconds),
          lo = Math.floor(sec / 60),
          hi = Math.ceil(sec / 60),
          f0 = (sec % 60) / 60
        const y = f[mode].depth[k]
        const independent = (1 - f0) * y[lo] + f0 * y[hi]
        assert(Math.abs(independent - Number(x.interpolated_model_m)) < 1e-10)
        assert(Math.abs(independent - Number(x.observed_m) - Number(x.error_m)) < 1e-10)
        sse += Number(x.error_m) ** 2
        checked++
      }
      assert(Math.abs(Math.sqrt(sse / hits.length) - pair.rmse) < 1e-12)
    }
    assert.equal(checked, data.length)
  })
test('Do not download measurements against an incomplete clock', () => {
  assert.throws(() => observationFile(study, [], 'withheld', 'peaks'), /Missing observation/)
  const invalid = structuredClone(study)
  invalid.folds[0].calibrated.depth[0].pop()
  assert.throws(() => observationFile(invalid, storms, 'calibrated', 'observations'), /Mismatched/)
})
