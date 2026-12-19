import test from 'node:test'
import assert from 'node:assert/strict'
import { eventWindow, localMinute } from '../src/model/event-time.ts'
import { localSite } from '../scripts/local-site.ts'
import { designStorms } from '../src/model/hydrology.ts'
import { mainIds, controlIds } from '../src/model/protocol.ts'
test('Each local window maps back to the original UTC event and complete duration', () => {
  const { storms } = localSite()
  assert.deepEqual(storms.map((s) => s.id).sort(), [...mainIds, ...controlIds].sort())
  for (const s of storms) {
    const w = eventWindow(s)!
    assert.equal(w.key, w.startUTC.slice(0, 10))
    assert.equal(Date.parse(w.startUTC), Date.parse(w.from))
    assert.equal(Date.parse(w.endUTC), Date.parse(w.to))
    assert.equal(Date.parse(w.to) - Date.parse(w.from), s.rain.length * 60000)
    if (w.key === '2026-09-27') {
      assert(w.shifted)
      assert.equal(w.from, '2026-09-26T20:00-04:00')
      assert.equal(w.to, '2026-09-27T00:00-04:00')
      assert.equal(w.clock, '20:00–midnight')
      assert.equal(
        localMinute(Date.parse(w.from) + Math.floor(s.observations[0]!.peakSec / 60) * 60000).slice(
          0,
          10,
        ),
        w.date,
      )
    } else assert.equal(w.shifted, false)
  }
  for (const rain of designStorms()) assert.equal(eventWindow(rain), null)
})
test('Ambiguous New York hours have distinct offsets and daylight-saving gaps are not filled', () => {
  assert.equal(localMinute(Date.parse('2026-11-01T05:30:00Z')), '2026-11-01T01:30-04:00')
  assert.equal(localMinute(Date.parse('2026-11-01T06:30:00Z')), '2026-11-01T01:30-05:00')
  assert.equal(localMinute(Date.parse('2026-03-08T06:59:00Z')), '2026-03-08T01:59-05:00')
  assert.equal(localMinute(Date.parse('2026-03-08T07:00:00Z')), '2026-03-08T03:00-04:00')
  assert.throws(() => localMinute(NaN))
  assert.throws(() => localMinute(1000))
})
