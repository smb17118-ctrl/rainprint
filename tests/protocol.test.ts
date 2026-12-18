import test from 'node:test'
import { strict as assert } from 'node:assert'
import { candidates, mainIds, candidateKey } from '../src/model/protocol.ts'
import { duration, sensorScore, select, contingency, type Pair } from '../src/model/validation.ts'
import { INCH } from '../src/model/hydrology.ts'
test('holding out a storm deletes all influence of its loss on selection', () => {
  const rows = candidates.map((candidate, i) => ({
    candidate,
    losses: Object.fromEntries(mainIds.map((id) => [id, i])),
  }))
  assert.equal(new Set(candidates.map(candidateKey)).size, 16)
  for (const id of mainIds) {
    const pick = select(rows, id)
    assert(!pick.train.includes(id))
    const v = rows[0].losses[id]
    rows[0].losses[id] = 1e6
    assert.deepEqual(select(rows, id), pick)
    assert.notDeepEqual(select(rows, null).candidate, pick.candidate)
    rows[0].losses[id] = v
  }
})
test('linear temporal crossings and irregular samples preserve known solutions', () => {
  assert.equal(duration([0, 2, 2, 0], 1), 2)
  const h = [0, 4, 8, 0].map((v) => v * INCH)
  const result = sensorScore(h, {
    start: '',
    depthIn: [0, 2, 8, 0],
    seconds: [0, 30, 120, 180],
    peakIn: 8,
    peakSec: 120,
    durationMin: [1.5, 0, 0],
  })
  assert.equal(result.nse, 1)
  assert.equal(result.loss, 0)
  const dry = sensorScore([0, 0, 0, 0], {
    start: '',
    depthIn: [0, 2, 8, 0],
    seconds: [0, 30, 120, 180],
    peakIn: 8,
    peakSec: 120,
    durationMin: [1.5, 0, 0],
  })
  assert.equal(dry.timeTarget, false)
  assert.equal(dry.timing, null)
  assert.equal(contingency([dry, result] as Pair[], 0).hit, 0.5)
  assert.equal(contingency([dry, result] as Pair[], 0).falsePositive, null)
})
