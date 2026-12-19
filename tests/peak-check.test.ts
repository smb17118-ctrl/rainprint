import assert from 'node:assert/strict'
import test from 'node:test'
import { mainIds, controlIds } from '../src/model/protocol.ts'
import { peakCheck } from '../src/model/peak-check.ts'

const sample = (sensor: number, peaks: number[]) =>
  peaks.map((measured, i) => ({ storm: mainIds[i], sensor, measured, model: measured / 2 }))

test('typical peak uses only the same instrument on other main storms', () => {
  const rows = [...sample(0, [5, 4, 1, 10]), ...sample(1, [24, 4, 8])]
  const before = structuredClone(rows)
  const value = peakCheck(rows)
  assert.deepEqual(before, rows)
  assert.deepEqual(
    value.rows.map((r) => r.median),
    [4, 5, 5, 4, 6, 16, 14],
  )
  assert.equal(value.sensors[0].modelMae, 2.5)
  assert.equal(value.sensors[0].medianMae, 3)
  assert.equal(value.sensors[0].bias, -2.5)
  assert.equal(value.sensors[0].below, 4)
  assert.equal(value.sensors[0].closer, 2)
  assert.equal(value.pooled.count, 7)
  assert.equal(value.sensors[1].count, 3)
  for (const row of value.rows) assert(row.training.every((p) => p.storm !== row.storm))
  rows[0].measured = 100
  rows[3].model = 12
  rows[5].measured = 900
  assert.equal(peakCheck(rows).rows[0].median, 4)
})
test('the comparison rejects controls, missing reference sets and duplicate peaks', () => {
  const rows = sample(0, [2, 3, 4])
  assert.throws(() => peakCheck([]), /No peak/)
  assert.throws(() => peakCheck([...rows, ...sample(1, [1])]), /No independent/)
  assert.throws(() => peakCheck([...rows, rows[1]]), /Invalid/)
  assert.throws(() => peakCheck([...rows, { ...rows[0], storm: controlIds[0] }]), /Invalid/)
  assert.throws(() => peakCheck([{ ...rows[0], model: NaN }, ...rows.slice(1)]), /Invalid/)
  const exact = peakCheck([
    { ...rows[0], model: 3 },
    { ...rows[1], model: 2 },
  ])
  assert.equal(exact.pooled.ties, 2)
  assert.equal(exact.pooled.closer, 0)
})
