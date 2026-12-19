import { thresholds } from '../src/model/hydrology.ts'
import { exposureChange } from '../src/model/metrics.ts'
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import data from '../results/damage.json' with { type: 'json' }
import { lossFraction, avoided, impacts } from '../src/model/impact.ts'
import type { ExposureIndex } from '../src/model/hydrology.ts'

test('Published curves keep the above-zero basement intercept, dry limit and tail', () => {
  assert.equal(data.source.sha256, '5b944b59167e6cf5215885cccd99fae762c40a2e6c9f8d5b5d2afdad2cf5ddad')
  for (const residential of [true, false]) {
    const row = residential ? data.uses.residential : data.uses.commercial
    assert.equal(lossFraction(-1, residential), 0)
    assert.equal(lossFraction(0, residential), 0)
    assert.equal(lossFraction(0.5, residential), row.fractions[1])
    assert.equal(lossFraction(0.25, residential), (row.fractions[0] + row.fractions[1]) / 2)
    assert.equal(lossFraction(20, residential), 1)
    assert.equal(row.maximum, row.structure + row.contents)
    let previous = 0
    for (let cm = 0; cm <= 625; cm++) {
      const x = lossFraction(cm / 100, residential)
      assert(x >= previous && x <= 1)
      previous = x
    }
  }
})
test('One exterior maximum per main footprint, paired entry assumptions and hazard area', () => {
  const idx: ExposureIndex = {
    footprints: [
      [7, 50, 0, 100, 1, [], []],
      [0, 50, 0, 250, 1, [], []],
    ],
    building: Uint16Array.of(1, 1, 2),
    cells: Uint32Array.of(0, 1, 2),
    perimeter: Uint8Array.of(1, 1, 1),
  }
  const hazard = Float32Array.of(0, 1, 3)
  const area = Float64Array.of(16, 16, 0)
  const a = impacts(idx, [0.2, 0.1, 4], hazard, area)
  const b = impacts(idx, [0, 0.2, 0], hazard, area)
  assert.deepEqual(a, b)
  assert.deepEqual(a.hazard, [0, 16, 0, 0])
  assert(a.damage[0] === 0 && a.damage[1] > 0 && a.damage[2] > a.damage[1])
  assert.deepEqual(avoided([10, 70, 90], [20, 40, 80]), [-10, 30, 30])
  assert.throws(() => impacts(idx, [0.2, 0], hazard, area), /mesh/)
})

test('A zero net change can hide new exposures. Equality counts and repeated edges collapse.', () => {
  const idx: ExposureIndex = {
    footprints: [
      [7, 60, 0, 20, 1, [], []],
      [3, 60, 0, 20, 1, [], []],
      [1, 60, 0, 20, 1, [], []],
      [0, 60, 0, 20, 1, [], []],
    ],
    building: Uint16Array.of(1, 1, 2, 3, 4),
    cells: Uint32Array.of(0, 1, 2, 3, 4),
    perimeter: Uint8Array.of(1, 1, 1, 1, 1),
  }
  const threshold = thresholds[1]
  const movement = exposureChange(
    idx,
    [threshold, threshold + 0.02, threshold - 0.01, 0.8, 0.7],
    [0, threshold - 0.02, threshold, 0.8, 0],
  )
  assert.deepEqual(movement.affected[1], {
    persistent: 1,
    added: 1,
    dropped: 1,
    medianChange: movement.residential.medianChange,
  })
  assert.equal(movement.residential.persistent, 0)
  assert.equal(movement.residential.added, 1)
  assert.equal(movement.residential.dropped, 1)
  assert.equal(movement.basements.added, 0)
  assert.equal(movement.basements.dropped, 1)
  assert(Math.abs(movement.residential.medianChange! - 0.025) < 1e-12)
  assert(Math.abs(movement.basements.medianChange! - 0.04) < 1e-12)
  assert.equal(movement.affected[0].medianChange, null)
  assert.throws(() => exposureChange(idx, [0], [0]), /paired/)
  assert.throws(() => exposureChange(idx, [NaN, 0, 0, 0, 0], [0, 0, 0, 0, 0]), /Non-finite/)
})
